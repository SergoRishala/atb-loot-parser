"""Telegram адміна: миттєві сповіщення про важливе й підсумок дня о 00:00 за Києвом.

Що вважаємо важливим — KINDS (кожен вид вимикається в боті: «Адмінка» → «📬 Що мені надсилати»).
Щоб не засипати повідомленнями, кожне має ключ у таблиці meta («adm1:…»): хто перший його створив, той і надсилає.
О 00:00 сервер будить pg_cron у Supabase (supabase_stats.sql, кінець файлу); запасний варіант — ранковий cron Vercel.
"""
import hashlib
import re
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from flask import jsonify, request

import radar as R

KINDS = {"login": "🔐 Входи в адмінку й невірні паролі", "danger": "⚠️ Небезпечні дії в адмінці", "idea": "💡 Пропозиції магазинів", "fb": "💬 Відгуки й побажання", "guest": "↩️ Відповіді гостей",
         "err": "🔴 Збої сайту", "live": "🚀 Наплив людей", "day": "🌙 Підсумок дня о 00:00"}
H = R.H
_errs = deque(maxlen=50)


def kyiv():
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Kyiv"))
    except Exception:
        return datetime.now(timezone(timedelta(hours=2)))


# ─────────── налаштування й захист від повторів ───────────
def cfg():
    v = (R.db("GET", "meta?k=eq.adm_ntf&select=v") or [{}])[0].get("v") or {}
    return {k: v.get(k, True) is not False for k in KINDS}


def claim(key):
    """True лише тому, хто перший узяв цей ключ (серверів кілька, а повідомлення має бути одне)."""
    return bool(R.db("POST", "meta?on_conflict=k", [{"k": "adm1:" + key, "v": {"t": time.time()}}],
                     "resolution=ignore-duplicates,return=representation"))


def release(key):
    R.db("DELETE", "meta?k=eq." + quote("adm1:" + key, safe=""), prefer="return=minimal")


def tell(kind, text, key=None, kb=None, silent=False):
    """Надіслати всім адмінам бота. Повертає, скільком дійшло. Якщо не дійшло нікому — ключ звільняється для повтору."""
    if not R.token() or not S()["supa_on"]() or not cfg()[kind] or (key and not claim(key)):
        return 0
    n = 0
    try:
        for u in R.db("GET", "watchers?is_admin=is.true&chat_id=not.is.null&blocked=is.false&select=id,chat_id"):
            try:
                R.send(u["chat_id"], text, kb, disable_notification=silent)
                n += 1
            except R.TgErr as e:
                R.gone(u["id"], e)
                S()["log_event"]("warn", f"Сповіщення адміну: {e}")
    finally:
        if key and not n:
            release(key)
    return n


def S():
    return R.S


def safe(fn):
    """Сповіщення ніколи не має ламати сам запит. Рівень warn, а не error, щоб збій сповіщень не породжував нових сповіщень."""
    def run(*a, **k):
        try:
            return fn(*a, **k)
        except Exception as e:
            S()["log_event"]("warn", f"Сповіщення адміну ({fn.__name__}): {type(e).__name__}: {str(e)[:200]}")
            return 0
    return run


# ─────────── миттєві ───────────
def whois(ip_hash):
    """Чи бачили ми цю мережу серед відвідувачів сайту: ім'я з аналітики або «адмін»."""
    if not ip_hash:
        return ""
    ev = R.db("GET", f"events?ip_hash=eq.{ip_hash}&select=vid,is_admin&order=t.desc&limit=300")
    if not ev:
        return "\n👤 На сайті цю мережу раніше не бачили"
    vids = list(dict.fromkeys(e["vid"] for e in ev))[:20]
    names = [x["name"] for x in R.db("GET", f"visitor_labels?vid=in.({','.join(vids)})&select=name") if x.get("name")]
    t = "\n👤 З цієї ж мережі заходив на сайт: <b>" + (H(", ".join(names[:4])) if names else f"гість без імені ({len(vids)})") + "</b>"
    return t + ("\nРаніше звідси входив і адмін, тож це можеш бути ти." if any(e["is_admin"] for e in ev) else "")


def where(r):
    return f"📍 {H(_CITY.get(r.get('city'), r.get('city')) or 'місто невідоме')} · {H(r.get('device') or '?')}, {H(r.get('os') or '?')}, {H(r.get('browser') or '?')}"


def an_kb():
    return R.ik([("🖥 Аналітика", R.site_url() + "/admin/analytics"), ("🛠 Адмінка", "a:st")])


@safe
def on_admin(r):
    """Викликається після кожного запису в журнал дій адміністратора (server.py, _log_admin)."""
    if not R.token():
        return
    p, st = r["path"], r["status"]
    hr = int(time.time() // 3600)
    if p == "/api/admin/login" and st in (401, 429):
        L = R.db("GET", f"admin_log?path=eq./api/admin/login&status=in.(401,429)&t=gte.{quote(R.now(-1 / 24))}&select=ip_hash&limit=1000")
        ips = {x["ip_hash"] for x in L}
        many = len(ips) > 5                                   # підбирають із багатьох адрес — одне спільне повідомлення
        n = len(L) if many else sum(x["ip_hash"] == r["ip_hash"] for x in L)
        step = max((s for s in (1, 3, 8, 25, 100, 500) if n >= s), default=1)
        head = "🚨 <b>Хтось підбирає пароль до адмінки</b>" if step >= 3 else "🔐 <b>Хтось ввів невірний пароль до адмінки</b>"
        t = head + f"\n\nСпроб за останню годину: <b>{n}</b>" + (f" з {len(ips)} різних адрес" if many else "") + f"\n{where(r)}" + ("" if many else whois(r["ip_hash"]))
        if n >= 8:
            t += "\n\n⛔️ Після 8 спроб сайт закриває вхід на 10 хвилин."
        tell("login", t, f"login:{'all' if many else r['ip_hash']}:{hr}:{step}", an_kb())
    elif p == "/api/admin/login" and st == 200:
        tell("login", f"🔓 <b>Вхід в адмінку</b>\n\n{where(r)}{whois(r['ip_hash'])}\n\nЯкщо це не ти, зміни ADMIN_PASSWORD у Vercel: усі входи одразу скинуться.",
             f"in:{r['ip_hash']}:{int(time.time() // 60)}", an_kb())
    elif st < 400 and r["method"] == "POST":
        d = r.get("detail") or {}
        what = None
        if p == "/api/admin/db/clear":
            sc = d.get("scope") or "all"
            what = {"all": "Очищено ВСЮ базу товарів", "junk": "З бази прибрано товари без ціни"}.get(sc) or f"З бази видалено магазин «{d.get('store')}»"
        elif p == "/api/admin/supabase":
            what = "Змінено ключі бази Supabase"
        elif p == "/api/admin/gh_token":
            what = "Змінено ключ GitHub"
        elif p == "/api/admin/tg" and d.get("action") in ("addadmin", "admin"):
            what = "У бота додано нового адміна"
        elif p == "/api/admin/tg" and d.get("action") == "broadcast":
            what = "Надіслано розсилку всім людям у боті"
        elif p == "/api/admin/cast" and d.get("act") == "send":
            what = "Надіслано розсилку гостям сайту"
        if what:
            tell("danger", f"⚠️ <b>{H(what)}</b>\n\n" + ("🤖 Зроблено через бота або сервер" if r.get("os") == "?" else where(r)),
                 f"act:{int(time.time() // 10)}:{hashlib.md5(what.encode()).hexdigest()[:8]}", an_kb())


@safe
def on_new_admin(name):
    tell("danger", f"⚠️ <b>У бота новий адмін</b>\n\n👤 {H(name or 'без імені')}\n\nЯкщо це не ти його додав, забери доступ у повній адмінці, блок «Telegram-бот».", None, an_kb())


@safe
def on_idea(name, text):
    """Пропозиція магазину від відвідувача. True — дійшла (на Vercel файл із пропозиціями тимчасовий)."""
    day = kyiv().date().isoformat()
    if R.count(f"meta?select=k&k=like.adm1:idea:{day}:*") >= 40:      # хтось спамить
        return 0
    h = hashlib.md5(f"{name}|{text}".encode()).hexdigest()[:12]
    return tell("idea", f"💡 <b>Пропозиція магазину</b>\n\n<b>{H(name)}</b>" + (f"\n{H(text[:1500])}" if text else ""), f"idea:{day}:{h}", None, R.quiet())


@safe
def on_feedback(r):
    """Відгук або побажання з кружечка «Контакти». Сам текст уже в базі, тож недоставлене повідомлення нічого не губить."""
    day = kyiv().date().isoformat()
    if R.count(f"meta?select=k&k=like.adm1:fb:{day}:*") >= 60:        # хтось спамить; решта чекає в адмінці
        return 0
    head = {"wish": "✨ Побажання", "bug": "🐞 Щось не працює"}.get(r["kind"], "💬 Відгук")
    h = hashlib.md5(f"{r['ip_hash']}|{r['text']}".encode()).hexdigest()[:12]
    kb = [("📥 Усі відгуки", R.site_url() + "/admin#cast")]
    if r["vid"]:
        kb.append(("👤 Хто це", R.site_url() + "/admin/analytics#v=" + r["vid"]))
    return tell("fb", f"<b>{head}</b>\n\n{H(r['text'])}" + (f"\n\n↩️ Відповісти: {H(r['contact'])}" if r["contact"] else "") + f"\n\n<i>{H(r['device'])}</i>",
                f"fb:{day}:{h}", R.ik(kb), R.quiet())


def on_error(msg):
    """Лише запам'ятовує; надсилає drain() — після запиту або з фонового потоку журналу."""
    _errs.append(str(msg))


@safe
def drain():
    if not _errs:
        return
    if not R.token():
        _errs.clear()
        return
    while _errs:
        try:
            m = _errs.popleft()
        except IndexError:
            return
        day = kyiv().date().isoformat()
        if R.count(f"meta?select=k&k=like.adm1:err:{day}:*") >= 8:     # не більше 8 різних збоїв на день; решта в підсумку
            continue
        k = hashlib.md5(re.sub(r"[\d\W_]+", " ", m)[:70].encode()).hexdigest()[:10]   # однакові збої — одне повідомлення на добу
        tell("err", f"🔴 <b>Збій на сайті</b>\n\n<code>{H(m[:500])}</code>\n\nПро такий самий збій сьогодні більше не писатиму.", f"err:{day}:{k}",
             R.ik([("🧾 Журнал", "a:log"), ("🛠 Адмінка", "a:st")]), R.quiet())


@safe
def live():
    n = int(R.rpc("adm_live") or 0)
    step = max((s for s in (10, 25, 50, 100, 250, 500, 1000) if n >= s), default=0)
    if step:
        tell("live", f"🚀 <b>Наплив людей!</b>\n\nЗа останні 10 хвилин на сайті було <b>{R.num(n)}</b> людей.", f"live:{kyiv().date()}:{step}", an_kb(), R.quiet())
    return n


# ─────────── підсумок дня ───────────
_DAYS = ("пн", "вт", "ср", "чт", "пт", "сб", "нд")
_MON = ("січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня")
_CITY = {"Kyiv": "Київ", "Lviv": "Львів", "Dnipro": "Дніпро", "Odesa": "Одеса", "Kharkiv": "Харків", "Ivano-Frankivsk": "Івано-Франківськ", "Drohobych": "Дрогобич",
         "Ternopil": "Тернопіль", "Lutsk": "Луцьк", "Rivne": "Рівне", "Vinnytsia": "Вінниця", "Zaporizhzhia": "Запоріжжя", "Poltava": "Полтава", "Chernivtsi": "Чернівці",
         "Uzhhorod": "Ужгород", "Zhytomyr": "Житомир", "Khmelnytskyi": "Хмельницький", "Cherkasy": "Черкаси", "Chernihiv": "Чернігів", "Sumy": "Суми",
         "Mykolaiv": "Миколаїв", "Kropyvnytskyi": "Кропивницький", "Kryvyi Rih": "Кривий Ріг", "Novovolynsk": "Нововолинськ"}


def short(t, n):
    t = " ".join(str(t or "").split())
    return t if len(t) <= n else t[:n - 1].rstrip() + "…"


def ppl(x):
    """«3 людини» або «1 людина, 8 разів», якщо разів більше, ніж людей."""
    def w(n, a, b, c):
        return f"{n} " + (a if n % 10 == 1 and n % 100 != 11 else b if n % 10 in (2, 3, 4) and n % 100 not in (12, 13, 14) else c)
    return w(x["people"], "людина", "людини", "людей") + (", " + w(x["n"], "раз", "рази", "разів") if x["n"] > x["people"] else "")


def day_text(day, today=False):
    d = R.rpc("an_day", p_day=day.isoformat())
    n, prev = R.num, d["prev"]
    t = f"{'📈 <b>Сьогодні на цей час' if today else '🌙 <b>Підсумок дня'}</b> · {_DAYS[day.weekday()]}, {day.day} {_MON[day.month - 1]}\n\n👀 Людей на сайті: <b>{n(d['people'])}</b>"
    if prev:
        df = round((d["people"] - prev) * 100 / prev)
        t += f" (попереднього дня {n(prev)}" + (f", {'+' if df > 0 else '−'}{abs(df)}%" if df and not today else "") + ")"
    t += (f"\n🆕 Уперше: <b>{n(d['new'])}</b> · повернулись: <b>{n(d['people'] - d['new'])}</b>\n🔍 Пошуків: <b>{n(d['searches'])}</b> · 📦 відкрили товарів: <b>{n(d['opens'])}</b>"
          f"\n🛒 Додали в кошик: <b>{n(d['carts'])}</b> · ↗️ пішли в магазин: <b>{n(d['outs'])}</b>")
    t += "\n\n🔍 <b>Топ запитів</b>\n" + ("\n".join(f"{i}. {H(short(x['q'], 40))}: {ppl(x)}" for i, x in enumerate(d["top_q"], 1)) or "Ніхто не шукав")
    if d["zero"]:
        t += "\n\n🤷 <b>Шукали, але не знайшли</b>\n" + ", ".join(H(short(x["q"], 40)) for x in d["zero"])
    t += "\n\n🛒 <b>Топ товарів у кошику</b>\n"
    for i, x in enumerate(d["top_cart"], 1):
        nm, k = H(short(x["name"], 55)), str(x["key"])
        if k.startswith("http") and len(k) < 160:
            nm = f'<a href="{H(k, quote=True)}">{nm}</a>'
        t += f"{i}. {nm}\n     {H(x.get('store') or '')}{', ' + R.money(x['price']) + ' грн' if x.get('price') else ''} · {ppl(x)}\n"
    t = t.rstrip("\n") if d["top_cart"] else t + "Нічого не додавали"
    if d["stores"]:
        t += "\n\n🏪 <b>Магазини</b>: " + ", ".join(f"{H(x['store'])} {x['people']}" for x in d["stores"])
    if d["cities"]:
        t += "\n📍 <b>Міста</b>: " + ", ".join(f"{H(_CITY.get(x['city'], x['city']))} {x['n']}" for x in d["cities"])
    if d["refs"]:
        t += "\n🔗 <b>Звідки</b>: " + ", ".join(f"{H(short(x['src'], 30))} {x['n']}" for x in d["refs"])
    if d["bot_new"]:
        t += f"\n🤖 Нових людей у боті: <b>{d['bot_new']}</b>"
    if d["bad_logins"]:
        t += f"\n🔐 Невдалих входів в адмінку: <b>{d['bad_logins']}</b>"
    if d["errors"]:
        t += f"\n🔴 Помилок у журналі: <b>{d['errors']}</b>"
    if d["db_at"]:
        at = datetime.fromisoformat(d["db_at"])
        old = (datetime.now(timezone.utc) - at).total_seconds() / 3600
        t += f"\n🕒 База оновлена: {R.dt(d['db_at'])}" + (" ⚠️ понад добу тому, ціни могли застаріти" if old > 26 else "")
    return t + f"\n\n<i>Без адмінів і пошукових роботів{' (їх було ' + str(d['bots']) + ')' if d['bots'] else ''}.</i>"


@safe
def daily():
    """Підсумок дня, що минув. Працює лише з 00:00 до полудня й один раз на день, тож зайвий виклик нічого не надішле."""
    k = kyiv()
    if k.hour >= 12 or not cfg()["day"]:
        return 0
    day = k.date() - timedelta(days=1)
    key = f"day:{day}"
    if R.db("GET", "meta?select=k&k=eq." + quote("adm1:" + key, safe="")):
        return 0
    n = tell("day", day_text(day), key, R.ik([("🖥 Аналітика", R.site_url() + "/admin/analytics")], [("📬 Що мені надсилати", "a:nt")]))
    old = [x["k"] for x in R.db("GET", "meta?select=k,v&k=like.adm1:*&limit=2000") if float((x["v"] or {}).get("t") or 0) < time.time() - 3 * 86400]
    for i in range(0, len(old), 50):                          # старі ключі більше не потрібні
        R.db("DELETE", "meta?k=in.(" + quote(",".join(f'"{x}"' for x in old[i:i + 50]), safe=",()") + ")", prefer="return=minimal")
    return n


def api_cron_admin():
    """Будить pg_cron: ?k=day о 00:00, ?k=live під час напливу. Адреса відкрита, але дані лише звідси в Telegram і без повторів."""
    if not S()["supa_on"]():
        return jsonify({"error": "немає бази"}), 503
    live() if request.args.get("k") == "live" else daily()
    return jsonify({"ok": True})


# ─────────── екрани в боті ───────────
def screen(a, p):
    if a == "day":
        return day_text(kyiv().date(), True), R.ik([("⟳", "a:day"), ("📬 Що мені надсилати", "a:nt")], [("← Адмінка", "a:st")])
    c = cfg()
    if p and p[0] in KINDS:
        c[p[0]] = not c[p[0]]
        R.db("POST", "meta?on_conflict=k", [{"k": "adm_ntf", "v": c}], "resolution=merge-duplicates,return=minimal")
    return ("📬 <b>Що мені надсилати</b>\n\nНатисни, щоб увімкнути або вимкнути:",
            R.ik(*[[(("✅ " if c[k] else "⬜️ ") + n, f"a:nt:{k}")] for k, n in KINDS.items()], [("📈 Підсумок за сьогодні", "a:day")], [("← Адмінка", "a:st")]))


def init(app):
    app.add_url_rule("/api/cron/admin", view_func=api_cron_admin, methods=["GET", "POST"])

    @app.after_request
    def _send_errors(resp):
        drain()
        return resp
