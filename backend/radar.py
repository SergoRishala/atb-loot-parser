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
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import requests
from flask import Response, jsonify, request

ROOT = Path(__file__).resolve().parent.parent      # корінь проєкту
BRAND = "На радарі"
NEW_SITE = (os.environ.get("SITE_URL") or "https://naradari.vercel.app").rstrip("/")
OLD_HOSTS = {"atb-loot-parser.vercel.app"}
OLD_SITE = "https://atb-loot-parser.vercel.app"
BOT = os.environ.get("TELEGRAM_BOT_NAME") or "naradari_bot"
MAX_WATCHES = 30
# головний адмін бота: тут не сам Telegram ID, а його відбиток (репозиторій відкритий)
OWNER = {"feab7ca2c326346cf61f692f44b89e850f61260f115e540ba0fcadb570ae89ab"}
CATS = json.loads((ROOT / "backend" / "data" / "cats.json").read_text(encoding="utf-8"))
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
    r = Response((ROOT / "frontend" / "site" / "moved.html").read_text(encoding="utf-8").replace("__NEW__", NEW_SITE), mimetype="text/html; charset=utf-8")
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


BRANDS = {"пепсі": "pepsi", "кока": "coca", "кола": "cola", "спрайт": "sprite", "фанта": "fanta", "швепс": "schweppes", "нескафе": "nescafe", "якобс": "jacobs", "лавацца": "lavazza",
          "фейрі": "fairy", "тайд": "tide", "аріель": "ariel", "персил": "persil", "памперс": "pampers", "хагіс": "huggies", "хагіз": "huggies", "колгейт": "colgate", "нівея": "nivea",
          "гарньєр": "garnier", "рошен": "roshen", "мілка": "milka", "орео": "oreo", "снікерс": "snickers", "твікс": "twix", "баунті": "bounty", "кіндер": "kinder", "лейс": "lay", "прінглс": "pringles",
          "монстер": "monster", "фініш": "finish", "сомат": "somat", "дав": "dove", "шаума": "schauma", "пантін": "pantene", "доместос": "domestos", "ленор": "lenor", "лего": "lego",
          "самсунг": "samsung", "айфон": "iphone", "епл": "apple", "сяомі": "xiaomi", "філіпс": "philips", "бош": "bosch", "віскас": "whiskas", "педігрі": "pedigree", "фелікс": "felix"}
BR2 = dict(BRANDS, **{v: k for k, v in BRANDS.items()})


def spec_text(q):
    q = " ".join(str(q or "").split())[:60]
    ws = [w for w in norm(q).split() if len(w) > 1 or w.isdigit()][:8]
    if not ws or not any(len(w) > 2 for w in ws):
        return None

    def st(w):
        return "% " + like(re.sub(r"[аеиіоуюяєїйь]+$", "", w) if len(w) >= 5 and not w.isdigit() else w) + "%"
    ors, alls = [], []
    for w in ws:                                              # «пепсі» шукаємо і як pepsi, і навпаки
        if w in BR2 and len(ors) < 2:
            ors.append([st(w), st(BR2[w])])
        else:
            alls.append(st(w))
    return {"title": q, "emoji": "🔎", "any_pats": ors[0] if ors else None, "cat_pats": ors[1] if len(ors) > 1 else None, "all_pats": alls or None}


def spec_product(name, store):
    """Один конкретний товар в одному магазині: усі слова назви."""
    ws = norm(name).split()[:16]
    if not ws or store not in {x["name"] for x in S["STORES"]}:
        return None
    return {"title": f"{' '.join(str(name).split())[:70]} · {store}", "emoji": "🛒", "any_pats": None, "cat_pats": None,
            "all_pats": [("% " + like(w) + " %") if re.search(r"\d", w) or len(w) < 3 else "%" + like(w) + "%" for w in ws]}


_fn = {"t": 0}                 # коли востаннє виявили, що таблиць/функцій сповіщень у базі немає


def _rx(ps):
    """Шаблони LIKE → один регулярний вираз Postgres (запасний пошук без функції watch_find)."""
    out = []
    for p in ps:
        w = p.replace("\\%", "\0").strip("%").replace("\0", "%").replace("\\_", "_")
        out.append(("\\m" if w.startswith(" ") else "") + re.escape(w.strip()).replace("'", ".") + ("\\M" if w.endswith(" ") else ""))
    return "(" + "|".join(out) + ")"


def find(sp, limit=6, mn=1, stores=None, offset=0):
    """Товари за умовою, найбільші знижки зверху. mn=0 — шукати й товари без знижки."""
    if time.time() - _fn["t"] > 60:
        try:
            return rpc("watch_find", p_any=sp["any_pats"], p_cat=sp["cat_pats"], p_all=sp["all_pats"], p_stores=stores or None,
                       p_min=mn, p_limit=limit, p_offset=offset)
        except Exception as e:
            if "PGRST202" not in str(e) and "404" not in str(e):
                raise
            _fn["t"] = time.time()
    q = "products?select=key,store,name,new_price,old_price,discount,image,url,volume&new_price=gt.0&order=discount.desc,new_price.asc,key.asc"
    if mn > 0:
        q += f"&discount=gte.{mn}&discount=lt.95"
    for ps in ([sp["any_pats"]] if sp["any_pats"] else []) + ([sp["cat_pats"]] if sp["cat_pats"] else []) + [[x] for x in sp["all_pats"] or []]:
        q += "&name=imatch." + quote(_rx(ps), safe="")
    if stores:
        q += "&store=in.(" + quote(",".join('"' + x.replace('"', "") + '"' for x in stores), safe="") + ")"
    x = S["supa_req"]("GET", q + f"&limit={limit}&offset={offset}", headers={"Prefer": "count=exact"})
    return {"n": int((x.headers.get("Content-Range") or "*/0").split("/")[-1] or 0), "items": x.json()}


def has_db():
    """Чи є в базі таблиці сповіщень."""
    try:
        db("GET", "watchers?select=id&limit=1")
        return True
    except Exception:
        return False


ANY = {"title": "Усі знижки", "emoji": "🛍", "any_pats": None, "cat_pats": None, "all_pats": None}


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


def reseed(wid):
    """Після зміни магазинів чи відсотка: теперішні знижки вважаємо вже баченими."""
    for x in db("GET", f"watches?watcher_id=eq.{wid}&select=id"):
        rpc("watch_check", p_watch=x["id"], p_seed=True)


def set_stores(wid, names):
    ok = {x["name"] for x in S["STORES"] if x["ready"]}
    names = [n for n in dict.fromkeys(names) if n in ok]
    db("PATCH", f"watchers?id=eq.{wid}", {"stores": names or None}, "return=minimal")
    reseed(wid)
    return names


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


def tg_photo(chat, img, caption, kb=None, mid=None, top=False):
    """Фото (байти або адреса) з підписом: нове повідомлення або заміна в уже надісланому (mid)."""
    t = token()
    if not t:
        raise TgErr(0, "немає TELEGRAM_BOT_TOKEN")
    a = {"chat_id": chat}
    if kb:
        a["reply_markup"] = json.dumps(kb, ensure_ascii=False)
    fl = {"f": ("p.jpg", img, "image/jpeg")} if isinstance(img, bytes) else None
    src = "attach://f" if fl else img
    if mid:
        m = "editMessageMedia"
        a.update(message_id=mid, media=json.dumps({"type": "photo", "media": src, "caption": caption, "parse_mode": "HTML", "show_caption_above_media": top}, ensure_ascii=False))
    else:
        m = "sendPhoto"
        a.update(caption=caption, parse_mode="HTML", photo=src, show_caption_above_media="true" if top else "false")
    try:
        d = requests.post(f"https://api.telegram.org/bot{t}/{m}", data=a, files=fl, timeout=25).json()
    except Exception as e:
        raise TgErr(0, "немає зв'язку (" + type(e).__name__ + ")") from None
    if not d.get("ok"):
        raise TgErr(d.get("error_code") or 0, str(d.get("description") or "")[:200])
    return d.get("result")


def set_cmds():
    tg("setMyCommands", commands=[{"command": "start", "description": "Головне меню"}, {"command": "feed", "description": "Стрічка товарів"},
                                  {"command": "cats", "description": "Категорії"}, {"command": "my", "description": "Мої сповіщення"}])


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
B_FIND, B_FEED, B_CATS, B_MY, B_ADM = "🔍 Пошук", "📰 Стрічка", "🗂 Категорії", "🔔 Мої сповіщення", "🛠 Адмінка"
B_CODE = "🔑 Код для сайту"                                      # стара кнопка: у частини людей вона ще на екрані


def menu(w):
    rows = [[B_FIND, B_FEED], [B_CATS, B_MY]] + ([[B_ADM]] if w.get("is_admin") else [])
    return {"keyboard": [[{"text": t} for t in r] for r in rows], "resize_keyboard": True, "is_persistent": True}


def money(v):
    return f"{float(v):.2f}".rstrip("0").rstrip(".").replace(".", ",")


def item(p, i=None, cut_=90, gap=""):
    """🟠 Магазин / жирна назва-посилання / стара ціна закреслена / нова жирна зі знижкою."""
    nm = str(p.get("name") or "").strip()
    nm = "<b>" + H(nm if len(nm) <= cut_ else nm[:cut_ - 1].rstrip() + "…") + "</b>"
    u = str(p.get("url") or "")
    if u.startswith("http"):
        nm = f'<a href="{H(u, quote=True)}">{nm}</a>'
    e = next((x["emoji"] for x in S["STORES"] if x["name"] == p.get("store")), "🏪")
    t = (f"{i}. " if i else "") + f"{e} {H(str(p.get('store') or ''))}\n{gap}{nm}\n"
    if p.get("old_price") and float(p["old_price"]) > float(p.get("new_price") or 0):
        t += f"<s>{money(p['old_price'])} грн</s>\n"
    return t + f"<b>{money(p['new_price'])} грн" + (f" ({p['discount']}%)" if p.get("discount") else "") + "</b>"


def items(ps):
    return "\n\n".join(item(p) for p in ps)


def vis(t):
    return len(html.unescape(re.sub(r"<[^>]+>", "", t)))


def row(p, c):
    """Короткий вигляд для великої кількості: один товар — один рядок."""
    nm = str(p.get("name") or "").strip()
    nm = H(nm if len(nm) <= c else nm[:c - 1].rstrip() + "…")
    u = str(p.get("url") or "")
    e = next((x["emoji"] for x in S["STORES"] if x["name"] == p.get("store")), "🏪")
    old = f"<s>{money(p['old_price'])}</s> " if p.get("old_price") and float(p["old_price"]) > float(p.get("new_price") or 0) else ""
    return f"{e} " + (f'<a href="{H(u, quote=True)}">{nm}</a>' if u.startswith("http") else nm) + f" {old}<b>{money(p['new_price'])} грн" + (f" ({p['discount']}%)" if p.get("discount") else "") + "</b>"


def caption(head, ps, foot=""):
    """Підпис до фото: у Telegram до 1024 видимих символів, тож за потреби коротшають назви, а далі й вигляд."""
    if len(ps) == 1:
        return head + "\n\n" + item(ps[0], None, 90, "\n") + foot
    for f, sep, cs in ((item, "\n\n", (90, 70, 50, 36) if len(ps) <= 4 else ()), (row, "\n", (80, 60, 45, 36, 28, 22, 16, 11, 8))):
        for c in cs:
            t = head + "\n\n" + sep.join(f(p, None, c) if f is item else f(p, c) for p in ps) + foot
            if vis(t) <= 1000:
                return t
    return t


def show(chat, ps, head, kb=None, mid=None, foot="", top=False):
    """Фото з ціною, знижкою й логотипом магазину на кожному товарі. top — підпис над фото, щоб кнопки були одразу під ним.
    mid — замінити в наявному повідомленні з фото."""
    cp = caption(head, ps, foot)
    import collage
    img = ps[0]["image"] if len(ps) == 1 and collage.ok_url(ps[0].get("image")) and not collage.load(ps[0]["image"]) else None
    if img:                                                   # ми фото не дістали — може, дістане сам Telegram
        try:
            return tg_photo(chat, img, cp, kb, mid, top)
        except TgErr as e:
            if "not modified" in str(e):
                return None
            if e.code == 403:
                raise
    img = collage.make(ps, S["STORES"])
    try:
        return tg_photo(chat, img, cp, kb, mid, top)
    except TgErr as e:
        if "not modified" in str(e):
            return None
        if e.code == 403 or not mid:
            raise
        return tg_photo(chat, img, cp, kb, None, top)         # старе повідомлення без фото — надсилаємо нове


def count_of(w):
    """Скільки товарів людина хоче бачити на одному фото (1–16, спершу 4)."""
    try:
        r = db("GET", f"meta?k=eq.tgn:{w['id']}&select=v")
        return max(1, min(16, int(r[0]["v"]["n"]))) if r else 4
    except Exception:
        return 4


def set_count(w, n):
    n = max(1, min(16, int(n)))
    db("POST", "meta?on_conflict=k", [{"k": f"tgn:{w['id']}", "v": {"n": n}}], "resolution=merge-duplicates,return=minimal")
    return n


def count_kb(now_, pick, back):
    return ik(*[[(f"✅ {i}" if i == now_ else str(i), f"n{pick[0]}:{i}{pick[1:]}") for i in range(a, a + 4)] for a in (1, 5, 9, 13)], [("← Назад", back)])


def bells(ps, cb):
    """Кнопки «стежити»: на кнопці та сама ціна, що й на фото."""
    if len(ps) == 1:
        return [[("🔔 Стежити за товаром", cb(0))]]
    L = [(f"🔔 {money(p['new_price'])}", cb(i)) for i, p in enumerate(ps)]
    k = 3 if len(L) in (3, 5, 6, 9) else 4
    return [L[i:i + k] for i in range(0, len(L), k)]


BELL = "\n\n🔔 з ціною: стежити за цим товаром"


def qtext(msg):
    m = re.search(r"«(.+?)» ?(?:·|\n|$)", str(msg.get("text") or msg.get("caption") or ""))
    return m[1] if m else None


# ═════════════════════════ TELEGRAM: МЕНЮ ДЛЯ ВСІХ ═════════════════════════
def is_owner(chat):
    return hashlib.sha256(f"naradari-adm-{chat}".encode()).hexdigest() in OWNER


class NoTables(Exception):
    pass


NO_DB = ("🔔 Сповіщення ще вмикаються: у базі немає потрібних таблиць.\n\nПошук, стрічка й категорії вже працюють.")
NO_DB_ADM = ("\n\n🛠 Для адміна: відкрий адмінку сайту → «📡 Telegram-бот» → «Скопіювати SQL», встав у Supabase → SQL Editor і натисни Run.")


def watcher(chat, name, un=None):
    """Людина в базі. Якщо таблиць ще немає — тимчасовий запис без id (сповіщення недоступні, решта працює)."""
    try:
        r = db("GET", f"watchers?chat_id=eq.{chat}&select=*")
        if r:
            w = r[0]
            if w["blocked"] or w.get("name") != name or w.get("username") != un:
                db("PATCH", f"watchers?id=eq.{w['id']}", {"blocked": False, "name": name, "username": un, "last_seen": now()}, "return=minimal")
        else:
            w = db("POST", "watchers?on_conflict=chat_id", [{"chat_id": chat, "name": name, "username": un}], "resolution=merge-duplicates,return=representation")[0]
    except RuntimeError as e:
        if "404" not in str(e) and "PGRST205" not in str(e):
            raise
        w = {"id": None, "chat_id": chat, "name": name, "is_admin": False, "paused": False, "stores": None, "state": {}}
    if not w.get("is_admin") and is_owner(chat):
        w["is_admin"] = True
        if w["id"]:
            db("PATCH", f"watchers?id=eq.{w['id']}", {"is_admin": True}, "return=minimal")
    return w


def now(d=0):
    return (datetime.now(timezone.utc) + timedelta(days=d)).isoformat()


def set_state(w, st):
    if not w["id"]:
        return
    db("PATCH", f"watchers?id=eq.{w['id']}", {"state": st, "last_seen": now()}, "return=minimal")


def merge(old, new):
    """Сповіщення з браузера (old) переходять до людини в Telegram (new)."""
    if old == new:
        return
    titles = {x["title"].lower() for x in db("GET", f"watches?watcher_id=eq.{new}&select=title")}
    for x in db("GET", f"watches?watcher_id=eq.{old}&select=id,title"):
        if x["title"].lower() not in titles and len(titles) < MAX_WATCHES:
            titles.add(x["title"].lower())
            db("PATCH", f"watches?id=eq.{x['id']}", {"watcher_id": new}, "return=minimal")
            db("PATCH", f"watch_hits?watch_id=eq.{x['id']}", {"watcher_id": new}, "return=minimal")
    a = {x["id"]: x["stores"] for x in db("GET", f"watchers?id=in.({old},{new})&select=id,stores")}
    if a.get(old) and not a.get(new):
        db("PATCH", f"watchers?id=eq.{new}", {"stores": a[old]}, "return=minimal")
    db("PATCH", f"watcher_tokens?watcher_id=eq.{old}", {"watcher_id": new}, "return=minimal")
    db("DELETE", f"watchers?id=eq.{old}", prefer="return=minimal")
    reseed(new)


def link_web(w, code):
    """Кнопка «Відкрити бота» на сайті: браузер підключається сам, без коду."""
    r = db("GET", f"watchers?link_code=eq.{code}&link_exp=gt.{quote(now())}&select=id,chat_id")
    if not r:
        return False
    merge(r[0]["id"], w["id"])
    return True


def need(w):
    if not w["id"]:
        raise NoTables()


def scr_cats(page=0):
    n = 16
    L = list(enumerate(CATS))[page * n:(page + 1) * n]
    rows = [[(f"{c['e']} {c['n']}", f"c:{i}") for i, c in L[j:j + 2]] for j in range(0, len(L), 2)]
    nav = ([("← Назад", f"cp:{page - 1}")] if page else []) + ([("Ще →", f"cp:{page + 1}")] if (page + 1) * n < len(CATS) else [])
    return "🗂 <b>Категорії</b>\nВибери, що цікавить:", ik(*rows, nav)


def show_cat(w, chat, mid, ci, si=None):
    sp, c = spec_cat(ci, si), CATS[ci]
    st = w.get("stores") or None
    n = count_of(w)
    d = find(sp, n, 1, st)
    subs = [] if si is not None else [[(s["n"], f"c:{ci}:{j + k}") for k, s in enumerate(c["subs"][j:j + 2])] for j in range(0, len(c["subs"]), 2)]
    ref = f"{ci}" + (f":{si}" if si is not None else "")
    fc = f"{ci}" + (f".{si}" if si is not None else "")
    kb = ik([("Гортати далі ➡️", f"f:{n}:{fc}:-:{n}")] if d["n"] > n else [], [(f"🔔 Стежити: {sp['title']}"[:60], f"wc:{ref}")], *subs,
            [("← " + (c["n"] if si is not None else "Категорії"), f"c:{ci}" if si is not None else "cp:0")])
    head = f"{c['e']} <b>{H(sp['title'])}</b> · знижок: {num(d['n'])}"
    if not d["items"]:
        return send(chat, head + "\n\nЗараз знижок немає. Постав на радар, і я напишу, щойно з'являться.", kb)
    show(chat, d["items"], head, kb, mid, top=True)


def show_search(w, chat, q, off=0, mid=None, n=0):
    sp = spec_text(q)
    if not sp:
        return send(chat, "Напиши назву товару хоча б з трьох літер, наприклад: <i>кава в зернах</i>")
    n = n or count_of(w)
    d = find(sp, n, 0, offset=off)
    ps = d["items"]
    more = [("🌐 Шукати на сайтах магазинів", "ql")]
    if not ps:
        return send(chat, f"🔍 «{H(sp['title'])}» · у базі немає\n\nМожу пошукати прямо на сайтах магазинів або стежити, поки з'явиться.", ik([("🔔 Стежити за всім цим", "wq")], more))
    tot = d["n"]
    kb = ik([("⬅️", f"q:{max(0, off - n) if off else (tot - 1) // n * n}:{n}"), (f"На фото: {n}", f"pq:{off}:{n}"), ("➡️", f"q:{off + n if off + n < tot else 0}:{n}")],
            *bells(ps, lambda i: f"wp:{off + i}:q"), [("🔔 Стежити за всім цим", "wq")], more)
    show(chat, ps, f"🔍 «{H(sp['title'])}» · {off + 1}–{off + len(ps)} з {num(tot)}", kb, mid, BELL if len(ps) > 1 else "", True)


def live_search(q):
    """Живий пошук на сайтах магазинів (ті самі, що й на сайті) — до 25 секунд."""
    keys = [k for k, a in S["ADAPTERS"].items() if a.get("search")]

    def one(k):
        try:
            return requests.get(site_url() + "/api/search1", params={"store": k, "q": q}, timeout=24).json().get("rows") or []
        except Exception:
            return []
    with ThreadPoolExecutor(12) as ex:
        rows = [x for L in ex.map(one, keys) for x in L]
    ws = [w for w in norm(q).split() if len(w) > 2]
    st = [w[:-1] if len(w) >= 5 else w for w in ws]
    good = [x for x in rows if all(w in norm(x.get("name")) for w in st) and (x.get("new_price") or 0) > 0]
    seen, out = set(), []
    for x in sorted(good or rows, key=lambda x: (-(x.get("discount") or 0), x.get("new_price") or 1e9)):
        k = (x.get("store"), norm(x.get("name")))
        if k not in seen and (x.get("new_price") or 0) > 0:
            seen.add(k)
            out.append(x)
    return out


# ── стрічка: товари картками з фото, гортаються кнопками
def skey(k):
    return next((x["name"] for x in S["STORES"] if x["key"] == k), None)


def feed_ctx(w, c, s):
    ci = [int(x) for x in c.split(".")] if re.fullmatch(r"\d+(\.\d+)?", c) else None
    sp = spec_cat(*ci) if ci and ci[0] < len(CATS) else ANY
    return ci, sp, [skey(s)] if s != "-" and skey(s) else (w.get("stores") or None)


def show_feed(w, chat, mid=None, off=0, c="-", s="-", n=0):
    """Стрічка: від 1 до 16 товарів на одному фото, гортається кнопками одразу під ним."""
    ci, sp, st = feed_ctx(w, c, s)
    n = max(1, min(16, n)) if n else count_of(w)
    d = find(sp, n, 1, st, max(0, off))
    if not d["items"] and off:
        off = 0
        d = find(sp, n, 1, st, 0)
    head = " · ".join(x for x in ([f"{sp['emoji']} {H(sp['title'])}"] if ci else []) + ([H(skey(s))] if s != "-" and skey(s) else ["мої магазини"] if st else []) if x) or "Усі магазини"
    flt = [("🗂 Категорія", f"fc:0:{s}"), ("🏪 Магазин", f"fs:{c}")]
    ps, tot = d["items"], d["n"]
    if not ps:
        return send(chat, f"📰 {head}\n\nТут поки немає знижок. Вибери іншу категорію або магазин.", ik(flt, [("↺ Уся стрічка", "f:0:-:-")]))
    last = max(0, (tot - 1) // n * n)
    u = str(ps[0].get("url") or "")
    kb = ik([("⬅️", f"f:{max(0, off - n) if off else last}:{c}:{s}:{n}"), (f"На фото: {n}", f"pf:{off}:{c}:{s}:{n}"), ("➡️", f"f:{off + n if off + n < tot else 0}:{c}:{s}:{n}")],
            [("🛒 Відкрити в магазині", u)] if len(ps) == 1 and u.startswith("http") else [],
            *bells(ps, lambda i: f"wp:{off + i}:{c}:{s}"),
            flt, [("🔔 Стежити: " + sp["title"], "wc:" + ":".join(map(str, ci)))] if ci else [])
    pos = f"{off + 1}" if len(ps) == 1 else f"{off + 1}–{off + len(ps)}"
    show(chat, ps, f"📰 {head} · {pos} з {num(tot)}", kb, mid, BELL if len(ps) > 1 else "", True)


def scr_fc(page, s):
    n = 16
    L = list(enumerate(CATS))[page * n:(page + 1) * n]
    nav = ([("←", f"fc:{page - 1}:{s}")] if page else []) + ([("Ще →", f"fc:{page + 1}:{s}")] if (page + 1) * n < len(CATS) else [])
    return ik(*[[(f"{c['e']} {c['n']}", f"f:0:{i}:{s}") for i, c in L[j:j + 2]] for j in range(0, len(L), 2)], nav, [("Усі категорії", f"f:0:-:{s}")])


def scr_fs(c):
    L = [x for x in S["STORES"] if x["ready"] and not x.get("custom")]
    return ik(*[[(x["name"], f"f:0:{c}:{x['key']}") for x in L[j:j + 3]] for j in range(0, len(L), 3)], [("Усі магазини", f"f:0:{c}:-")])


def scr_stores(w):
    need(w)
    me = set(w.get("stores") or [])
    L = [x for x in S["STORES"] if x["ready"] and not x.get("custom")]
    t = "🏪 <b>Мої магазини</b>\n\n" + (f"Вибрано: {len(me)}. Знижки й стрічка лише з них." if me else "Зараз усі магазини. Натисни на ті, що цікавлять.")
    return t, ik(*[[(("✅ " if x["name"] in me else "") + x["name"], f"st:{x['key']}") for x in L[j:j + 2]] for j in range(0, len(L), 2)],
                 ([("↺ Усі магазини", "st:-")] if me else []), [("← Назад", "my")])


def test_send(w):
    """Приклад сповіщення з теперішніми знижками: таке саме, як справжнє, з фото."""
    L = db("GET", f"watches?watcher_id=eq.{w['id']}&select=*&order=id.desc&limit=5")
    kb = ik([("🔔 Мої сповіщення", "my"), ("🌐 Сайт", site_url())])
    sent = 0
    for x in L or [dict(ANY, min_discount=30, stores=None)]:
        d = find(x, 4, x["min_discount"], x["stores"] or w.get("stores"))
        if d["items"] and sent < 2:
            sent += 1
            show(w["chat_id"], d["items"], f"🧪 <b>Приклад сповіщення</b>\n{x['emoji'] or '🔎'} {H(x['title'])}", kb)
    if not sent:
        d = find(ANY, 4, 30, w.get("stores"))
        t = "🧪 <b>Приклад сповіщення</b>\nНа твої товари зараз знижок немає, тому показую інші"
        show(w["chat_id"], d["items"], t, kb) if d["items"] else send(w["chat_id"], "🧪 Бот працює. Знижок у базі зараз немає.", kb)


def send_test(w):
    if not w.get("chat_id"):
        raise Err("Спершу підключи Telegram")
    if db("GET", f"watchers?id=eq.{w['id']}&test_at=gt.{quote(now(-20 / 86400))}&select=id"):
        raise Err("Щойно вже надіслав. Спробуй за 20 секунд")
    db("PATCH", f"watchers?id=eq.{w['id']}", {"test_at": now()}, "return=minimal")
    try:
        test_send(w)
    except TgErr as e:
        gone(w["id"], e)
        raise Err("Telegram не доставив: бот заблокований. Відкрий його й натисни Start" if e.code == 403 else "Telegram не відповів, спробуй ще раз") from None


def scr_my(w):
    need(w)
    L = db("GET", f"watches?watcher_id=eq.{w['id']}&select=id,title,emoji,min_discount&order=id")
    if not L:
        return "🔔 <b>Мої сповіщення</b>\n\nПоки порожньо. Вибери магазини й категорії або напиши назву товару, і я стежитиму за знижками.", ik([("▶️ Вибрати магазини й категорії", "o1")], [("🧪 Тестове сповіщення", "test")])
    t = f"🔔 <b>Мої сповіщення</b> · {len(L)}" + ("\n⏸ Зараз на паузі" if w["paused"] else "") + f"\nМагазини: {H(', '.join(w['stores'])) if w.get('stores') else 'усі'}\n\nНатисни, щоб змінити або прибрати:"
    return t, ik(*[[(f"{x['emoji'] or '🔎'} {x['title']} · від {x['min_discount']}%"[:60], f"w:{x['id']}")] for x in L],
                 [("▶️ Увімкнути" if w["paused"] else "⏸ Пауза", "pause"), ("➕ Додати", "o2:0")],
                 [("🏪 Мої магазини", "sts"), ("🧪 Тестове сповіщення", "test")], [("🔌 Відключити сайт", "unl")])


def scr_watch(w, i):
    need(w)
    r = db("GET", f"watches?id=eq.{i}&watcher_id=eq.{w['id']}&select=*")
    if not r:
        return scr_my(w)
    x = r[0]
    d = find(x, 3, x["min_discount"], x["stores"] or w.get("stores"))
    t = (f"{x['emoji'] or '🔎'} <b>{H(x['title'])}</b>\nСповіщаю про знижки від {x['min_discount']}%"
         + (f"\nМагазини: {H(', '.join(x['stores']))}" if x["stores"] else "") + f"\nЗараз таких: {d['n']}\n\n" + items(d["items"]))
    return t, ik([(("✓ " if x["min_discount"] == n else "") + f"від {n}%", f"md:{i}:{n}") for n in (10, 20, 30, 50)], [("🗑 Прибрати", f"del:{i}"), ("← Назад", "my")])


HELLO = ("📡 <b>На радарі</b>: знижки з усіх магазинів в одному місці.\n\n"
         "Вибери магазини й категорії або напиши назву товару, наприклад <i>кава</i>. "
         "Я напишу, коли з'явиться нова знижка або ціна впаде ще нижче.")


# ── перші кроки після Start: спершу магазини, потім категорії або конкретний товар
def scr_start(w):
    need(w)
    me = set(w.get("stores") or [])
    L = [x for x in S["STORES"] if x["ready"] and not x.get("custom")]
    t = "🏪 <b>Крок 1 з 2. У яких магазинах шукати?</b>\n\n" + (f"Вибрано: {len(me)}. Можна додати ще або йти далі." if me else "Натисни на свої магазини. Якщо не вибереш жодного, шукатиму в усіх.")
    return t, ik(*[[(("✅ " if x["name"] in me else "") + x["name"], f"os:{x['key']}") for x in L[j:j + 2]] for j in range(0, len(L), 2)],
                 [("↺ Усі магазини", "os:-")] if me else [], [("Далі ➡️", "o2:0")])


def scr_want(w, page=0):
    need(w)
    n = 16
    have = {x["title"].lower() for x in db("GET", f"watches?watcher_id=eq.{w['id']}&select=title")}
    mark = lambda t, e: ("✅ " if t.lower() in have else e + " ") + t
    L = list(enumerate(CATS))[page * n:(page + 1) * n]
    nav = ([("← Назад", f"o2:{page - 1}")] if page else []) + ([("Ще категорії →", f"o2:{page + 1}")] if (page + 1) * n < len(CATS) else [])
    t = ("🎯 <b>Крок 2 з 2. Що тебе цікавить?</b>\n\nНатисни на категорії, можна кілька.\n"
         "Або просто напиши мені назву товару, наприклад <i>кава в зернах</i>, і вибери той, за яким стежити.")
    return t, ik([(mark(ANY["title"], ANY["emoji"]), f"oc:-:{page}")], *[[(mark(c["n"], c["e"]), f"oc:{i}:{page}") for i, c in L[j:j + 2]] for j in range(0, len(L), 2)],
                 nav, [("🏪 Магазини", "o1"), ("✅ Готово", "o3")])


def flip_want(w, ci, page):
    """Категорія у кроці 2: натиснув — стежу, натиснув ще раз — прибрав."""
    sp = spec_cat(ci) if ci is not None else ANY
    old = [x["id"] for x in db("GET", f"watches?watcher_id=eq.{w['id']}&select=id,title") if x["title"].lower() == sp["title"].lower()]
    if old:
        db("DELETE", f"watches?id=in.({','.join(map(str, old))})&watcher_id=eq.{w['id']}", prefer="return=minimal")
    else:
        add_watch(w["id"], sp, 10 if ci is not None else 50)
    return (*scr_want(w, page), "Прибрано" if old else "Додано на радар")


def scr_begin(w):
    """Що показати після Start: нові проходять кроки, решта бачить свої сповіщення."""
    if db("GET", f"watches?watcher_id=eq.{w['id']}&select=id&limit=1"):
        return scr_my(w)
    return scr_want(w) if w.get("stores") else scr_start(w)



# ═════════════════════════ TELEGRAM: АДМІНКА ═════════════════════════
def own(method, path, body=None, timeout=60):
    """Запит до власної адмінки сайту від імені адміна (той самий шлях, що й кнопки на сторінці)."""
    r = requests.request(method, site_url() + path, json=body, cookies={"akcii_admin": S["_session_token"]()}, timeout=timeout)
    d = r.json()
    if r.status_code >= 400:
        raise Err(str(d.get("error") or r.status_code)[:300])
    return d


def dt(s):
    try:
        x = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return (x.astimezone(timezone(timedelta(hours=2))) if x.tzinfo else x).strftime("%d.%m %H:%M")
    except Exception:
        return "невідомо"


def num(n):
    return f"{int(n or 0):,}".replace(",", " ")


def meta_db():
    return (db("GET", "meta?k=eq.db&select=v") or [{}])[0].get("v") or {}


def scr_admin():
    k = (S["_rpc"]("an_report", p_days=1, p_excl=True) or {}).get("kpi") or {}
    t = (f"🛠 <b>Адмінка «{BRAND}»</b>\n\n👀 Гостей за добу: <b>{num(k.get('visitors'))}</b> (нових {num(k.get('new_visitors'))})\n🔍 Пошуків: <b>{num(k.get('searches'))}</b>\n"
         f"🛍 Товарів у базі: <b>{num(count('products?select=key'))}</b>\n🕒 База оновлена: <b>{dt(meta_db().get('updated'))}</b>")
    if has_db():
        t += (f"\n\n🤖 Людей у боті: <b>{count('watchers?select=id&chat_id=not.is.null&blocked=is.false')}</b>\n🔔 Сповіщень: <b>{count('watches?select=id')}</b>"
              f"\n📨 Знахідок за добу: <b>{count('watch_hits?select=id&created=gte.' + quote(now(-1)))}</b>")
    else:
        t += "\n\n⚠️ Таблиць сповіщень ще немає." + NO_DB_ADM.replace("\n\n🛠 Для адміна: в", " В")
    return t, ik([("🔄 Оновити базу", "a:up"), ("🗄 База", "a:db")], [("📊 Статистика", "a:an:1"), ("👥 Люди в боті", "a:us")],
                 [("📣 Розсилка", "a:bc"), ("🔔 Перевірити знижки", "a:run")], [("📬 Що мені надсилати", "a:nt"), ("📈 Сьогодні", "a:day")],
                 [("⚙️ Сайт", "a:set"), ("🧾 Журнал", "a:log")],
                 [("🖥 Повна адмінка", site_url() + "/admin"), ("⟳", "a:st")])


def last_job():
    r = db("GET", "jobs?or=(title.like.*новлення*,title.like.*оповнення*)&select=*&order=updated_at.desc&limit=1")
    return r[0] if r else None


def job_live(j):
    age = (datetime.now(timezone.utc) - datetime.fromisoformat(j["updated_at"])).total_seconds()
    return j["status"] in ("running", "queued") and age < (90 if j["status"] == "queued" else 45)


def scr_up():
    j, wk = last_job(), S["worker_status"]()
    t = "🔄 <b>Оновлення бази</b>\n\n🖥 Mac: " + ("🟢 онлайн" if wk.get("online") else "⚪️ не запущений (naradari.command)")
    live = bool(j and job_live(j))
    if j:
        st = (j.get("snap") or {}).get("stats") or {}
        t += f"\n\n{'⏳ <b>Зараз іде</b>' if live else '🏁 Останнє'}: {H(j.get('title') or '')}\n{dt(j['updated_at'])} · товарів: {num(st.get('products'))}"
        if not live and j["status"] == "running":
            t += "\n⚠️ Обірвалося, але зібране вже в базі"
        t += "".join(f"\n<code>{H(x.get('t', ''))}</code> {H(str(x.get('m', ''))[:110])}" for x in (j.get("log") or [])[-4:])
    if live:
        return t, ik([("⟳ Оновити статус", "a:up")], [("⏹ Зупинити й зберегти", f"a:stop:{j['id']}")], [("← Адмінка", "a:st")])
    return t + "\n\nЩо оновити?", ik([("🛍 Усі магазини", "a:upq:all")], *store_rows("a:upq:"), [("⟳", "a:up"), ("← Адмінка", "a:st")])


def store_rows(pre):
    L = [x for x in S["STORES"] if x["ready"] and not x.get("custom")]
    return [[(x["name"], pre + x["key"]) for x in L[j:j + 3]] for j in range(0, len(L), 3)]


def scr_upq(k):
    wk = S["worker_status"]().get("online")
    nm = "усі магазини" if k == "all" else skey(k)
    t = f"🔄 Оновити: <b>{H(nm or '?')}</b>\n\n"
    rows = []
    if wk:
        t += "🖥 Mac онлайн, це найнадійніше.\n"
        rows.append([("🖥 На Mac", f"a:upgo:{k}:m")])
    if k in S["MAC_ONLY"]:
        t += "Цей магазин не пускає сервери Vercel, його можна оновити лише на Mac." + ("" if wk else " Запусти на ньому naradari.command.")
    else:
        t += "☁️ Vercel працює до 4,5 хв" + (", тому всі магазини за раз не встигне: доповнить базу, скільки зможе." if k == "all" else ".")
        rows.append([("☁️ На Vercel", f"a:upgo:{k}:v")])
    return t, ik(*rows, [("← Назад", "a:up")])


def up_go(k, where):
    ready = [x["key"] for x in S["STORES"] if x["ready"]]
    keys = [x for x in (ready if k == "all" else [k]) if x in ready and (where == "m" or x not in S["MAC_ONLY"])]
    if not keys:
        raise Err("Цей магазин тут не оновити")
    j = last_job()
    if j and job_live(j):
        raise Err("Оновлення вже йде")
    b = {"type": "queue" if where == "m" else "update", "target": "append" if k == "all" and where == "v" else "main", "settings": {"stores": keys}, "jid": secrets.token_hex(5)}
    if where == "m":
        own("POST", "/api/job", b)
        return
    try:                                                      # сервер тримає цей запит до кінця оновлення; ми не чекаємо
        own("POST", "/api/job", dict(b, hold=True), timeout=4)
    except requests.exceptions.ReadTimeout:
        pass


def scr_db():
    m = meta_db()
    L = sorted((m.get("stores") or {}).items(), key=lambda x: -x[1])
    t = (f"🗄 <b>База</b>\n\nТоварів: <b>{num(count('products?select=key'))}</b>, зі знижкою: <b>{num(count('products?select=key&discount=gt.0'))}</b>\n"
         f"Оновлена: {dt(m.get('updated'))}\n\n" + "\n".join(f"{H(a)}: <b>{num(b)}</b>" for a, b in L))
    return t, ik([("🔄 Оновити базу", "a:up")], [("🗑 Очистити магазин", "a:cl"), ("🧹 Прибрати сміття", "a:clq:junk")], [("🗑 Очистити всю базу", "a:clq:all")], [("← Адмінка", "a:st")])


def scr_an(days):
    R = S["_rpc"]("an_report", p_days=days, p_excl=True) or {}
    k, top = R.get("kpi") or {}, {}
    for e in db("GET", f"events?select=data&type=eq.search&t=gte.{quote(now(-days))}&is_admin=not.is.true&limit=3000"):
        q = str((e.get("data") or {}).get("q") or "").strip().lower()
        if q:
            top[q] = top.get(q, 0) + 1
    sec = int(k.get("median_secs") or 0)
    t = (f"📊 <b>Статистика за {days} дн.</b>\n\n👀 Гостей: <b>{num(k.get('visitors'))}</b>, нових {num(k.get('new_visitors'))}\n🔁 Візитів: {num(k.get('sessions'))}\n"
         f"⏱ Типовий час на сайті: {sec // 60} хв {sec % 60} с\n🔍 Пошуків: {num(k.get('searches'))}\n🏪 Відкрили магазин: {num(k.get('store_opens'))}\n📦 Відкрили товар: {num(k.get('product_opens'))}\n"
         f"🛒 У кошик: {num(k.get('cart_adds'))}\n↗️ Пішли в магазин: {num(k.get('out_clicks'))}\n🟢 Зараз на сайті: {num((R.get('live') or {}).get('now5'))}")
    if top:
        t += "\n\n<b>Що шукають</b>\n" + "\n".join(f"{n} × {H(q[:40])}" for q, n in sorted(top.items(), key=lambda x: -x[1])[:10])
    pl = [p for p in R.get("places") or [] if p.get("city")][:5]
    if pl:
        t += "\n\n<b>Звідки</b>\n" + ", ".join(f"{H(p['city'])} {p['n']}" for p in pl)
    return t, ik([(("• " if d == days else "") + n, f"a:an:{d}") for d, n in ((1, "Доба"), (7, "Тиждень"), (30, "Місяць"))], [("🖥 Велика аналітика", site_url() + "/admin/analytics")], [("← Адмінка", "a:st")])


def scr_users():
    L = db("GET", "watchers?chat_id=not.is.null&select=id,name,is_admin,paused,blocked,stores,last_seen,watches(title,min_discount)&order=last_seen.desc&limit=25")
    c = {}
    for x in db("GET", "watches?select=title,emoji&limit=5000"):
        k = f"{x['emoji'] or '🔎'} {x['title'].lower()}"
        c[k] = c.get(k, 0) + 1
    t = f"👥 <b>Люди в боті</b> · {count('watchers?select=id&chat_id=not.is.null')}\n"
    for u in L:
        ws = ", ".join(f"{x['title']} {x['min_discount']}%" for x in u["watches"][:4])
        t += (f"\n{'🛠 ' if u['is_admin'] else ''}{'🚫 ' if u['blocked'] else '⏸ ' if u['paused'] else ''}<b>{H(u['name'] or 'без імені')}</b> · {dt(u['last_seen'])}\n"
              f"{H(ws) or 'без сповіщень'}{H(' · ' + ', '.join(u['stores'][:4])) if u['stores'] else ''}\n")
    if c:
        t += "\n<b>За чим стежать найчастіше</b>\n" + "\n".join(f"{n} × {H(k)}" for k, n in sorted(c.items(), key=lambda x: -x[1])[:10])
    return t, ik([("← Адмінка", "a:st")])


def scr_set():
    ai, it = S["ai_enabled"](), S["get_intro"]()["on"]
    return ("⚙️ <b>Сайт</b>\n\nНатисни, щоб перемкнути:", ik([("🤖 Вкладка ШІ: " + ("увімкнена ✅" if ai else "вимкнена ⬜️"), "a:ai")], [("🎬 Заставка: " + ("увімкнена ✅" if it else "вимкнена ⬜️"), "a:in")],
            [("🏪 Магазини, кольори, логотипи", site_url() + "/admin")], [("← Адмінка", "a:st")]))


def scr_log():
    L = db("GET", "logs?select=t,level,src,msg&level=in.(warn,error)&order=t.desc&limit=12")
    return ("🧾 <b>Останні попередження й помилки</b>\n\n" + ("\n".join(f"{'🔴' if x['level'] == 'error' else '🟡'} {dt(x['t'])} {H(str(x['msg'])[:160])}" for x in L) or "Усе чисто"),
            ik([("⟳", "a:log"), ("← Адмінка", "a:st")]))


ASK_CLEAR = "🗑 Щоб очистити"


def admin_cb(w, chat, a, p=()):
    back = ik([("← Адмінка", "a:st")])
    p = list(p) + ["", ""]
    if a == "up":
        return scr_up()
    if a == "upq":
        return scr_upq(p[0])
    if a == "upgo":
        up_go(p[0], p[1])
        return "🚀 Запустив оновлення: <b>" + H("усі магазини" if p[0] == "all" else skey(p[0]) or "") + "</b>\n\nКоли закінчиться, напишу.", ik([("⏳ Дивитись хід", "a:up")], [("← Адмінка", "a:st")])
    if a == "stop":
        own("POST", f"/api/job/{re.sub('[^a-f0-9]', '', p[0])}/stop", {"save": True})
        return "⏹ Зупиняю. Зібране збережеться.", ik([("⏳ Статус", "a:up")], [("← Адмінка", "a:st")])
    if a == "db":
        return scr_db()
    if a == "cl":
        return "🗑 Який магазин очистити?", ik(*store_rows("a:clq:"), [("← База", "a:db")])
    if a == "clq":
        what = "ВСЮ БАЗУ" if p[0] == "all" else "сміття (товари без ціни)" if p[0] == "junk" else f"магазин {skey(p[0])}"
        if p[0] == "junk":
            return "🧹 Прибрати товари без ціни й назви?", ik([("Так, прибрати", "a:clgo:junk")], [("← База", "a:db")])
        send(chat, f"{ASK_CLEAR} <b>{H(what)}</b>, напиши у відповідь слово <code>ОЧИСТИТИ</code>.\nПовернути товари можна буде лише новим оновленням.\n<i>код: {H(p[0])}</i>",
             {"force_reply": True, "input_field_placeholder": "ОЧИСТИТИ"})
        return None, None
    if a == "clgo" and p[0] == "junk":
        return "🧹 " + H(own("POST", "/api/admin/db/clear", {"confirm": "ОЧИСТИТИ", "scope": "junk"}, 120).get("msg", "")), back
    if a == "an":
        return scr_an(int(p[0] or 1))
    if a == "set":
        return scr_set()
    if a == "ai":
        S["ai_set"](not S["ai_enabled"]())
        return scr_set()
    if a == "in":
        m = own("POST", "/api/admin/intro", {"on": not S["get_intro"]()["on"]}).get("msg", "")
        return "🎬 " + H(m), ik([("⚙️ Сайт", "a:set"), ("← Адмінка", "a:st")])
    if a == "log":
        return scr_log()
    if a in ("nt", "day"):
        import notify
        return notify.screen(a, [x for x in p if x])
    if a in ("us", "run", "bc", "bcx", "bcgo"):
        need(w)
    if a == "us":
        return scr_users()
    if a == "run":
        r = alerts_run(force_send=True)
        return f"🔔 Перевірено сповіщень: {r.get('watches', 0)}\nНових знахідок: {r.get('found', 0)}\nНадіслано повідомлень: {r.get('sent', 0)}" \
               + ("\n\nПеревірка щойно вже була, спробуй за хвилину." if r.get("skipped") else ""), back
    if a == "bc":
        set_state(w, {"await": "bc"})
        return "📣 Напиши текст розсилки одним повідомленням. Перед надсиланням покажу, як він виглядає.", ik([("Скасувати", "a:bcx")])
    if a == "bcx":
        set_state(w, {})
        return "Розсилку скасовано.", back
    if a == "bcgo":
        txt = (w.get("state") or {}).get("bc")
        if not txt:
            return "Тексту розсилки вже немає. Почни спочатку.", ik([("📣 Розсилка", "a:bc")])
        set_state(w, {})                                      # спершу прибираємо, щоб повторний тап не надіслав двічі
        ok, bad = broadcast(txt)
        return f"📣 Готово: надіслано {ok}" + (f", не дійшло {bad}" if bad else ""), back
    return scr_admin()


def broadcast(txt):
    ok = bad = 0
    for u in db("GET", "watchers?select=id,chat_id&chat_id=not.is.null&blocked=is.false&limit=5000"):
        try:
            send(u["chat_id"], H(txt))
            ok += 1
        except TgErr as e:
            bad += 1
            gone(u["id"], e)
        time.sleep(0.04)
    return ok, bad


def gone(wid, e):
    if e.code == 403:                                         # людина заблокувала бота
        db("PATCH", f"watchers?id=eq.{wid}", {"blocked": True}, "return=minimal")


# ═════════════════════════ TELEGRAM: ОБРОБКА ═════════════════════════
def on_text(w, chat, t):
    st = w.get("state") or {}
    if t.startswith("/start"):
        arg = t[6:].strip()
        m = re.fullmatch(r"adm_(\d+)_([0-9a-f]{24})", arg)
        if m and w["id"] and S["admin_pw"]() and int(m[1]) > time.time() and hmac.compare_digest(m[2], adm_sig(m[1])):
            db("PATCH", f"watchers?id=eq.{w['id']}", {"is_admin": True}, "return=minimal")
            w["is_admin"] = True
            import notify
            notify.on_new_admin(w.get("name"))
            send(chat, "🛠 Тепер ти адмін цього бота. У меню з'явилася кнопка «Адмінка».", menu(w))
            return send(chat, *scr_admin())
        if arg.startswith("adm_") and w["is_admin"]:
            send(chat, "🛠 Ти вже адмін.", menu(w))
            return send(chat, *scr_admin())
        if arg.startswith("adm_"):
            return send(chat, "Посилання для адміна застаріло. Візьми нове в адмінці сайту.", menu(w))
        if re.fullmatch(r"w_[\w-]{16,40}", arg):
            need(w)
            ok = link_web(w, arg[2:])
            send(chat, "✅ Сайт підключено. Знижки приходитимуть сюди." if ok
                 else "Посилання із сайту застаріло. Натисни на сайті «Відкрити бота» ще раз.", menu(w))
            if ok:
                w = db("GET", f"watchers?id=eq.{w['id']}&select=*")[0]      # разом із браузером могли прийти вибрані магазини
            return send(chat, *scr_begin(w))
        send(chat, HELLO, menu(w))
        if w["id"]:
            return send(chat, *scr_begin(w))
        return send(chat, NO_DB + NO_DB_ADM) if w["is_admin"] else show_feed(w, chat)
    if t == B_ADM or t == "/admin":
        if w["is_admin"]:
            return send(chat, *scr_admin())
        return send(chat, "Ця команда лише для адміна.", menu(w))
    if t in (B_FIND, B_FEED, B_CATS, B_MY, B_CODE, "/feed", "/top", "/cats", "/my", "/code", "/help") and st:
        set_state(w, {})
    if t == B_FIND:
        return send(chat, "🔍 Напиши, що шукаєш. Наприклад: <i>кава в зернах</i>, <i>підгузки 4</i>, <i>Finish</i>")
    if t in (B_FEED, "/feed"):
        return show_feed(w, chat)
    if t == "/top":
        return show_feed(w, chat)
    if t in (B_CATS, "/cats"):
        return send(chat, *scr_cats())
    if t in (B_MY, "/my"):
        return send(chat, *scr_my(w))
    if t in (B_CODE, "/code"):
        return send(chat, "Код більше не потрібен. На сайті натисни кружечок Telegram, а потім «Відкрити бота».", menu(w))
    if t.startswith("/"):
        return send(chat, HELLO, menu(w))
    if w["is_admin"] and st.get("await") == "bc":
        n = count("watchers?select=id&chat_id=not.is.null&blocked=is.false")
        set_state(w, {"bc": t[:3500]})
        send(chat, H(t[:3500]))
        return send(chat, f"☝️ Так виглядатиме розсилка. Отримають: {n}.", ik([("✅ Надіслати всім", "a:bcgo"), ("Скасувати", "a:bcx")]))
    return show_search(w, chat, t)


def on_reply(w, chat, t, src):
    """Відповідь на запит бота «напиши ОЧИСТИТИ»."""
    if not (w["is_admin"] and src.startswith(ASK_CLEAR)):
        return False
    m = re.search(r"код: (\w+)", src)
    if t.strip().upper() != "ОЧИСТИТИ" or not m:
        send(chat, "Не очищаю: слово не збіглося.", menu(w))
        return True
    b = {"confirm": "ОЧИСТИТИ", "scope": "all"} if m[1] == "all" else {"confirm": "ОЧИСТИТИ", "scope": "store", "store": skey(m[1])}
    send(chat, "🗑 " + H(own("POST", "/api/admin/db/clear", b, 120).get("msg", "")), menu(w))
    return True


def on_cb(w, chat, mid, d, msg):
    """Повертає (текст, клавіатура, спливне повідомлення). None замість тексту — екран не міняємо."""
    p = d.split(":")
    n = [int(x) for x in p[1:] if x.isdigit()]
    if p[0] == "a":
        return (*admin_cb(w, chat, p[1], p[2:]), "") if w["is_admin"] else (None, None, "Лише для адміна")
    if p[0] == "f":
        show_feed(w, chat, mid if msg.get("photo") else None, int(p[1]), p[2], p[3], int(p[4]) if len(p) > 4 else 0)
        return None, None, ""
    if p[0] in ("fc", "fs"):
        tg("editMessageReplyMarkup", chat_id=chat, message_id=mid, reply_markup=scr_fc(int(p[1]), p[2]) if p[0] == "fc" else scr_fs(p[1]))
        return None, None, ""
    if p[0] in ("q", "ql"):
        q = qtext(msg)
        if not q:
            return None, None, "Напиши назву товару ще раз"
        if p[0] == "q":
            show_search(w, chat, q, int(p[1]), mid if msg.get("photo") else None, max(0, min(16, int(p[2]))) if len(p) > 2 else 0)
            return None, None, ""
        send(chat, "🌐 Шукаю на сайтах магазинів, до 25 секунд…")
        L = live_search(q)
        if not L:
            send(chat, f"🌐 «{H(q)}» · на сайтах магазинів нічого не знайшов. Спробуй коротшу назву.", ik([("🔔 Стежити за всім цим", "wq")]))
        else:
            ps = L[:count_of(w)]
            show(chat, ps, f"🌐 «{H(q)}» · на сайтах магазинів: {len(L)}", ik(*bells(ps, lambda i: f"wl:{i}"), [("🔔 Стежити за всім цим", "wq")]), foot=BELL if len(ps) > 1 else "", top=True)
        return None, None, ""
    if p[0] in ("pf", "pq"):                                  # вибір кількості товарів на фото
        n = int(p[-1])
        kb = count_kb(n, "f:" + ":".join(p[1:4]), "f:" + ":".join(p[1:])) if p[0] == "pf" else count_kb(n, f"q:{p[1]}", f"q:{p[1]}:{n}")
        tg("editMessageReplyMarkup", chat_id=chat, message_id=mid, reply_markup=kb)
        return None, None, "Скільки товарів показувати на фото?"
    if p[0] in ("nf", "nq"):
        n, ph = set_count(w, p[1]), mid if msg.get("photo") else None
        if p[0] == "nf":
            show_feed(w, chat, ph, int(p[2]), p[3], p[4], n)
        else:
            q = qtext(msg)
            if not q:
                return None, None, "Напиши назву товару ще раз"
            show_search(w, chat, q, int(p[2]), ph, n)
        return None, None, f"Тепер на фото: {n}"
    if p[0] in ("wp", "wl"):
        need(w)
        q = qtext(msg)
        if p[0] == "wl":
            L = live_search(q) if q else []
            x = L[int(p[1])] if len(L) > int(p[1]) else None
        elif p[2] == "q":
            x = (find(spec_text(q), 1, 0, offset=int(p[1]))["items"] or [None])[0] if q else None
        else:
            _, sp, st = feed_ctx(w, p[2], p[3])
            x = (find(sp, 1, 1, st, int(p[1]))["items"] or [None])[0]
        sp = spec_product(x["name"], x["store"]) if x else None
        if not sp:
            return None, None, "Не знайшов цей товар, спробуй ще раз"
        try:
            y = add_watch(w["id"], sp, 1, [x["store"]])
        except Err as e:
            return None, None, str(e)
        send(chat, f"🛒 <b>{H(x['name'])}</b>\n{H(x['store'])} · на радарі!\n\n" + ("Зараз на нього вже є знижка. Напишу, коли ціна впаде ще нижче." if x.get("discount") else "Напишу, щойно він буде на акції."),
             ik([("⚙️ Налаштувати", f"w:{y['id']}"), ("🔔 Мої сповіщення", "my")]))
        return None, None, "Додано на радар"
    if p[0] == "sts":
        return (*scr_stores(w), "")
    if p[0] == "st":
        need(w)
        me = list(w.get("stores") or [])
        nm = skey(p[1])
        me = [] if p[1] == "-" else [x for x in me if x != nm] if nm in me else me + [nm]
        w["stores"] = set_stores(w["id"], me)
        return (*scr_stores(w), "")
    if p[0] == "os":
        need(w)
        me, nm = list(w.get("stores") or []), skey(p[1])
        me = [] if p[1] == "-" else [x for x in me if x != nm] if nm in me else me + [nm]
        w["stores"] = set_stores(w["id"], [x for x in me if x])
        return (*scr_start(w), "")
    if p[0] == "o1":
        return (*scr_start(w), "")
    if p[0] == "o2":
        return (*scr_want(w, n[0]), "")
    if p[0] == "oc":
        need(w)
        if p[1] != "-" and n[0] >= len(CATS):
            return None, None, ""
        return flip_want(w, None if p[1] == "-" else n[0], n[-1])
    if p[0] == "o3":
        return (*scr_my(w), "Готово")
    if p[0] == "test":
        need(w)
        try:
            send_test(w)
        except Err as e:
            return None, None, str(e)
        return None, None, "Надіслав приклад"
    if p[0] == "unl":
        need(w)
        db("DELETE", f"watcher_tokens?watcher_id=eq.{w['id']}", prefer="return=minimal")
        return "Усі браузери відключено. Сповіщення в боті лишилися.", ik([("🔔 Мої сповіщення", "my")]), ""
    if p[0] == "cp":
        return (*scr_cats(n[0]), "")
    if p[0] == "c" and n[0] < len(CATS):
        show_cat(w, chat, mid if msg.get("photo") else None, *n[:2])
        return None, None, ""
    if p[0] in ("wc", "wq", "wa"):
        need(w)
        if p[0] == "wa":
            sp = ANY
        elif p[0] == "wc":
            sp = spec_cat(*n[:2])
        else:
            q = qtext(msg)
            sp = spec_text(q) if q else None
        if not sp:
            return None, None, "Напиши назву товару ще раз"
        try:
            x = add_watch(w["id"], sp, 50 if p[0] == "wa" else 10)
        except Err as e:
            return None, None, str(e)
        send(chat, f"🔔 «{H(sp['title'])}» на радарі! Напишу, коли з'явиться нова знижка від {x['min_discount']}% або ціна впаде ще нижче.",
             ik([("⚙️ Змінити відсоток", f"w:{x['id']}"), ("🔔 Мої сповіщення", "my")]))
        return None, None, "Додано на радар"
    if p[0] == "my":
        return (*scr_my(w), "")
    if p[0] == "w":
        return (*scr_watch(w, n[0]), "")
    if p[0] in ("md", "del", "pause"):
        need(w)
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
        w = watcher(chat, name, (fr.get("username") or "").lower() or None)
        if cb:
            txt, kb, note = on_cb(w, chat, msg.get("message_id"), str(cb.get("data") or ""), msg)
            if txt:
                try:
                    tg("editMessageText", chat_id=chat, message_id=msg["message_id"], text=txt[:4090], parse_mode="HTML",
                       link_preview_options={"is_disabled": True}, **({"reply_markup": kb} if kb else {}))
                except TgErr as e:
                    if "not modified" not in str(e):
                        send(chat, txt, kb)
        elif m.get("text") and on_reply(w, chat, m["text"], str((m.get("reply_to_message") or {}).get("text") or "")):
            pass
        elif m.get("text"):
            on_text(w, chat, m["text"].strip()[:4000])
        else:
            send(chat, "Я розумію лише текст. Напиши назву товару.", menu(w))
    except NoTables:
        note = "Сповіщення ще вмикаються"
        try:
            send(chat, NO_DB + (NO_DB_ADM if w["is_admin"] else ""), menu(w))
        except TgErr:
            pass
    except Err as e:
        note = str(e)
        if not cb:
            send(chat, "⚠️ " + H(str(e)))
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
        try:
            for i, h in enumerate(hs[:4]):                    # на кожне сповіщення — картинка з фото товарів
                ps = h["items"][:4]
                kb = ik([("🔔 Мої сповіщення", "my"), ("🌐 Усі знахідки", site_url() + "/#alerts")])
                more = f"\n\n…і ще {num(h['n'] - len(ps))}" if h["n"] > len(ps) else ""
                show(chat, ps, f"📡 <b>Нове на радарі!</b>\n{h['watches']['emoji'] or '🔎'} {H(h['watches']['title'])}", kb, foot=more)
                time.sleep(0.05)
            if len(hs) > 4:
                send(chat, "📡 Є нові знижки ще за сповіщеннями: " + ", ".join(H(h["watches"]["title"]) for h in hs[4:20]), ik([("🌐 Подивитись на сайті", site_url() + "/#alerts")]))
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

    # окремий товар: акція скінчилась кілька днів тому й почалась знову — це нова акція, навіть якщо ціна та сама
    pr, a = [], 0
    while True:
        p = db("GET", f"watches?emoji=eq.{quote('🛒')}&select=id&order=id&limit=1000&offset={a}")
        pr += [str(x["id"]) for x in p]
        a += 1000
        if len(p) < 1000:
            break
    for i in range(0, len(pr), 150):
        db("DELETE", f"watch_seen?watch_id=in.({','.join(pr[i:i + 150])})&seen=lt.{now(-2)[:10]}", prefer="return=minimal")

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
    b = request.get_json(silent=True) or {}
    if b.get("msg") and abs(time.time() - float(b.get("ts") or 0)) < 300 and hmac.compare_digest(str(b.get("sig") or ""), kick_sig(b["ts"], b["msg"])):
        tell_admins(str(b["msg"])[:800])
    import notify
    notify.daily()                                            # запасний шлях: якщо о 00:00 підсумок не пішов, піде вранці
    import compare
    compare.refresh()                                         # база змінилась — перерахувати однакові товари в різних магазинах
    try:
        set_cmds()                                            # меню команд бота завжди таке, як у коді
    except TgErr:
        pass
    if not has_db():
        return jsonify({"ok": True, "skipped": False, "note": "немає таблиць сповіщень"})
    try:
        return jsonify({"ok": True, "skipped": bool(alerts_run().get("skipped"))})
    except Exception:
        S["log_exc"]("Перевірка сповіщень")
        return jsonify({"error": "не вдалося"}), 500


def kick_sig(ts, msg):
    return hmac.new(S["supa_cfg"]()["key"].encode(), f"kick|{ts}|{msg}".encode(), "sha256").hexdigest()


def tell_admins(msg):
    if not token():
        return
    for u in db("GET", "watchers?is_admin=is.true&chat_id=not.is.null&blocked=is.false&select=id,chat_id") if has_db() else []:
        try:
            send(u["chat_id"], H(msg), ik([("🗄 База", "a:db"), ("🛠 Адмінка", "a:st")]))
        except TgErr as e:
            gone(u["id"], e)


def kick(log=lambda m: None, msg=""):
    """Після оновлення бази: просимо сайт на Vercel перевірити сповіщення (токен бота є лише там) і написати адміну підсумок."""
    try:
        for i in range(2):
            ts = int(time.time())
            d = requests.post(site_url() + "/api/cron/alerts", json={"ts": ts, "msg": msg, "sig": kick_sig(ts, msg)} if msg and not i else {}, timeout=120).json()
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
        if b.get("all"):
            return ANY
        if isinstance(b.get("prod"), dict):
            sp = spec_product(str(b["prod"].get("name") or "")[:200], str(b["prod"].get("store") or ""))
            if not sp:
                raise Err("Не вдалося додати цей товар")
            return sp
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
        return jsonify(find(spec(), 4, max(1, min(90, int(b.get("min") or 10))), (w or {}).get("stores")))
    if act in ("add", "link", "stores") and not w:
        w = db("POST", "watchers", [{}])[0]
        db("POST", "watcher_tokens", [{"token_hash": th, "watcher_id": w["id"]}], "return=minimal")
    if act == "link":
        code = secrets.token_urlsafe(18)
        db("PATCH", f"watchers?id=eq.{w['id']}", {"link_code": code, "link_exp": now(1 / 24)}, "return=minimal")
        return jsonify({"url": f"https://t.me/{BOT}?start=w_{code}"})
    if act == "stores":
        L = b.get("stores")
        w["stores"] = set_stores(w["id"], [str(x)[:60] for x in L][:60] if isinstance(L, list) else [])
    elif w and act == "test":
        send_test(w)
    elif w and act == "unlink":
        db("DELETE", f"watcher_tokens?token_hash=eq.{th}", prefer="return=minimal")
        w = None
    elif act == "add":
        add_watch(w["id"], spec(), b.get("min"), [str(b["prod"].get("store"))] if isinstance(b.get("prod"), dict) else None)
    elif w and act == "del":
        db("DELETE", f"watches?id=eq.{int(b['id'])}&watcher_id=eq.{w['id']}", prefer="return=minimal")
    elif w and act == "min":
        i = int(b["id"])
        if db("PATCH", f"watches?id=eq.{i}&watcher_id=eq.{w['id']}", {"min_discount": max(1, min(90, int(b["min"])))}):
            rpc("watch_check", p_watch=i, p_seed=True)
    elif w and act == "read":
        db("PATCH", f"watch_hits?watcher_id=eq.{w['id']}&read_at=is.null", {"read_at": now()}, "return=minimal")
        return jsonify({"ok": True})
    elif act not in ("list", "del", "min", "read", "test", "unlink"):
        raise Err("Невідома дія")
    if not w:
        return jsonify({"watches": [], "hits": [], "stores": [], "unread": 0, "tg": None, "bot": bool(token())})
    if act == "list" and b.get("brief"):
        return jsonify({"unread": count(f"watch_hits?select=id&watcher_id=eq.{w['id']}&read_at=is.null")})
    ws = db("GET", f"watches?watcher_id=eq.{w['id']}&select=id,title,emoji,min_discount&order=id.desc")
    hs = db("GET", f"watch_hits?watcher_id=eq.{w['id']}&select=id,n,items,created,read_at,watches(title,emoji)&order=id.desc&limit=15")
    return jsonify({"watches": ws, "hits": hs, "stores": w.get("stores") or [], "unread": sum(1 for h in hs if not h["read_at"]),
                    "tg": (w.get("name") or "підключено") if w.get("chat_id") and not w.get("blocked") else None, "bot": bool(token())})


_pic = {}


def api_sample():
    """Приклад картинки з бота: по одному товару з 16 магазинів. Щоб перевірити фото, шрифт і емблеми на сервері."""
    if not _pic or time.time() - _pic["t"] > 3600:
        import collage
        L = [find(ANY, 1, 1, [x["name"]])["items"] for x in S["STORES"] if x["ready"]]
        _pic.update(t=time.time(), b=collage.make([x[0] for x in L if x][-16:], S["STORES"]))
    return Response(_pic["b"], mimetype="image/jpeg", headers={"Cache-Control": "public, max-age=3600, s-maxage=86400"})


_wg = {}


def api_widget():
    """Товари для віджета на екрані телефона. З ключем відвідувача — за його сповіщеннями й магазинами."""
    tok = request.headers.get("X-Wtok") or ""
    k = hashlib.sha256(tok.encode()).hexdigest() if re.fullmatch(r"[a-z0-9]{32}", tok) else "-"
    if k in _wg and time.time() - _wg[k][0] < 600:
        return jsonify(_wg[k][1])
    L, st = [], None
    try:
        r = db("GET", f"watcher_tokens?token_hash=eq.{k}&select=watchers(id,stores)") if k != "-" else []
        if r:
            st = r[0]["watchers"]["stores"]
            for x in db("GET", f"watches?watcher_id=eq.{r[0]['watchers']['id']}&select=*&order=id.desc&limit=6"):
                L += find(x, 3, x["min_discount"], x["stores"] or st)["items"]
        if len(L) < 6:
            by = {}
            for p in find(ANY, 200, 25, st)["items"]:
                by.setdefault(p["store"], []).append(p)
            for i in range(4):
                L += [v[i] for v in by.values() if len(v) > i]
    except Exception:
        S["log_exc"]("Віджет")
        return jsonify({"error": "база не відповіла"}), 502
    seen, out = set(), []
    for p in L:
        if p["key"] not in seen and p.get("image"):
            seen.add(p["key"])
            out.append({"s": p["store"], "n": p["name"], "p": money(p["new_price"]), "o": money(p["old_price"]) if p.get("old_price") else "", "d": p["discount"], "u": p.get("url") or "", "i": p["image"]})
    if len(_wg) > 500:
        _wg.clear()
    _wg[k] = (time.time(), {"items": out[:12], "site": NEW_SITE})
    return jsonify(_wg[k][1])


# ═════════════════════════ АДМІНКА САЙТУ: БЛОК БОТА ═════════════════════════
def api_admin_tg():
    out = {"bot": BOT, "token": bool(token()), "new_site": NEW_SITE, "new_ok": new_ok(), "db": False}
    try:
        out["db"] = S["supa_on"]() and isinstance(db("GET", "watchers?select=id&limit=1"), list)
    except Exception:
        pass
    if request.method == "POST":
        j = request.get_json(silent=True) or {}
        a = j.get("action")
        uid = re.sub(r"[^0-9a-f-]", "", str(j.get("id") or ""))
        try:
            if a in ("addadmin", "test", "deluser", "broadcast", "admin") and not out["db"]:
                raise Err("Спершу створи таблиці сповіщень")
            if a == "addadmin":
                c = str(j.get("chat") or "").strip()
                if not re.fullmatch(r"\d{5,15}", c):
                    raise Err("Telegram ID це число, наприклад 123456789")
                db("POST", "watchers?on_conflict=chat_id", [{"chat_id": int(c), "is_admin": True}], "resolution=merge-duplicates,return=minimal")
            if a == "admin":
                db("PATCH", f"watchers?id=eq.{uid}", {"is_admin": True}, "return=minimal")
            if a == "test":
                send_test(db("GET", f"watchers?id=eq.{uid}&select=*")[0])
                out["msg"] = "Тестове сповіщення надіслано"
            if a == "deluser":
                db("DELETE", f"watchers?id=eq.{uid}", prefer="return=minimal")
            if a == "broadcast":
                t = str(j.get("text") or "").strip()[:3500]
                if not t:
                    raise Err("Напиши текст розсилки")
                ok, bad = broadcast(t)
                out["msg"] = f"Надіслано {ok}" + (f", не дійшло {bad}" if bad else "")
        except Err as e:
            return jsonify({"error": str(e)}), 400
        if a == "unadmin" and out["db"]:
            db("PATCH", f"watchers?id=eq.{uid}", {"is_admin": False}, "return=minimal")
        if a == "setup":
            try:
                me = tg("getMe")
                if me.get("username", "").lower() != BOT.lower():
                    return jsonify({"error": f"Токен від іншого бота: @{me.get('username')}, а потрібен @{BOT}"}), 400
                u = site_url()
                tg("setWebhook", url=u + "/api/tg", secret_token=hook_secret(), allowed_updates=["message", "callback_query"], drop_pending_updates=True)
                set_cmds()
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
        out["people"] = db("GET", "watchers?chat_id=not.is.null&select=id,name,chat_id,is_admin,paused,blocked,stores,created,last_seen,watches(title,emoji,min_discount),watch_hits(count)&order=last_seen.desc&limit=200")
        for u in out["people"]:
            u["owner"] = is_owner(u["chat_id"])
        out["users"], out["watches"] = count("watchers?select=id&chat_id=not.is.null&blocked=is.false"), count("watches?select=id")
    else:
        q = (ROOT / "database" / "supabase.sql").read_text(encoding="utf-8")
        out["sql"] = q[q.index("-- ═════════ Сповіщення про знижки"):]
        ref = re.match(r"https://([a-z0-9]+)\.supabase\.co", S["supa_cfg"]()["url"] or "")
        out["sql_url"] = f"https://supabase.com/dashboard/project/{ref[1]}/sql/new" if ref else "https://supabase.com/dashboard"
    return jsonify(out)


def init(g):
    S.update(g)
    app = g["app"]
    app.before_request_funcs.setdefault(None, []).insert(0, before)
    app.add_url_rule("/api/tg", view_func=api_tg, methods=["POST"])
    app.add_url_rule("/api/watch", view_func=api_watch, methods=["POST"])
    app.add_url_rule("/icons/sample.jpg", view_func=api_sample, methods=["GET"])
    app.add_url_rule("/api/widget", view_func=api_widget, methods=["GET"])
    app.add_url_rule("/api/cron/alerts", view_func=api_cron, methods=["GET", "POST"])
    app.add_url_rule("/api/admin/tg", view_func=api_admin_tg, methods=["GET", "POST"])
