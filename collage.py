"""Картинка-колаж із фото кількох товарів для Telegram (одна картинка — кілька товарів із номерами)."""
import io
import ipaddress
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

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


def load(u):
    if not ok_url(u):
        return None
    if u in _cache:
        return _cache[u]
    im = None
    try:
        p = urlparse(u)
        r = requests.get(u, headers=dict(UA, Referer=f"https://{p.hostname}/"), timeout=6, stream=True, allow_redirects=False)
        if r.status_code == 200:
            b = r.raw.read(6_000_001, decode_content=True)
            if len(b) <= 6_000_000:
                im = Image.open(io.BytesIO(b))
                if im.width * im.height > 40_000_000:
                    im = None
                else:
                    im = im.convert("RGBA")
                    im.thumbnail((900, 900))
    except Exception:
        im = None
    if len(_cache) > 200:
        _cache.clear()
    _cache[u] = im
    return im


def make(ps):
    """ps — товари з полями image, discount. Повертає JPEG."""
    n = max(1, min(6, len(ps)))
    cols = {1: 1, 2: 2, 3: 3, 4: 2, 5: 3, 6: 3}[n]
    rows = (n + cols - 1) // cols
    s = 900 if n == 1 else 600 if cols == 2 else 460
    g = 8
    W, HH = cols * s + (cols - 1) * g, rows * s + (rows - 1) * g
    out = Image.new("RGB", (W, HH), "#E4E8E5")
    d = ImageDraw.Draw(out)
    with ThreadPoolExecutor(6) as ex:
        ims = list(ex.map(lambda p: load(p.get("image")), ps[:n]))
    f1, f2 = ImageFont.load_default(size=int(s * .095)), ImageFont.load_default(size=int(s * .085))
    for i, (p, im) in enumerate(zip(ps[:n], ims)):
        x, y = (i % cols) * (s + g), (i // cols) * (s + g)
        d.rectangle((x, y, x + s, y + s), fill="white")
        if im:
            m = int(s * .86)
            k = min(m / im.width, m / im.height)
            t = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
            out.paste(t, (x + (s - t.width) // 2, y + (s - t.height) // 2), t)
        else:                                                 # фото немає — нейтральний пакет
            c, w = "#C9D1CC", int(s * .3)
            bx, by = x + (s - w) // 2, y + (s - w) // 2
            d.arc((bx + w * .25, by - w * .28, bx + w * .75, by + w * .3), 180, 360, fill=c, width=max(4, s // 70))
            d.rounded_rectangle((bx, by, bx + w, by + w * 1.1), s // 30, fill=c)
        if n > 1:
            r = int(s * .075)
            d.ellipse((x + 14, y + 14, x + 14 + 2 * r, y + 14 + 2 * r), fill="#0E1B14")
            d.text((x + 14 + r, y + 14 + r), str(i + 1), font=f1, fill="white", anchor="mm")
        if p.get("discount"):
            t = f"-{int(p['discount'])}%"
            w = d.textlength(t, font=f2) + s * .07
            hh = s * .125
            d.rounded_rectangle((x + s - w - 14, y + 14, x + s - 14, y + 14 + hh), hh / 2, fill="#E4241B")
            d.text((x + s - 14 - w / 2, y + 14 + hh / 2), t, font=f2, fill="white", anchor="mm")
    b = io.BytesIO()
    out.save(b, "JPEG", quality=86)
    return b.getvalue()
