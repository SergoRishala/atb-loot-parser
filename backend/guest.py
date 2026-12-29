"""Повідомлення гостям від адміна, блокування і спільний кошик двох пристроїв однієї людини.

Сайт (guest.js) питає POST /api/guest, картка гостя в аналітиці (guest-admin.js) — /api/admin/guest.
Уся логіка в базі: supabase_guest.sql. Про другий акаунт гість не дізнається нічого, поки «це я» не натиснуть на обох пристроях.
"""
import json
import re
import time

from flask import jsonify, request

import notify
import radar as R

H = R.H
_rate = {}
_TXT = ("name", "store", "image", "volume", "url")
_NUM = ("new_price", "old_price")


def _vid(v):
    return re.sub(r"[^a-z0-9]", "", str(v or ""))[:24]


def _int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return 0


def _key(k):
    # ключ товару потрапляє в розмітку на іншому пристрої, тож лапок і дужок у ньому бути не може
    return isinstance(k, str) and 0 < len(k) <= 600 and not re.search(r"""['"<>\\\x00-\x1f]""", k)


def _n(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 1e7 else None


def _item(c):
    """Товар кошика з браузера → лише відомі поля правильного типу."""
    r = c.get("r") if isinstance(c, dict) else None
    q = _n(c.get("q")) if isinstance(c, dict) else None
    if not isinstance(r, dict) or not q or not _key(r.get("key")):
        return None
    o = {"key": r["key"], **{f: str(r.get(f) or "")[:600] for f in _TXT}, **{f: _n(r.get(f)) for f in _NUM}}
    if o["new_price"] is None:
        return None
    for f in ("url", "image"):
        if o[f] and not re.match(r"https?://", o[f]):
            o[f] = ""
    return {"q": min(99, int(q) or 1), "r": o, "p0": _n(c.get("p0")), "t": int(c["t"]) if isinstance(c.get("t"), (int, float)) and 0 < c["t"] < 1e14 else 0,
            **{f: 1 for f in ("db", "g") if c.get(f)}}


def _dict(d, k):
    return d[k] if isinstance(d.get(k), dict) else {}


def _list(d, k):
    return [x for x in d[k] if _key(x)][:1000] if isinstance(d.get(k), list) else []


def api_guest():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    hits = [t for t in _rate.get(ip, []) if now - t < 60]
    if len(hits) >= 90:
        return jsonify({"error": "Забагато запитів"}), 429
    if len(_rate) > 5000:
        _rate.clear()
    _rate[ip] = hits + [now]
    if (request.content_length or 0) > 400_000:
        return jsonify({"error": "Завеликий запит"}), 413
    d = request.get_json(silent=True)
    d = d if isinstance(d, dict) else {}
    vid, act = _vid(d.get("vid")), d.get("act")
    if len(vid) < 6 or not R.S["supa_on"]():
        return jsonify({})
    try:
        if act == "seen":
            R.rpc("guest_seen", p_vid=vid, p_id=_int(d.get("id")))
        elif act == "answer":
            i, a = _int(d.get("id")), str(d.get("answer") or "").strip()[:1000]
            res = R.rpc("guest_answer", p_vid=vid, p_id=i, p_answer=a)
            if res:
                _tell(vid, i, a, res)
            return jsonify({"res": res})
        elif act == "sync":
            cart = {k: v for k, v in ((k, _item(c)) for k, c in list(_dict(d, "set").items())[:300] if _key(k)) if v}
            r = R.rpc("guest_sync", p_vid=vid, p_set=cart, p_del=_list(d, "del"), p_fset={k: 1 for k in list(_dict(d, "fset"))[:1000] if _key(k)}, p_fdel=_list(d, "fdel"))
            return jsonify(r or {"off": True})
        elif act == "leave":
            R.rpc("guest_leave", p_vid=vid)
        else:
            r = R.rpc("guest_state", p_vid=vid) or {}
            if r.get("open") and not r.get("block") and R.rpc("cast_pull", p_vid=vid):   # розсилка «і тим, хто підійде пізніше»
                r = R.rpc("guest_state", p_vid=vid) or {}
            if r.get("block") and R.S["is_admin"]():      # адмін заблокував власний браузер — показуємо, де це зняти
                r["block"]["admin"] = 1
            return jsonify(r)
        return jsonify({"ok": True})
    except Exception as e:
        R.S["log_event"]("warn", f"Повідомлення гостям: {type(e).__name__}: {str(e)[:200]}")
        return jsonify({"error": "Не вийшло, спробуй ще раз"}), 502


@notify.safe
def _tell(vid, mid, answer, res):
    m = (R.db("GET", f"guest_msgs?id=eq.{mid}&select=kind,text,bc") or [{}])[0]
    if m.get("bc"):                                          # розсилка: не окреме повідомлення на кожного, а 1-ша, 10-та, 50-та… відповідь
        n = R.count(f"guest_msgs?select=id&bc=eq.{m['bc']}&answered=not.is.null")
        step = max((s for s in (1, 10, 50, 100, 250, 500, 1000, 5000) if n >= s), default=0)
        if step:
            notify.tell("guest", f"📣 <b>На розсилку відповідають</b>\n\n<i>{H((m.get('text') or '')[:300])}</i>\n\nВідповідей: <b>{R.num(n)}</b>", f"cast:{m['bc']}:{step}",
                        R.ik([("📥 Прочитати", R.site_url() + "/admin#cast")]), R.quiet())
        return
    nm = (R.db("GET", f"visitor_labels?vid=eq.{vid}&select=name") or [{}])[0].get("name") or "Гість " + vid[:6]
    if m.get("kind") == "link":
        t = {"joined": "Обидва пристрої підтвердили, кошики обʼєднано ✅", "wait": "Каже, що другий акаунт теж його. Чекаємо на підтвердження з другого пристрою."}.get(
            res, "Каже, що другий акаунт не його. Нічого не обʼєднано.")
        text = f"🔗 <b>{H(nm)}</b>\n\n{t}"
    else:
        a = {"yes": "Так", "no": "Ні"}.get(answer, answer)
        text = f"↩️ <b>{H(nm)} відповідає</b>\n\n<i>{H((m.get('text') or '')[:600])}</i>\n\n{H(a)}"
    notify.tell("guest", text, f"guest:{mid}", R.ik([("👤 Відкрити гостя", R.site_url() + "/admin/analytics#v=" + vid)]), R.quiet())


def api_admin_guest():
    """Лише для адміна (server.py, _guard)."""
    try:
        if request.method == "GET":
            v = _vid(request.args.get("vid"))
            r = R.rpc("guest_admin", p_vid=v) or {}
            r["access"] = {**(R.rpc("admin_access", p_vid=v) or {}), "me": v == R.S["_req_vid"]()}
            return jsonify(r)
        d = request.get_json(silent=True) or {}
        vid, act, err = _vid(d.get("vid")), d.get("act"), None
        if not vid:
            return jsonify({"error": "Немає гостя"}), 400
        if act == "send":
            if not R.rpc("guest_send", p_vid=vid, p_kind="ask" if d.get("ask") else "msg", p_text=str(d.get("text") or ""), p_yn=bool(d.get("ask") and d.get("yn"))):
                err = "Напиши текст"
        elif act == "link":
            err = {"same": "Це той самий гість", "joined": "Уже обʼєднані", "wait": "Уже запитали, чекаємо на відповідь"}.get(R.rpc("guest_link", p_a=vid, p_b=_vid(d.get("other"))))
        elif act == "cancel":
            R.rpc("guest_cancel", p_msg=_int(d.get("id")), p_link=_int(d.get("link")))
        elif act == "block":
            R.rpc("guest_block", p_vid=vid, p_on=bool(d.get("on")), p_text=str(d.get("text") or ""))
        elif act == "signout":
            R.S["revoke_admin"](vid)
        elif act == "split":
            R.rpc("guest_leave", p_vid=vid)
        else:
            err = "Невідома дія"
        return jsonify({"error": err}) if err else jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


def init(app):
    app.add_url_rule("/api/guest", view_func=api_guest, methods=["POST"])
    app.add_url_rule("/api/admin/guest", view_func=api_admin_guest, methods=["GET", "POST"])
