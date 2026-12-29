"""Модель телефону й версія системи для аналітики.

Android: код моделі (SM-F946B) каже сам браузер або застосунок, назва береться зі списку Google Play (android_models.json).
iPhone: Safari моделі не каже, тож за розміром екрана відомі лише можливі моделі; Instagram і Threads називають модель точно.
"""
import json
import os
import re

_IPHONE = {
    "10,1": "8", "10,2": "8 Plus", "10,3": "X", "10,4": "8", "10,5": "8 Plus", "10,6": "X", "11,2": "XS", "11,4": "XS Max", "11,6": "XS Max", "11,8": "XR",
    "12,1": "11", "12,3": "11 Pro", "12,5": "11 Pro Max", "12,8": "SE (2020)", "13,1": "12 mini", "13,2": "12", "13,3": "12 Pro", "13,4": "12 Pro Max",
    "14,2": "13 Pro", "14,3": "13 Pro Max", "14,4": "13 mini", "14,5": "13", "14,6": "SE (2022)", "14,7": "14", "14,8": "14 Plus", "15,2": "14 Pro", "15,3": "14 Pro Max",
    "15,4": "15", "15,5": "15 Plus", "16,1": "15 Pro", "16,2": "15 Pro Max", "17,1": "16 Pro", "17,2": "16 Pro Max", "17,3": "16", "17,4": "16 Plus", "17,5": "16e",
    "18,1": "17 Pro", "18,2": "17 Pro Max", "18,3": "17", "18,4": "Air", "18,5": "17e", "19,2": "18 Pro", "19,3": "18 Pro Max", "19,4": "Duo", "19,7": "18 Pro Max"}
# ширина екрана в точках (і висота, де ширина та сама) → можливі моделі
_BY_SCREEN = {
    (375, 667): ["8", "SE (2020)", "SE (2022)"], (414, 736): ["8 Plus"], (375, 812): ["X", "XS", "11 Pro", "12 mini", "13 mini"],
    (414, 896): ["XR", "11", "XS Max", "11 Pro Max"], (390, 844): ["12", "12 Pro", "13", "13 Pro", "14", "16e", "17e"],
    (393, 852): ["14 Pro", "15", "15 Pro", "16"], (428, 926): ["12 Pro Max", "13 Pro Max", "14 Plus"], (430, 932): ["14 Pro Max", "15 Plus", "15 Pro Max", "16 Plus"],
    (402, 874): ["16 Pro", "17", "17 Pro", "18 Pro"], (420, 912): ["Air"], (440, 956): ["16 Pro Max", "17 Pro Max", "18 Pro Max"]}
_WIDE = {382: ["Duo"], 669: ["Duo"], 466: ["Duo"]}      # складаний iPhone: закритий, розкритий, вікно застосунку
_2X = {"XR", "11", "8", "SE (2020)", "SE (2022)"}
_android = None


def _android_name(code):
    global _android
    if _android is None:
        try:
            with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "android_models.json"), encoding="utf-8") as f:
                _android = json.load(f)
        except (OSError, ValueError):
            _android = {}
    return _android.get(code) or code


def _android_code(ua):
    """Код моделі з рядка браузера: Instagram/Threads/Facebook, Telegram або старий Android."""
    m = re.search(r"Android \(\d+/[\d.]+; \d+dpi; \d+x\d+; [^;]+; ([^;]+);", ua) or re.search(r"Telegram-Android/\S+ \(\S+ ([^;]+);", ua) \
        or re.search(r"; Android [\d.]+; ([^;)]+?) Build/", ua)
    return m[1].strip() if m and m[1].strip() != "K" else None


def _iphones(screens, dpr):
    """Можливі моделі iPhone за розміром екрана."""
    for s in screens:
        m = re.fullmatch(r"(\d+)x(\d+)", s or "")
        if not m:
            continue
        w, h = sorted((int(m[1]), int(m[2])))
        if w in _WIDE:
            return _WIDE[w]
        L = _BY_SCREEN.get((w, h)) or next((v for (a, _), v in _BY_SCREEN.items() if a == w and a not in (375, 414)), None)
        if L and w == 414 and dpr:
            L = [x for x in L if (x in _2X) == (dpr < 2.5)]
        if L:
            return L
    return []


def _osv(os_, uas, env):
    """Версія системи; None, якщо браузер її приховує (Chrome пише «Android 10», Safari — «18_7» на всіх новіших)."""
    v = str(env.get("osv") or "")
    if os_ == "Windows":
        n = int(v.split(".")[0]) if v.split(".")[0].isdigit() else 0
        return "11" if n >= 13 else "10" if n > 0 else None
    if v and os_ in ("Android", "macOS"):
        return re.sub(r"(\.0)+$", "", v)
    for ua in uas:
        if os_ == "iOS":
            m = re.search(r"; iOS (\d+(?:_\d+)*);", ua)
            if not m:
                m = re.search(r"OS (\d+(?:_\d+)*) like Mac", ua)
                if m and re.match(r"18_[67]", m[1]):
                    m = re.search(r"Version/(\d+(?:\.\d+)*)", ua)
            if m:
                return m[1].replace("_", ".")
        elif os_ == "Android":
            m = re.search(r"Android \(\d+/([\d.]+);", ua) or re.search(r"Telegram-Android/.*?; Android ([\d.]+);", ua) or re.search(r"; Android ([\d.]+); (?!K[;)])", ua)
            if m:
                return m[1]
    return None


def describe(r):
    """Рядок an_devices → модель, версія системи, бренд. model=None, якщо модель невідома; alts — можливі моделі iPhone."""
    env, uas, os_ = r.get("env") or {}, r.get("uas") or [], r.get("os")
    out = {"os": os_, "osv": _osv(os_, uas, env), "model": None, "code": None, "alts": [], "brand": None}
    if r.get("device") not in ("телефон", "планшет"):
        return out
    if os_ == "iOS":
        out["brand"] = "Apple"
        code = next((m[1] for m in (re.search(r"\(iPhone(\d+,\d+);", u) for u in uas) if m), None)
        if code in _IPHONE:
            out.update(model="iPhone " + _IPHONE[code], code="iPhone" + code)
        elif any("iPhone" in u for u in uas):
            out["alts"] = ["iPhone " + x for x in _iphones(r.get("screens") or [], env.get("dpr"))]
        elif any("iPad" in u for u in uas):
            out["model"] = "iPad"
    elif os_ == "Android":
        code = env.get("model") or next(filter(None, map(_android_code, uas)), None)
        if code:
            name = _android_name(code)
            brand = name.split(" ")[0] if name != code else "Samsung" if code.startswith("SM-") else None
            out.update(model=name, code=code, brand="Xiaomi" if brand in ("Redmi", "POCO") else brand)
    return out
