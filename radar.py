"""«На радарі»: сповіщення про знижки, Telegram-бот @naradari_bot і переїзд на новий домен.

Токен бота береться ЛИШЕ зі змінної середовища TELEGRAM_BOT_TOKEN (Vercel → Settings → Environment Variables).
У коді, базі, журналі й на GitHub його немає. Підключається з server.py: radar.init(globals()).
"""
import hashlib
import hmac
import html
import json
import os
import re
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import requests
from flask import Response, jsonify, request

ROOT = Path(__file__).resolve().parent
BRAND = "На радарі"
NEW_SITE = (os.environ.get("SITE_URL") or "https://naradari.vercel.app").rstrip("/")
OLD_HOSTS = {"atb-loot-parser.vercel.app"}
OLD_SITE = "https://atb-loot-parser.vercel.app"
BOT = os.environ.get("TELEGRAM_BOT_NAME") or "naradari_bot"
MAX_WATCHES = 30
CATS = json.loads((ROOT / "cats.json").read_text(encoding="utf-8"))
# у цих категоріях слово підкатегорії («червоне», «мелена») саме по собі ні про що — вимагаємо ще й слово категорії
STRICT = {"Вино", "Пиво", "Кава", "Чай", "Парфуми", "Одяг і взуття", "Сир", "Ковбаса"}
S = {}                       # server.py: спільні функції (supa_req, supa_on, is_admin…)


# ═════════════════════════ ДОМЕН ═════════════════════════
_new = {"t": 0, "ok": False}


def new_ok():
    """Чи вже працює новий домен саме з цим сайтом. Поки ні — стара адреса показує звичайний сайт."""
    if time.time() - _new["t"] > (600 if _new["ok"] else 60):
        try:
            _new["ok"] = requests.get(NEW_SITE + "/api/brand", timeout=4).json().get("brand") == "naradari"
        except Exception:
            _new["ok"] = False
        _new["t"] = time.time()
    return _new["ok"]


def site_url():
    return NEW_SITE if new_ok() else OLD_SITE


def moved_page():
    r = Response((ROOT / "moved.html").read_text(encoding="utf-8").replace("__NEW__", NEW_SITE), mimetype="text/html; charset=utf-8")
    r.headers["Cache-Control"] = "no-cache"
    return r


def before():
    p = request.path
    if p == "/moved":                                        # перегляд сторінки переїзду
        return moved_page()
    if p == "/api/brand":
        return jsonify({"brand": "naradari"})
    if p in ("/", "/m") and request.host.split(":")[0].lower() in OLD_HOSTS and new_ok():
        return moved_page()
    return None


# ═════════════════════════ БАЗА ═════════════════════════
def db(method, path, body=None, prefer="return=representation"):
    kw = {"headers": {"Prefer": prefer}}
    if body is not None:
        kw["data"] = json.dumps(body, ensure_ascii=False).encode()
    r = S["supa_req"](method, path, **kw)
    return r.json() if r.content else None


def rpc(name, **a):
    return db("POST", "rpc/" + name, a)


def count(path):
    return int(S["supa_req"]("HEAD", path, headers={"Prefer": "count=exact", "Range": "0-0"}).headers.get("Content-Range", "*/0").split("/")[-1] or 0)


def norm(t):
    return " ".join(re.sub(r"[^\w']+", " ", re.sub("[’ʼ`]", "'", str(t or "").lower().replace("ё", "е"))).replace("_", " ").split())


def like(w):
    return w.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def pats_words(ks, n):
    """Ключові слова категорії → шаблони LIKE (як catHit/subHit на сайті): довгі слова шукаємо будь-де, короткі — з початку слова."""
    return [("%" if len(w) > n and not w.startswith(" ") else "% ") + like(w.lstrip() if w.startswith(" ") else w) + "%" for w in ks]


def spec_cat(ci, si=None):
    c = CATS[ci]
    if si is None:
        return {"title": c["n"], "emoji": c["e"], "any_pats": pats_words(c["k"], 4), "cat_pats": None, "all_pats": None}
    s = c["subs"][si]
    return {"title": s["n"] if c["n"] not in STRICT else f"{c['n']}: {s['n'].lower()}", "emoji": c["e"], "any_pats": pats_words(s["k"], 3),
            "cat_pats": pats_words(c["k"], 4) if c["n"] in STRICT else None, "all_pats": None}


def spec_text(q):
    q = " ".join(str(q or "").split())[:60]
    ws = [w for w in norm(q).split() if len(w) > 1 or w.isdigit()][:8]
    if not ws or not any(len(w) > 2 for w in ws):
        return None
    st = [re.sub(r"[аеиіоуюяєїйь]+$", "", w) if len(w) >= 5 and not w.isdigit() else w for w in ws]
    return {"title": q, "emoji": "🔎", "any_pats": None, "cat_pats": None, "all_pats": ["% " + like(w) + "%" for w in st]}


def find(sp, limit=6, mn=1, stores=None):
    return rpc("watch_find", p_any=sp["any_pats"], p_cat=sp["cat_pats"], p_all=sp["all_pats"], p_stores=stores or None, p_min=mn, p_limit=limit)


class Err(Exception):
    pass


def add_watch(wid, sp, mn=10, stores=None):
    have = db("GET", f"watches?watcher_id=eq.{wid}&select=id,title,min_discount")
    if len(have) >= MAX_WATCHES:
        raise Err(f"Можна мати до {MAX_WATCHES} сповіщень. Видали зайві.")
    for w in have:
        if w["title"].lower() == sp["title"].lower():
            raise Err(f"«{sp['title']}» уже на радарі")
    w = db("POST", "watches", [dict(sp, watcher_id=wid, min_discount=max(1, min(90, int(mn or 10))), stores=stores or None)])[0]
    rpc("watch_check", p_watch=w["id"], p_seed=True)          # теперішні знижки запам'ятовуємо: сповіщатимемо лише про нові
    return w


# ═════════════════════════ TELEGRAM: ЗАПИТИ ═════════════════════════
def token():
    t = (os.environ.get("TELEGRAM_BOT_TOKEN") or "").strip()
    return t if re.fullmatch(r"\d+:[\w-]{30,}", t) else ""


class TgErr(Exception):
    def __init__(self, code, msg):
        super().__init__(f"Telegram {code}: {msg}")
        self.code = code


def tg(method, **a):
    t = token()
    if not t:
        raise TgErr(0, "немає TELEGRAM_BOT_TOKEN")
    for i in range(2):
        try:
            d = requests.post(f"https://api.telegram.org/bot{t}/{method}", json=a, timeout=15).json()
        except Exception as e:                               # текст помилки requests містить адресу з токеном — не показуємо його
            raise TgErr(0, "немає зв'язку (" + type(e).__name__ + ")") from None
        if d.get("ok"):
            return d.get("result")
        if d.get("error_code") == 429 and i == 0:
            time.sleep(min(10, int((d.get("parameters") or {}).get("retry_after") or 1)))
            continue
        raise TgErr(d.get("error_code") or 0, str(d.get("description") or "")[:200])


def hook_secret():
    return hmac.new(token().encode(), b"naradari-webhook", "sha256").hexdigest()


def adm_sig(exp):
    return hmac.new((token() + "|" + S["admin_pw"]()).encode(), f"adm{exp}".encode(), "sha256").hexdigest()[:24]


def adm_link():
    exp = int(time.time()) + 600
    return f"https://t.me/{BOT}?start=adm_{exp}_{adm_sig(exp)}"


def send(chat, text, kb=None, **a):
    if kb is not None:
        a["reply_markup"] = kb
    return tg("sendMessage", chat_id=chat, text=text[:4090], parse_mode="HTML", link_preview_options={"is_disabled": True}, **a)


def ik(*rows):
    return {"inline_keyboard": [[({"text": t, "url": d} if str(d).startswith("http") else {"text": t, "callback_data": d}) for t, d in r] for r in rows if r]}


H = html.escape
B_FIND, B_TOP, B_CATS, B_MY, B_SITE, B_ADM = "🔍 Знайти знижку", "🔥 Топ знижок", "🗂 Категорії", "🔔 Мої сповіщення", "🌐 Сайт", "🛠 Адмінка"


def menu(w):
    rows = [[B_FIND, B_TOP], [B_CATS, B_MY], [B_SITE] + ([B_ADM] if w.get("is_admin") else [])]
    return {"keyboard": [[{"text": t} for t in r] for r in rows], "resize_keyboard": True, "is_persistent": True}


def money(v):
    return f"{float(v):.2f}".rstrip("0").rstrip(".").replace(".", ",")


def item(p):
    nm = H(str(p.get("name") or "")[:90])
    u = str(p.get("url") or "")
    if u.startswith("http"):
        nm = f'<a href="{H(u, quote=True)}">{nm}</a>'
    old = f" <s>{money(p['old_price'])}</s>" if p.get("old_price") else ""
    return f"<b>−{p['discount']}%</b> {nm}\n<b>{money(p['new_price'])} ₴</b>{old} · {H(p['store'])}"


def items(ps):
    return "\n\n".join(item(p) for p in ps)


# ═════════════════════════ TELEGRAM: МЕНЮ ДЛЯ ВСІХ ═════════════════════════
def watcher(chat, name):
    r = db("GET", f"watchers?chat_id=eq.{chat}&select=*")
    if r:
        w = r[0]
        if w["blocked"] or w.get("name") != name:
            db("PATCH", f"watchers?id=eq.{w['id']}", {"blocked": False, "name": name, "last_seen": now()}, "return=minimal")
        return w
    return db("POST", "watchers?on_conflict=chat_id", [{"chat_id": chat, "name": name}], "resolution=merge-duplicates,return=representation")[0]


def now(d=0):
    return (datetime.now(timezone.utc) + timedelta(days=d)).isoformat()


def set_state(w, st):
    db("PATCH", f"watchers?id=eq.{w['id']}", {"state": st, "last_seen": now()}, "return=minimal")


def link_web(w, code):
    """Кнопка «Підключити Telegram» на сайті: сповіщення з браузера переходять до цього чату."""
    r = db("GET", f"watchers?link_code=eq.{code}&link_exp=gt.{quote(now())}&select=id,chat_id")
    if not r:
        return False
    old = r[0]["id"]
    if old != w["id"]:
        titles = {x["title"].lower() for x in db("GET", f"watches?watcher_id=eq.{w['id']}&select=title")}
        for x in db("GET", f"watches?watcher_id=eq.{old}&select=id,title"):
            if x["title"].lower() not in titles and len(titles) < MAX_WATCHES:
                titles.add(x["title"].lower())
                db("PATCH", f"watches?id=eq.{x['id']}", {"watcher_id": w["id"]}, "return=minimal")
                db("PATCH", f"watch_hits?watch_id=eq.{x['id']}", {"watcher_id": w["id"]}, "return=minimal")
        db("PATCH", f"watcher_tokens?watcher_id=eq.{old}", {"watcher_id": w["id"]}, "return=minimal")
        db("DELETE", f"watchers?id=eq.{old}", prefer="return=minimal")
    return True


def scr_cats(page=0):
    n = 16
    L = list(enumerate(CATS))[page * n:(page + 1) * n]
    rows = [[(f"{c['e']} {c['n']}", f"c:{i}") for i, c in L[j:j + 2]] for j in range(0, len(L), 2)]
    nav = ([("← Назад", f"cp:{page - 1}")] if page else []) + ([("Ще →", f"cp:{page + 1}")] if (page + 1) * n < len(CATS) else [])
    return "🗂 <b>Категорії</b>\nВибери, що цікавить:", ik(*rows, nav)


def scr_cat(ci, si=None):
    sp = spec_cat(ci, si)
    d = find(sp, 5)
    c = CATS[ci]
    t = f"{c['e']} <b>{H(sp['title'])}</b> · знижок: {d['n']}\n\n" + (items(d["items"]) or "Зараз знижок немає. Постав на радар, і я напишу, щойно з'являться.")
    ref = f"{ci}" + (f":{si}" if si is not None else "")
    subs = [] if si is not None else [[(s["n"], f"c:{ci}:{j + k}") for k, s in enumerate(c["subs"][j:j + 2])] for j in range(0, len(c["subs"]), 2)]
    return t, ik([(f"🔔 Стежити: {sp['title']}"[:60], f"wc:{ref}")], *subs, [("← " + (c["n"] if si is not None else "Категорії"), f"c:{ci}" if si is not None else "cp:0")])


def scr_text(q):
    sp = spec_text(q)
    if not sp:
        return "Напиши назву товару хоча б з трьох літер, наприклад: <i>кава в зернах</i>", None
    d = find(sp, 7)
    if d["n"]:
        t = f"🔍 «{H(sp['title'])}» · знижок: {d['n']}\n\n" + items(d["items"])
    else:
        t = f"🔍 «{H(sp['title'])}»\n\nЗараз знижок немає. Постав на радар, і я напишу, щойно з'являться."
    return t, ik([("🔔 Стежити за цим", "wq")], [("🌐 Відкрити на сайті", site_url())])


def scr_my(w):
    L = db("GET", f"watches?watcher_id=eq.{w['id']}&select=id,title,emoji,min_discount&order=id")
    if not L:
        return "🔔 <b>Мої сповіщення</b>\n\nПоки порожньо. Напиши назву товару або вибери категорію, і я стежитиму за знижками.", ik([("🗂 Вибрати категорію", "cp:0")])
    t = f"🔔 <b>Мої сповіщення</b> · {len(L)}" + ("\n⏸ Зараз на паузі" if w["paused"] else "") + "\n\nНатисни, щоб змінити або прибрати:"
    return t, ik(*[[(f"{x['emoji'] or '🔎'} {x['title']} · від {x['min_discount']}%"[:60], f"w:{x['id']}")] for x in L],
                 [("▶️ Увімкнути" if w["paused"] else "⏸ Пауза", "pause"), ("🗂 Додати", "cp:0")])


def scr_watch(w, i):
    r = db("GET", f"watches?id=eq.{i}&watcher_id=eq.{w['id']}&select=*")
    if not r:
        return scr_my(w)
    x = r[0]
    d = find(x, 3, x["min_discount"], x["stores"])
    t = (f"{x['emoji'] or '🔎'} <b>{H(x['title'])}</b>\nСповіщаю про знижки від {x['min_discount']}%"
         + (f"\nМагазини: {H(', '.join(x['stores']))}" if x["stores"] else "") + f"\nЗараз таких: {d['n']}\n\n" + items(d["items"]))
    return t, ik([(("✓ " if x["min_discount"] == n else "") + f"від {n}%", f"md:{i}:{n}") for n in (10, 20, 30, 50)], [("🗑 Прибрати", f"del:{i}"), ("← Назад", "my")])


HELLO = ("📡 <b>На радарі</b>: знижки з усіх магазинів в одному місці.\n\n"
         "• Напиши назву товару, наприклад <i>кава</i>, і я покажу найбільші знижки.\n"
         "• Натисни «Стежити», і я напишу, коли з'явиться нова знижка або ціна впаде ще нижче.")


# ═════════════════════════ TELEGRAM: АДМІНКА ═════════════════════════
def scr_admin():
    day = datetime.now(timezone(timedelta(hours=2))).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    ev = db("GET", f"events?select=vid&t=gte.{quote(day)}&is_admin=not.is.true&limit=5000")
    try:
        d = (db("GET", "meta?k=eq.db&select=v") or [{}])[0].get("v") or {}
    except Exception:
        d = {}
    t = ("🛠 <b>Адмінка</b>\n\n"
         f"👀 Гостей на сайті сьогодні: <b>{len({e['vid'] for e in ev})}</b>\n"
         f"🤖 Людей у боті: <b>{count('watchers?select=id&chat_id=not.is.null&blocked=is.false')}</b>\n"
         f"🔔 Сповіщень налаштовано: <b>{count('watches?select=id')}</b>\n"
         f"📨 Знахідок за 24 год: <b>{count('watch_hits?select=id&created=gte.' + quote(now(-1)))}</b>\n"
         f"🛍 Товарів у базі: <b>{count('products?select=key')}</b>\n"
         f"🕒 База оновлена: <b>{H(str(d.get('updated') or 'невідомо').replace('T', ' ')[:16])}</b>")
    ai = S["ai_enabled"]()
    return t, ik([("⟳ Оновити", "a:st"), ("🔔 Перевірити знижки", "a:run")], [("📣 Розсилка всім", "a:bc"), ("🤖 ШІ: " + ("увімк." if ai else "вимк."), "a:ai")],
                 [("👥 Популярні сповіщення", "a:pop")], [("🖥 Повна адмінка", site_url() + "/admin"), ("📊 Аналітика", site_url() + "/admin/analytics")])


def admin_cb(w, chat, a):
    if a == "st":
        return scr_admin()
    if a == "run":
        r = alerts_run(force_send=True)
        return f"🔔 Перевірено сповіщень: {r.get('watches', 0)}\nНових знахідок: {r.get('found', 0)}\nНадіслано повідомлень: {r.get('sent', 0)}" \
               + ("\n\nПеревірка щойно вже була, спробуй за хвилину." if r.get("skipped") else ""), ik([("← Адмінка", "a:st")])
    if a == "ai":
        S["ai_set"](not S["ai_enabled"]())
        return scr_admin()
    if a == "pop":
        c = {}
        for x in db("GET", "watches?select=title,emoji&limit=5000"):
            k = f"{x['emoji'] or '🔎'} {x['title'].lower()}"
            c[k] = c.get(k, 0) + 1
        L = sorted(c.items(), key=lambda x: -x[1])[:25]
        return "👥 <b>За чим стежать найчастіше</b>\n\n" + ("\n".join(f"{n} × {H(k)}" for k, n in L) or "Поки ні за чим"), ik([("← Адмінка", "a:st")])
    if a == "bc":
        set_state(w, {"await": "bc"})
        return "📣 Напиши текст розсилки одним повідомленням. Перед надсиланням покажу, як він виглядає.", ik([("Скасувати", "a:bcx")])
    if a == "bcx":
        set_state(w, {})
        return "Розсилку скасовано.", ik([("← Адмінка", "a:st")])
    if a == "bcgo":
        txt = (w.get("state") or {}).get("bc")
        if not txt:
            return "Тексту розсилки вже немає. Почни спочатку.", ik([("📣 Розсилка", "a:bc")])
        set_state(w, {})                                      # спершу прибираємо, щоб повторний тап не надіслав двічі
        ok = bad = 0
        for u in db("GET", "watchers?select=id,chat_id&chat_id=not.is.null&blocked=is.false&limit=5000"):
            try:
                send(u["chat_id"], H(txt))
                ok += 1
            except TgErr as e:
                bad += 1
                gone(u["id"], e)
            time.sleep(0.04)
        return f"📣 Готово: надіслано {ok}" + (f", не дійшло {bad}" if bad else ""), ik([("← Адмінка", "a:st")])
    return scr_admin()


def gone(wid, e):
    if e.code == 403:                                         # людина заблокувала бота
        db("PATCH", f"watchers?id=eq.{wid}", {"blocked": True}, "return=minimal")


# ═════════════════════════ TELEGRAM: ОБРОБКА ═════════════════════════
def on_text(w, chat, t):
    st = w.get("state") or {}
    if t.startswith("/start"):
        arg = t[6:].strip()
        m = re.fullmatch(r"adm_(\d+)_([0-9a-f]{24})", arg)
        if m and S["admin_pw"]() and int(m[1]) > time.time() and hmac.compare_digest(m[2], adm_sig(m[1])):
            db("PATCH", f"watchers?id=eq.{w['id']}", {"is_admin": True}, "return=minimal")
            w["is_admin"] = True
            send(chat, "🛠 Тепер ти адмін цього бота. У меню з'явилася кнопка «Адмінка».", menu(w))
            return send(chat, *scr_admin())
        if arg.startswith("adm_"):
            return send(chat, "Посилання для адміна застаріло. Візьми нове в адмінці сайту.", menu(w))
        if re.fullmatch(r"w_[\w-]{16,40}", arg):
            ok = link_web(w, arg[2:])
            send(chat, "✅ Браузер підключено. Знижки за твоїми сповіщеннями приходитимуть сюди." if ok
                 else "Посилання застаріло. Натисни «Підключити Telegram» на сайті ще раз.", menu(w))
            return send(chat, *scr_my(w))
        return send(chat, HELLO, menu(w))
    if t == B_ADM or t == "/admin":
        if w["is_admin"]:
            return send(chat, *scr_admin())
        return send(chat, "Ця команда лише для адміна.", menu(w))
    if t in (B_FIND, B_TOP, B_CATS, B_MY, B_SITE, "/top", "/cats", "/my", "/help") and st:
        set_state(w, {})
    if t == B_FIND:
        return send(chat, "🔍 Напиши, що шукаєш. Наприклад: <i>кава в зернах</i>, <i>підгузки 4</i>, <i>Finish</i>")
    if t in (B_TOP, "/top"):
        d = find({"any_pats": None, "cat_pats": None, "all_pats": None}, 10)
        return send(chat, "🔥 <b>Найбільші знижки зараз</b>\n\n" + items(d["items"]), ik([("🗂 За категоріями", "cp:0"), ("🌐 Усі на сайті", site_url())]))
    if t in (B_CATS, "/cats"):
        return send(chat, *scr_cats())
    if t in (B_MY, "/my"):
        return send(chat, *scr_my(w))
    if t == B_SITE:
        return send(chat, "🌐 Усі знижки на сайті:", ik([("Відкрити «На радарі»", site_url())]))
    if t.startswith("/"):
        return send(chat, HELLO, menu(w))
    if w["is_admin"] and st.get("await") == "bc":
        n = count("watchers?select=id&chat_id=not.is.null&blocked=is.false")
        set_state(w, {"bc": t[:3500]})
        send(chat, H(t[:3500]))
        return send(chat, f"☝️ Так виглядатиме розсилка. Отримають: {n}.", ik([("✅ Надіслати всім", "a:bcgo"), ("Скасувати", "a:bcx")]))
    return send(chat, *scr_text(t))


def on_cb(w, chat, mid, d, msg):
    """Повертає (текст, клавіатура, спливне повідомлення). None замість тексту — екран не міняємо."""
    p = d.split(":")
    n = [int(x) for x in p[1:] if x.isdigit()]
    if p[0] == "a":
        return (*admin_cb(w, chat, p[1]), "") if w["is_admin"] else (None, None, "Лише для адміна")
    if p[0] == "cp":
        return (*scr_cats(n[0]), "")
    if p[0] == "c" and n[0] < len(CATS):
        return (*scr_cat(*n[:2]), "")
    if p[0] in ("wc", "wq"):
        if p[0] == "wc":
            sp = spec_cat(*n[:2])
        else:
            m = re.search(r"«(.+?)» ?(?:·|\n|$)", str(msg.get("text") or ""))
            sp = spec_text(m[1]) if m else None
        if not sp:
            return None, None, "Напиши назву товару ще раз"
        try:
            x = add_watch(w["id"], sp)
        except Err as e:
            return None, None, str(e)
        send(chat, f"🔔 «{H(sp['title'])}» на радарі! Напишу, коли з'явиться нова знижка від {x['min_discount']}% або ціна впаде ще нижче.",
             ik([("⚙️ Змінити відсоток", f"w:{x['id']}"), ("🔔 Мої сповіщення", "my")]))
        return None, None, "Додано на радар"
    if p[0] == "my":
        return (*scr_my(w), "")
    if p[0] == "w":
        return (*scr_watch(w, n[0]), "")
    if p[0] == "md":
        db("PATCH", f"watches?id=eq.{n[0]}&watcher_id=eq.{w['id']}", {"min_discount": max(1, min(90, n[1]))}, "return=minimal")
        if db("GET", f"watches?id=eq.{n[0]}&watcher_id=eq.{w['id']}&select=id"):
            rpc("watch_check", p_watch=n[0], p_seed=True)
        return (*scr_watch(w, n[0]), f"Від {n[1]}%")
    if p[0] == "del":
        db("DELETE", f"watches?id=eq.{n[0]}&watcher_id=eq.{w['id']}", prefer="return=minimal")
        return (*scr_my(w), "Прибрано")
    if p[0] == "pause":
        w["paused"] = not w["paused"]
        db("PATCH", f"watchers?id=eq.{w['id']}", {"paused": w["paused"]}, "return=minimal")
        return (*scr_my(w), "Пауза" if w["paused"] else "Увімкнено")
    return None, None, ""


def api_tg():
    if not token() or not hmac.compare_digest(request.headers.get("X-Telegram-Bot-Api-Secret-Token") or "", hook_secret()):
        return "", 403
    u = request.get_json(silent=True) or {}
    cb, m = u.get("callback_query"), u.get("message")
    msg = (cb or {}).get("message") or m or {}
    chat = (msg.get("chat") or {}).get("id")
    if not chat or (msg.get("chat") or {}).get("type") != "private":
        return "", 200
    fr = (cb or m).get("from") or {}
    name = " ".join(x for x in (fr.get("first_name"), fr.get("last_name")) if x)[:60] + (f" @{fr['username']}" if fr.get("username") else "")
    note = ""
    try:
        w = watcher(chat, name)
        if cb:
            txt, kb, note = on_cb(w, chat, msg.get("message_id"), str(cb.get("data") or ""), msg)
            if txt:
                try:
                    tg("editMessageText", chat_id=chat, message_id=msg["message_id"], text=txt[:4090], parse_mode="HTML",
                       link_preview_options={"is_disabled": True}, **({"reply_markup": kb} if kb else {}))
                except TgErr as e:
                    if "not modified" not in str(e):
                        send(chat, txt, kb)
        elif m.get("text"):
            on_text(w, chat, m["text"].strip()[:4000])
        else:
            send(chat, "Я розумію лише текст. Напиши назву товару.", menu(w))
    except TgErr as e:
        S["log_event"]("warn", f"Бот: {e}")
    except Exception:
        S["log_exc"]("Бот: помилка обробки")
        note = "Щось пішло не так, спробуй ще раз"
        try:
            if not cb:
                send(chat, "⚠️ Щось пішло не так. Спробуй ще раз за хвилину.")
        except TgErr:
            pass
    if cb:
        try:
            tg("answerCallbackQuery", callback_query_id=cb["id"], text=note[:190])
        except TgErr:
            pass
    return "", 200


# ═════════════════════════ МОНІТОРИНГ ═════════════════════════
def quiet():
    """Уночі (22:00–08:00 за Києвом) не пишемо: знахідки чекають ранку."""
    try:
        from zoneinfo import ZoneInfo
        h = datetime.now(ZoneInfo("Europe/Kyiv")).hour
    except Exception:
        h = (datetime.now(timezone.utc) + timedelta(hours=2)).hour
    return h >= 22 or h < 8


def deliver(force=False):
    if not token() or (quiet() and not force):
        return 0
    L = db("GET", f"watch_hits?tg_sent=is.null&created=gte.{quote(now(-3))}&select=id,n,items,watches(title,emoji),"
                  "watchers!inner(id,chat_id)&watchers.chat_id=not.is.null&watchers.paused=is.false&watchers.blocked=is.false&order=id&limit=2000")
    by = {}
    for h in L:
        by.setdefault((h["watchers"]["id"], h["watchers"]["chat_id"]), []).append(h)
    sent = 0
    for (wid, chat), hs in by.items():
        ids = ",".join(str(h["id"]) for h in hs)
        got = {x["id"] for x in db("PATCH", f"watch_hits?id=in.({ids})&tg_sent=is.null", {"tg_sent": now()})}   # забираємо собі: двічі не надішлемо
        hs = [h for h in hs if h["id"] in got]
        if not hs:
            continue
        t, k = "📡 <b>Нове на радарі!</b>", 5 if len(hs) == 1 else 3 if len(hs) < 4 else 2
        for h in hs:
            part = f"\n\n{h['watches']['emoji'] or '🔎'} <b>{H(h['watches']['title'])}</b> · нових: {h['n']}\n\n" + items(h["items"][:k])
            if len(t) + len(part) > 3900:
                t += "\n\n…і ще. Усе є на сайті."
                break
            t += part
        try:
            send(chat, t, ik([("🌐 Усі знахідки", site_url() + "/#alerts"), ("🔔 Мої сповіщення", "my")]))
            sent += 1
        except TgErr as e:
            gone(wid, e)
            if e.code != 403:
                db("PATCH", f"watch_hits?id=in.({ids})", {"tg_sent": None}, "return=minimal")
        time.sleep(0.04)
    return sent


def alerts_run(force_send=False):
    r = db("GET", "meta?k=eq.alerts&select=v")
    if r and time.time() - float((r[0].get("v") or {}).get("t") or 0) < 50:
        return {"skipped": True}
    db("POST", "meta?on_conflict=k", [{"k": "alerts", "v": {"t": time.time()}}], "resolution=merge-duplicates,return=minimal")
    ids, a = [], 0
    while True:
        p = db("GET", f"watches?select=id&order=id&limit=1000&offset={a}")
        ids += [x["id"] for x in p]
        a += 1000
        if len(p) < 1000:
            break

    def one(i):
        try:
            return rpc("watch_check", p_watch=i, p_seed=False) or 0
        except Exception:
            S["log_exc"](f"Сповіщення {i}: перевірка")
            return 0
    with ThreadPoolExecutor(4) as ex:
        res = list(ex.map(one, ids))
    db("DELETE", f"watch_hits?created=lt.{quote(now(-30))}", prefer="return=minimal")
    out = {"watches": len(ids), "found": sum(res), "sent": deliver(force_send)}
    S["log_event"]("info", f"📡 Сповіщення: перевірено {out['watches']}, нових знижок {out['found']}, надіслано {out['sent']}")
    return out


def api_cron():
    """Перевірка сповіщень: раз на день за розкладом Vercel і одразу після кожного оновлення бази. Повтори безпечні."""
    if not S["supa_on"]():
        return jsonify({"error": "немає бази"}), 503
    try:
        return jsonify({"ok": True, "skipped": bool(alerts_run().get("skipped"))})
    except Exception:
        S["log_exc"]("Перевірка сповіщень")
        return jsonify({"error": "не вдалося"}), 500


def kick(log=lambda m: None):
    """Після оновлення бази: просимо сайт на Vercel перевірити сповіщення (токен бота є лише там)."""
    try:
        for i in range(2):
            d = requests.post(site_url() + "/api/cron/alerts", timeout=120).json()
            if not d.get("skipped"):
                return log("📡 Сповіщення про знижки перевірено" if d.get("ok") else "⚠ Сповіщення: " + str(d.get("error")))
            time.sleep(52)
    except Exception as e:
        log("⚠ Сповіщення не перевірено: " + type(e).__name__)


# ═════════════════════════ СПОВІЩЕННЯ НА САЙТІ ═════════════════════════
_rate = {}


def api_watch():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    t0 = time.time()
    hits = [t for t in _rate.get(ip, []) if t0 - t < 60]
    if len(hits) >= 60:
        return jsonify({"error": "Забагато запитів, зачекай хвилину"}), 429
    if len(_rate) > 5000:
        _rate.clear()
    _rate[ip] = hits + [t0]
    b = request.get_json(silent=True) or {}
    tok, act = str(b.get("tok") or ""), b.get("action")
    if not re.fullmatch(r"[a-z0-9]{32}", tok):
        return jsonify({"error": "Онови сторінку"}), 400
    if not S["supa_on"]():
        return jsonify({"error": "Сповіщення працюють лише на сайті з базою"}), 503
    try:
        return _watch(b, act, hashlib.sha256(tok.encode()).hexdigest())
    except Err as e:
        return jsonify({"error": str(e)}), 400
    except (ValueError, TypeError, IndexError, KeyError):
        return jsonify({"error": "Неправильний запит"}), 400
    except Exception:
        S["log_exc"]("Сповіщення на сайті")
        return jsonify({"error": "Сповіщення поки недоступні, спробуй пізніше"}), 502


def _watch(b, act, th):
    r = db("GET", f"watcher_tokens?token_hash=eq.{th}&select=watchers(*)")
    w = r[0]["watchers"] if r else None

    def spec():
        c = b.get("cat")
        if c is None:
            sp = spec_text(b.get("text"))
            if not sp:
                raise Err("Напиши назву товару хоча б з трьох літер")
            return sp
        ci = next(i for i, x in enumerate(CATS) if x["n"] == c) if any(x["n"] == c for x in CATS) else None
        if ci is None:
            raise Err("Немає такої категорії")
        return spec_cat(ci, None if b.get("sub") is None else int(b["sub"]))
    if act == "preview":
        return jsonify(find(spec(), 4, max(1, min(90, int(b.get("min") or 10)))))
    if act in ("add", "link") and not w:
        w = db("POST", "watchers", [{}])[0]
        db("POST", "watcher_tokens", [{"token_hash": th, "watcher_id": w["id"]}], "return=minimal")
    if act == "link":
        code = secrets.token_urlsafe(18)
        db("PATCH", f"watchers?id=eq.{w['id']}", {"link_code": code, "link_exp": now(1 / 24)}, "return=minimal")
        return jsonify({"url": f"https://t.me/{BOT}?start=w_{code}"})
    if act == "add":
        add_watch(w["id"], spec(), b.get("min"))
    elif w and act == "del":
        db("DELETE", f"watches?id=eq.{int(b['id'])}&watcher_id=eq.{w['id']}", prefer="return=minimal")
    elif w and act == "min":
        i = int(b["id"])
        if db("PATCH", f"watches?id=eq.{i}&watcher_id=eq.{w['id']}", {"min_discount": max(1, min(90, int(b["min"])))}):
            rpc("watch_check", p_watch=i, p_seed=True)
    elif w and act == "read":
        db("PATCH", f"watch_hits?watcher_id=eq.{w['id']}&read_at=is.null", {"read_at": now()}, "return=minimal")
        return jsonify({"ok": True})
    elif act not in ("list", "del", "min", "read"):
        raise Err("Невідома дія")
    if not w:
        return jsonify({"watches": [], "hits": [], "unread": 0, "tg": None, "bot": bool(token())})
    if act == "list" and b.get("brief"):
        return jsonify({"unread": count(f"watch_hits?select=id&watcher_id=eq.{w['id']}&read_at=is.null")})
    ws = db("GET", f"watches?watcher_id=eq.{w['id']}&select=id,title,emoji,min_discount&order=id.desc")
    hs = db("GET", f"watch_hits?watcher_id=eq.{w['id']}&select=id,n,items,created,read_at,watches(title,emoji)&order=id.desc&limit=15")
    return jsonify({"watches": ws, "hits": hs, "unread": sum(1 for h in hs if not h["read_at"]),
                    "tg": (w.get("name") or "підключено") if w.get("chat_id") and not w.get("blocked") else None, "bot": bool(token())})


# ═════════════════════════ АДМІНКА САЙТУ: БЛОК БОТА ═════════════════════════
def api_admin_tg():
    out = {"bot": BOT, "token": bool(token()), "new_site": NEW_SITE, "new_ok": new_ok(), "db": False}
    try:
        out["db"] = S["supa_on"]() and isinstance(db("GET", "watchers?select=id&limit=1"), list)
    except Exception:
        pass
    if request.method == "POST":
        a = (request.get_json(silent=True) or {}).get("action")
        if a == "unadmin" and out["db"]:
            db("PATCH", "watchers?is_admin=is.true&id=eq." + re.sub(r"[^0-9a-f-]", "", str(request.get_json().get("id"))), {"is_admin": False}, "return=minimal")
        if a == "setup":
            try:
                me = tg("getMe")
                if me.get("username", "").lower() != BOT.lower():
                    return jsonify({"error": f"Токен від іншого бота: @{me.get('username')}, а потрібен @{BOT}"}), 400
                u = site_url()
                tg("setWebhook", url=u + "/api/tg", secret_token=hook_secret(), allowed_updates=["message", "callback_query"], drop_pending_updates=True)
                tg("setMyCommands", commands=[{"command": "start", "description": "Головне меню"}, {"command": "top", "description": "Найбільші знижки"},
                                              {"command": "cats", "description": "Категорії"}, {"command": "my", "description": "Мої сповіщення"}])
                tg("setMyShortDescription", short_description="Знижки з усіх магазинів. Скажи, що цікавить, і я напишу, коли подешевшає.")
                tg("setMyDescription", description="📡 Стежу за знижками в магазинах України. Напиши назву товару або вибери категорію, і я повідомлю про нову знижку.")
                tg("setChatMenuButton", menu_button={"type": "web_app", "text": "Сайт", "web_app": {"url": u}})
            except TgErr as e:
                return jsonify({"error": str(e)}), 400
    if out["token"]:
        try:
            i = tg("getWebhookInfo")
            out["hook"], out["hook_err"], out["pending"] = i.get("url") or "", i.get("last_error_message") or "", i.get("pending_update_count")
            out["hook_ok"] = out["hook"] == site_url() + "/api/tg"
        except TgErr as e:
            out["hook_err"] = str(e)
        if out["db"] and S["admin_pw"]():
            out["adm_link"] = adm_link()
    if out["db"]:
        out["admins"] = db("GET", "watchers?is_admin=is.true&select=id,name")
        out["users"], out["watches"] = count("watchers?select=id&chat_id=not.is.null&blocked=is.false"), count("watches?select=id")
    return jsonify(out)


def init(g):
    S.update(g)
    app = g["app"]
    app.before_request_funcs.setdefault(None, []).insert(0, before)
    app.add_url_rule("/api/tg", view_func=api_tg, methods=["POST"])
    app.add_url_rule("/api/watch", view_func=api_watch, methods=["POST"])
    app.add_url_rule("/api/cron/alerts", view_func=api_cron, methods=["GET", "POST"])
    app.add_url_rule("/api/admin/tg", view_func=api_admin_tg, methods=["GET", "POST"])
