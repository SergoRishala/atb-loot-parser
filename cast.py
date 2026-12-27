"""Розсилка гостям сайту: кому, що написати, хто прочитав і що відповіли; спільні «Вхідні»; сповіщення застосунку (Web Push).

Адмінка (cast.js) — /api/admin/cast, сайт (guest.js, sw.js) — /api/push. Уся логіка вибору людей у базі: supabase_cast.sql.
Отримувач розсилки — звичайний рядок guest_msgs, тож показ, прочитання й відповіді веде guest.py.
"""
import base64
import json
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import requests
from flask import jsonify, request

import guest
import radar as R

LISTS = ("city", "device", "os", "browser", "lang", "src", "theme", "net", "did", "store", "tag", "skip")
FLAGS = ("pwa", "push")                                    # так або ні
ONLY = ("pin", "named", "adm")                             # лише «так»
NUMS = ("vmin", "vmax", "seen", "away", "fresh", "batt")
PUSH_HOSTS = re.compile(r"(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|[\w-]+\.notify\.windows\.com)", re.A)
BATCH = 100
_key = {}
_rate = {}


def clean_f(v):
    """Фільтри з адмінки → лише відомі поля правильного типу; порожній список означає «без фільтра»."""
    v = v if isinstance(v, dict) else {}
    f = {}
    for k in LISTS:
        L = [str(x)[:120] for x in v[k] if isinstance(x, (str, int))][:3000 if k == "skip" else 200] if isinstance(v.get(k), list) else []
        if L:
            f[k] = L
    f.update({k: v[k] for k in FLAGS if isinstance(v.get(k), bool)})
    f.update({k: True for k in ONLY if v.get(k) is True})
    f.update({k: min(v[k], 100000) for k in NUMS if isinstance(v.get(k), int) and not isinstance(v[k], bool) and v[k] >= 0})
    q = " ".join(str(v.get("q") or "").split())[:80]
    return {**f, "q": q} if q else f


# ─────────── сповіщення застосунку: Web Push (RFC 8291, 8292) ───────────
def _b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _unb64(s):
    return base64.urlsafe_b64decode(str(s) + "=" * (-len(str(s)) % 4))


def _pub(k):
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    return k.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


def vapid():
    """Ключ сайту для сповіщень. Створюється один раз і живе в базі (meta k=push_vapid): змінити його — втратити всі підписки."""
    if not _key:
        from cryptography.hazmat.primitives import serialization as ser
        from cryptography.hazmat.primitives.asymmetric import ec

        def read():
            return ((R.db("GET", "meta?k=eq.push_vapid&select=v") or [{}])[0].get("v") or {}).get("pem")
        pem = read()
        if not pem:
            new = ec.generate_private_key(ec.SECP256R1()).private_bytes(ser.Encoding.PEM, ser.PrivateFormat.PKCS8, ser.NoEncryption()).decode()
            R.db("POST", "meta?on_conflict=k", [{"k": "push_vapid", "v": {"pem": new}}], "resolution=ignore-duplicates,return=minimal")
            pem = read()                                   # серверів кілька: беремо той ключ, що справді зберігся
        k = ser.load_pem_private_key(pem.encode(), None)
        _key.update(k=k, pub=_b64(_pub(k)))
    return _key


def encrypt(data, p256dh, auth):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF

    def hkdf(salt, ikm, info, n):
        return HKDF(hashes.SHA256(), n, salt, info).derive(ikm)
    ua = _unb64(p256dh)
    me = ec.generate_private_key(ec.SECP256R1())
    pub, salt = _pub(me), os.urandom(16)
    ikm = hkdf(_unb64(auth), me.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua)), b"WebPush: info\0" + ua + pub, 32)
    body = AESGCM(hkdf(salt, ikm, b"Content-Encoding: aes128gcm\0", 16)).encrypt(hkdf(salt, ikm, b"Content-Encoding: nonce\0", 12), data + b"\x02", None)
    return salt + (4096).to_bytes(4, "big") + bytes([len(pub)]) + pub + body


def _auth(endpoint):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec, utils
    v, u = vapid(), urlparse(endpoint)
    t = ".".join(_b64(json.dumps(x, separators=(",", ":")).encode()) for x in (
        {"typ": "JWT", "alg": "ES256"}, {"aud": f"{u.scheme}://{u.netloc}", "exp": int(time.time()) + 12 * 3600, "sub": R.site_url()}))
    r, s = utils.decode_dss_signature(v["k"].sign(t.encode(), ec.ECDSA(hashes.SHA256())))
    return f"vapid t={t}.{_b64(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}, k={v['pub']}"


def good_endpoint(e):
    u = urlparse(e) if isinstance(e, str) and len(e) <= 1000 else None
    return bool(u and u.scheme == "https" and not u.username and u.port in (None, 443) and PUSH_HOSTS.fullmatch(u.hostname or ""))


def push_one(x):
    """→ ok | gone (підписки вже нема) | err"""
    text = x["text"] if len(x["text"]) <= 300 else x["text"][:299].rstrip() + "…"
    data = json.dumps({"id": x["id"], "title": "Запитання від «На радарі»" if x["kind"] == "ask" else "На радарі", "body": text}, ensure_ascii=False).encode()
    try:
        if not good_endpoint(x["endpoint"]):
            return "gone"
        r = requests.post(x["endpoint"], data=encrypt(data, x["p256dh"], x["auth"]), timeout=10, allow_redirects=False,
                          headers={"TTL": "259200", "Urgency": "normal", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "Authorization": _auth(x["endpoint"])})
        if r.status_code in (404, 410):
            return "gone"
        if r.status_code < 300:
            return "ok"
        R.S["log_event"]("warn", f"Сповіщення застосунку: {urlparse(x['endpoint']).hostname} відповів {r.status_code}: {r.text[:200]}")
    except Exception as e:
        R.S["log_event"]("warn", f"Сповіщення застосунку: {type(e).__name__}: {str(e)[:200]}")
    return "err"


def push_batch(cast_id=None, msg_id=None):
    """Наступна порція. Повертає, скільком пробували надіслати й скільком вдалося."""
    L = R.rpc("cast_push_take", p_id=cast_id or 0, p_lim=BATCH, p_msg=msg_id) or []
    if not L:
        return 0, 0
    vapid()                                                # один раз до потоків, щоб вони не створювали ключ одночасно
    with ThreadPoolExecutor(20) as ex:
        res = list(ex.map(push_one, L))
    ok = [x["id"] for x, r in zip(L, res) if r == "ok"]
    R.rpc("cast_push_done", p_ok=ok, p_gone=[x["endpoint"] for x, r in zip(L, res) if r == "gone"])
    return len(L), len(ok)


def api_push():
    """Сайт: ключ для підписки, зберегти підписку, вимкнути."""
    if not R.S["supa_on"]():
        return jsonify({"error": "Зараз не можу, спробуй пізніше"}), 503
    try:
        if request.method == "GET":
            return jsonify({"key": vapid()["pub"]})
        ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
        now = time.time()
        hits = [t for t in _rate.get(ip, []) if now - t < 60]
        if len(hits) >= 20:
            return jsonify({"error": "Забагато запитів"}), 429
        if len(_rate) > 5000:
            _rate.clear()
        _rate[ip] = hits + [now]
        d = request.get_json(silent=True)
        d = d if isinstance(d, dict) else {}
        vid = guest._vid(d.get("vid"))
        if len(vid) < 6:
            return jsonify({"error": "Немає гостя"}), 400
        if d.get("off"):
            R.db("DELETE", f"push_subs?vid=eq.{vid}", prefer="return=minimal")
            return jsonify({"ok": True})
        s = d.get("sub") if isinstance(d.get("sub"), dict) else {}
        k = s.get("keys") if isinstance(s.get("keys"), dict) else {}
        try:
            fine = good_endpoint(s.get("endpoint")) and len(_unb64(k.get("p256dh"))) == 65 and len(_unb64(k.get("auth"))) == 16
        except ValueError:
            fine = False
        if not fine:
            return jsonify({"error": "Цей браузер не підтримує сповіщення"}), 400
        R.rpc("push_save", p_vid=vid, p_endpoint=s["endpoint"], p_p256dh=k["p256dh"], p_auth=k["auth"])
        return jsonify({"ok": True})
    except Exception as e:
        R.S["log_event"]("warn", f"Підписка на сповіщення: {type(e).__name__}: {str(e)[:200]}")
        return jsonify({"error": "Не вийшло, спробуй ще раз"}), 502


# ─────────── адмінка ───────────
def _send(d):
    text = str(d.get("text") or "").strip()
    nonce = re.sub(r"[^a-z0-9]", "", str(d.get("nonce") or ""))[:40]
    if not text:
        return {"error": "Напиши текст"}, 400
    if not nonce:
        return {"error": "Онови сторінку й спробуй ще раз"}, 400
    r = R.rpc("cast_send", p_kind="ask" if d.get("ask") else "msg", p_yn=bool(d.get("ask") and d.get("yn")), p_text=text, p_f=clean_f(d.get("f")), p_who=str(d.get("who") or ""),
              p_days=max(0, min(365, guest._int(d.get("days")))), p_open=bool(d.get("open")), p_push=bool(d.get("push")), p_nonce=nonce)
    if r.get("err"):
        return {"error": {"nobody": "Під ці фільтри зараз ніхто не підходить"}.get(r["err"], "Напиши текст")}, 400
    return r, 200


def api_admin_cast():
    """Лише для адміна (server.py, _guard)."""
    try:
        if request.method == "GET":
            v = request.args.get("v")
            if v == "count":
                return jsonify({"new": R.rpc("cast_inbox", p_count=True)["new"]})
            if v == "inbox":
                return jsonify(R.rpc("cast_inbox"))
            if v == "one":
                return jsonify({"people": R.rpc("cast_one", p_id=guest._int(request.args.get("id")))})
            return jsonify({"items": R.rpc("cast_list")})
        d = request.get_json(silent=True)
        d = d if isinstance(d, dict) else {}
        act, i = d.get("act"), guest._int(d.get("id"))
        if act == "who":
            return jsonify(R.rpc("cast_audience", p_f=clean_f(d.get("f")), p_facets=bool(d.get("facets"))))
        if act == "send":
            r, code = _send(d)
            return jsonify(r), code
        if act == "push":
            n, ok = push_batch(i)
            return jsonify({"n": n, "ok": ok})
        if act == "cancel":
            R.rpc("cast_cancel", p_id=i)
        elif act == "read":
            at = str(d.get("at") or "")
            if not re.fullmatch(r"\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:?\d\d)", at):
                return jsonify({"error": "Невірний час"}), 400
            R.rpc("cast_read", p_at=at)
        elif act == "reply":
            vid, text, re_ = guest._vid(d.get("vid")), str(d.get("text") or "").strip(), str(d.get("re") or "")
            if not vid or not text or not re.fullmatch(r"(fb|idea|ans):\d{1,15}", re_):
                return jsonify({"error": "Напиши текст"}), 400
            m = R.rpc("cast_reply", p_vid=vid, p_re=re_, p_text=text, p_ask=bool(d.get("ask")))
            return jsonify({"ok": True, "pushed": push_batch(msg_id=m)[1] if d.get("push") and m else 0})
        elif act == "del" and d.get("src") in ("fb", "idea") and i:
            R.db("DELETE", f"{'feedback' if d['src'] == 'fb' else 'store_ideas'}?id=eq.{i}", prefer="return=minimal")
        else:
            return jsonify({"error": "Невідома дія"}), 400
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": "Не вийшло: " + str(e)[:200]}), 502


def init(app):
    app.add_url_rule("/api/push", view_func=api_push, methods=["GET", "POST"])
    app.add_url_rule("/api/admin/cast", view_func=api_admin_cast, methods=["GET", "POST"])
