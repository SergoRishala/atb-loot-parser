"""Картинка-колаж із фото кількох товарів для Telegram (одна картинка — кілька товарів із номерами)."""
import io
import ipaddress
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote, urlparse

import requests
from PIL import Image, ImageDraw, ImageFont

UA = {"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Accept": "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8"}
_cache = {}


def ok_url(u):
    """Лише https і звичайні домени (не внутрішні адреси)."""
    try:
        p = urlparse(str(u or ""))
        h = p.hostname or ""
        if p.scheme != "https" or "." not in h or h.endswith((".local", ".internal")):
            return False
        try:
            ipaddress.ip_address(h)
            return False
        except ValueError:
            return True
    except ValueError:
        return False


def get(u):
    p = urlparse(u)
    r = requests.get(u, headers=dict(UA, Referer=f"https://{p.hostname}/"), timeout=6, stream=True, allow_redirects=False)
    if r.status_code != 200:
        return None
    b = r.raw.read(6_000_001, decode_content=True)
    if len(b) > 6_000_000:
        return None
    im = Image.open(io.BytesIO(b))
    if im.width * im.height > 40_000_000:
        return None
    im = im.convert("RGBA")
    im.thumbnail((900, 900))
    return im


def load(u, w=600):
    """Фото: спершу зменшена копія з wsrv.nl (швидше), потім оригінал із магазину."""
    if not ok_url(u):
        return None
    if u in _cache:
        return _cache[u]
    im = None
    for x in (f"https://wsrv.nl/?url={quote(u, safe='')}&w={w}&h={w}&fit=inside&we&output=webp&q=82", u):
        try:
            im = get(x)
        except Exception:
            im = None
        if im:
            break
    if len(_cache) > 200:
        _cache.clear()
    if im:
        _cache[u] = im
    return im


DIR = Path(__file__).resolve().parent.parent / "icons"
LOGO_URL = {"epicentr": "https://epicentrk.ua/favicon.ico", "rozetka": "https://rozetka.com.ua/favicon.ico", "varus": "https://varus.ua/favicon.ico", "fora": "https://fora.ua/favicon.ico",
            "anc": "https://anc.net.ua/favicon.ico", "apteka911": "https://apteka911.ua/favicon.ico", "apteka": "https://apteka.net.ua/sites/default/files/favicon_2.ico",
            "blyzenko": "https://blyzenko.ua/wp-content/uploads/2024/09/fav_icon_b.svg", "rukavychka": "https://market.rukavychka.ua/image/catalog/logo/favicon.png"}
_logos = {}


def font(px):
    return ImageFont.truetype(str(DIR / "inter-bold.otf"), max(8, int(px)))


def logo(st):
    """Кругла емблема магазину: готовий файл, потім значок із сайту магазину, а якщо не вийшло — перша літера на кольорі магазину."""
    k = st.get("key") or ""
    if k in _logos:
        return _logos[k]
    im, S = None, 240
    f = DIR / "stores" / f"{k}.png"
    if f.is_file():
        im = Image.open(f).convert("RGBA").resize((S, S), Image.LANCZOS)
    elif k in LOGO_URL:
        ic = load(LOGO_URL[k], 256)
        if ic:
            q = int(S * .68)
            z = min(q / ic.width, q / ic.height)
            ic = ic.resize((max(1, int(ic.width * z)), max(1, int(ic.height * z))), Image.LANCZOS)
            im = Image.new("RGBA", (S, S), "white")
            im.alpha_composite(ic, ((S - ic.width) // 2, (S - ic.height) // 2))
    ok = im is not None
    if not ok:
        im = Image.new("RGBA", (S, S), st.get("color") or "#0E1B14")
        ImageDraw.Draw(im).text((S / 2, S / 2), (st.get("name") or "?")[0].upper(), font=font(S * .55), fill="white", anchor="mm")
    m = Image.new("L", (S * 2, S * 2), 0)
    ImageDraw.Draw(m).ellipse((0, 0, S * 2 - 1, S * 2 - 1), fill=255)
    im.putalpha(m.resize((S, S), Image.LANCZOS))
    if ok:
        _logos[k] = im
    return im


def money(v):
    return f"{float(v):.2f}".rstrip("0").rstrip(".").replace(".", ",")


def make(ps, stores=()):
    """ps — від 1 до 16 товарів. На кожному: емблема магазину, знижка, фото, нова ціна і закреслена стара. Повертає JPEG."""
    ps = ps[:16]
    n = len(ps)
    cols = 1 if n == 1 else 2 if n in (2, 4) else 3 if n <= 9 else 4
    rows = (n + cols - 1) // cols
    s, g = {1: 960, 2: 640, 3: 460, 4: 380}[cols], 8
    by = {x["name"]: x for x in stores}
    out = Image.new("RGB", (cols * s + (cols - 1) * g, rows * s + (rows - 1) * g), "#E4E8E5")
    d = ImageDraw.Draw(out)
    names = {p.get("store") for p in ps}
    with ThreadPoolExecutor(20) as ex:
        lg = {k: ex.submit(logo, by.get(k) or {"name": k}) for k in names}
        ims = list(ex.map(lambda p: load(p.get("image")), ps))
        lg = {k: v.result() for k, v in lg.items()}
    pad, foot, r = int(s * .045), int(s * .19), int(s * .2)
    for i, (p, im) in enumerate(zip(ps, ims)):
        row = i // cols
        left = (n - row * cols) if row == rows - 1 else cols          # неповний останній ряд — по центру
        x = (i % cols) * (s + g) + (cols - min(cols, left)) * (s + g) // 2
        y = row * (s + g)
        d.rectangle((x, y, x + s - 1, y + s - 1), fill="white")
        w, h = int(s * .8), s - foot - pad - int(s * .06)
        if im:
            k = min(w / im.width, h / im.height)
            t = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
            out.paste(t, (x + (s - t.width) // 2, y + int(s * .06) + (h - t.height) // 2), t)
        else:                                                 # фото немає — нейтральний пакет
            c, q = "#C9D1CC", int(s * .28)
            bx, yy = x + (s - q) // 2, y + int(s * .3)
            d.arc((bx + q * .25, yy - q * .28, bx + q * .75, yy + q * .3), 180, 360, fill=c, width=max(4, s // 70))
            d.rounded_rectangle((bx, yy, bx + q, yy + q * 1.1), s // 30, fill=c)
        d.ellipse((x + pad - 3, y + pad - 3, x + pad + r + 2, y + pad + r + 2), fill="#D5DAD7")
        e = lg[p.get("store")].resize((r, r), Image.LANCZOS)
        out.paste(e, (x + pad, y + pad), e)
        if p.get("discount"):
            t, f = f"−{int(p['discount'])}%", font(s * .078)
            tw, hh = d.textlength(t, font=f) + s * .07, s * .125
            d.rounded_rectangle((x + s - tw - pad, y + pad, x + s - pad, y + pad + hh), hh / 2, fill="#E4241B")
            d.text((x + s - pad - tw / 2, y + pad + hh / 2), t, font=f, fill="white", anchor="mm")
        # ціна: нова велика, стара закреслена поруч; довгі числа зменшуємо, щоб влізли
        a = money(p.get("new_price") or 0) + " грн"
        b = money(p["old_price"]) if p.get("old_price") and float(p["old_price"]) > float(p.get("new_price") or 0) else ""
        z = 1.0
        while True:
            fa, fb = font(s * .115 * z), font(s * .068 * z)
            wa, wb = d.textlength(a, font=fa), d.textlength(b, font=fb) if b else 0
            tot = wa + (wb + s * .035 if b else 0)
            if tot <= s - 2 * pad or z < .45:
                break
            z -= .05
        px, py = x + (s - tot) / 2, y + s - pad - s * .02
        d.text((px, py), a, font=fa, fill="#111111", anchor="ls")
        if b:
            bx = px + wa + s * .035
            d.text((bx, py), b, font=fb, fill="#6B6F76", anchor="ls")
            ly = py - s * .068 * z * .36
            d.line((bx - 3, ly, bx + wb + 3, ly), fill="#6B6F76", width=max(2, int(s * .007)))
    o = io.BytesIO()
    out.save(o, "JPEG", quality=85)
    return o.getvalue()
