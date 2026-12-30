from collections import Counter
# -*- coding: utf-8 -*-
"""
Сервер сайту «На радарі»: парсинг магазинів, база, адмінка. Базу оновлюють лише кнопкою в адмінці.

Де що лежить — див. README.md у корені проєкту. Коротко:
  backend/   — код сервера (цей файл і його модулі)
  frontend/  — сторінки: site (для покупців), admin (адмінка), studio (редактор реклами)
  data/      — налаштування й локальна база (tovars.json, admin.json)

Запуск на Mac:  двічі клацни naradari.command   (або: python3 backend/server.py)
Сайт:    http://127.0.0.1:8765   (з інших пристроїв у тій самій Wi-Fi мережі — адреса з консолі)
"""
import base64
import gzip
import html as html_mod
import itertools
import json
import os
import re
import socket
import sys
import threading
import time
import uuid
import webbrowser
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.parse import urljoin, urlparse, urlunparse, parse_qsl, urlencode, quote, quote_plus

for _s in (sys.stdout, sys.stderr):           # консоль Windows: щоб кирилиця й значки не ламали програму
    try:
        _s.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

import requests
from bs4 import BeautifulSoup
from flask import Flask, g, jsonify, request, Response, redirect
import hashlib
import hmac
import shutil

# Публічна версія (Vercel): сайт для покупців відкритий усім, парсер і адмінка — лише після пароля.
# Писати там можна тільки в /tmp, і ці зміни живуть, поки працює екземпляр сервера.
_ROOT = Path(__file__).resolve().parent.parent      # корінь проєкту (папка «Парсінг»); код лежить у backend/
CONF = _ROOT / "data"                                # site.json, promos.json — у репозиторії, тож Vercel їх бачить
REF = _ROOT / "backend" / "data"                     # довідники: категорії, бренди, мережі
PUBLIC = bool(os.environ.get("VERCEL") or os.environ.get("PUBLIC_SITE"))
DATA = Path(os.environ.get("DATA_DIR") or ("/tmp/akcii" if PUBLIC else _ROOT / "data"))
def _supa_configured_early():
    if os.environ.get("SUPABASE_URL"):
        return True
    try:
        return bool(json.loads((CONF / "site.json").read_text(encoding="utf-8")).get("supabase_url"))
    except Exception:
        return False


if PUBLIC:
    try:
        DATA.mkdir(parents=True, exist_ok=True)
        for src, dst in ((_ROOT / "public" / "tovars.json", DATA / "tovars.json"), (CONF / "stores.json", DATA / "stores.json")):
            if src.name == "tovars.json" and _supa_configured_early():
                continue                             # база — у Supabase, стару копію не беремо
            if src.exists() and not dst.exists():
                shutil.copyfile(src, dst)
        if (CONF / "logos").is_dir() and not (DATA / "logos").exists():
            shutil.copytree(CONF / "logos", DATA / "logos")
    except OSError:
        pass
    if not (DATA / "tovars.json").exists() and not _supa_configured_early():   # папка public/ на Vercel — лише для CDN, тож беремо базу звідти
        try:
            import requests as _rq
            for _h in (os.environ.get("VERCEL_PROJECT_PRODUCTION_URL"), os.environ.get("VERCEL_URL")):
                if not _h:
                    continue
                _r = _rq.get(f"https://{_h}/tovars.json", timeout=25)
                if _r.ok and _r.content[:1] == b"{":
                    (DATA / "tovars.json").write_bytes(_r.content)
                    break
        except Exception:
            pass

try:
    import lxml  # noqa: F401  — швидкий парсер HTML (у 5–10 разів швидший за вбудований)
    PARSER = "lxml"
except ImportError:
    PARSER = "html.parser"

CACHE_TTL = 15 * 60          # кеш сторінок на 15 хвилин
MAX_WORKERS = 4              # скільки сторінок одного списку качати паралельно

HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                   "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "uk-UA,uk;q=0.9,ru;q=0.8,en;q=0.7",
}

_local = threading.local()
_cache = {}
_promo_of = {}               # url товару -> {назви акцій}
_cat_of = {}                 # url товару -> категорія АТБ (з відкритих сторінок каталогу)


# ═════════════════════════ ЗАВАНТАЖЕННЯ СТОРІНОК ═════════════════════════
CFFI_VARIANTS = ["chrome120", "safari15_5", "chrome110", "chrome"]   # під кого «маскуємось»


def _backends():
    """Способи завантаження: від «найбільш схожого на браузер» до звичайного."""
    out = []
    try:
        from curl_cffi import requests as creq
        for imp in CFFI_VARIANTS:
            out.append((f"curl_cffi:{imp}", lambda imp=imp: creq.Session(impersonate=imp)))
    except ImportError:
        pass
    try:
        import cloudscraper
        out.append(("cloudscraper", cloudscraper.create_scraper))
    except ImportError:
        pass
    out.append(("requests", requests.Session))
    return out


BACKENDS = _backends()
HAS_CFFI = any(n.startswith("curl_cffi") for n, _ in BACKENDS)
INSTALL_CMD = f'"{sys.executable}" -m pip install curl_cffi'
_host_backend = {}           # сайт -> спосіб, який спрацював


def _session(i):
    key = f"s{i}"
    s = getattr(_local, key, None)
    if s is None:
        name, make = BACKENDS[i]
        s = make()
        if name.startswith("curl_cffi"):
            s.headers.update({"Accept-Language": HEADERS["Accept-Language"]})
        else:
            s.headers.update(HEADERS)
        setattr(_local, key, s)
    return s


_HCACHE = {}                            # короткий кеш сторінок, уже завантажених під час підрахунку сторінок


def get_html(url, tries=2):
    c = _HCACHE.pop(url, None)
    if c and time.time() - c[0] < 300:
        return c[1]
    u = urlparse(url)
    host = u.netloc
    referer = f"{u.scheme}://{host}/"
    last = None
    bro_page = host == "www.brocard.ua" and _BRO_PG.search(u.path)
    auc_page = host == "express.auchan.ua" and _AUC_PG.search(u.path)
    if auc_page and time.time() - _auc_block[0] < AUCHAN_PAUSE:
        raise RuntimeError("Ашан не пускає на наступні сторінки, пропускаю")
    bro_kind = bro_page and (bro_page.group(1) or bro_page.group(2))
    if bro_page and time.time() - _bro_block.get(bro_kind, 0) < BRO_PAUSE:
        raise RuntimeError("Брокард просить перевірку Cloudflare, ці сторінки пропускаю")
    for bi in range(_host_backend.get(host, 0), len(BACKENDS)):
        for i in range(tries):
            try:
                r = _session(bi).get(url, timeout=25, headers={"Referer": referer}, allow_redirects=True)
                if r.status_code == 200:
                    _host_backend[host] = bi
                    return r.text
                last = f"HTTP {r.status_code}"
                if bro_page and r.status_code in (403, 429):    # сайт проти: не наполягаємо й не міняємо спосіб
                    _bro_block[bro_kind] = time.time()
                    log_event("warn", f"Брокард: сторінки закриті перевіркою ({last}), пропускаю їх: {u.path}")
                    raise RuntimeError("Брокард просить перевірку Cloudflare, ці сторінки пропускаю")
                if auc_page and r.status_code in (403, 429):
                    _auc_block[0] = time.time()
                    log_event("warn", f"Ашан: наступні сторінки закриті для програм ({last}), беру першу сторінку кожної акції")
                    raise RuntimeError("Ашан не пускає на наступні сторінки, пропускаю")
                if r.status_code == 404:
                    raise RuntimeError(f"Сторінку не знайдено (404): {url}")
                if r.status_code in (401, 403, 429, 503):
                    break                       # пробуємо інший спосіб
            except RuntimeError:
                raise
            except Exception as e:
                last = str(e)[:200]
            time.sleep(1 + i)
    msg = f"Не вдалося завантажити {url}: {last}"
    if last and "403" in last:
        msg += (" — сайт блокує запит. curl_cffi не встановлено для цього Python. Виконай у терміналі: "
                + INSTALL_CMD + " і перезапусти програму") if not HAS_CFFI else \
               " — сайт блокує навіть запит «як браузер» (Cloudflare)." + (" Сервер Vercel цей магазин блокує — онови його на Mac (звідти база теж піде в Supabase)."
               if PUBLIC else " Спробуй пізніше або з іншої мережі/VPN")
    raise RuntimeError(msg)


def mksoup(html):
    return BeautifulSoup(html, PARSER)


def soup_of(url):
    return mksoup(get_html(url))


def cached(key, fn):
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < CACHE_TTL:
        return hit[1]
    val = fn()
    _cache[key] = (time.time(), val)
    return val


# ═════════════════════════ ДОПОМІЖНЕ ═════════════════════════
def to_float(s):
    if s is None:
        return None
    s = str(s)
    for ch in ("\xa0", " ", " ", " "):
        s = s.replace(ch, "")
    m = re.search(r"\d+(?:[.,]\d+)?", s)
    return float(m.group().replace(",", ".")) if m else None


def img_url(tag, base):
    if not tag:
        return ""
    for k in ("data-src", "data-lazy", "data-original", "src", "data-srcset", "srcset"):
        v = (tag.get(k) or "").strip()
        if v and not v.startswith("data:"):
            if "srcset" in k:                  # «url 1x, url 2x» — розділяємо лише по «, », бо в самих адресах бувають коми (Ашан)
                v = re.split(r",\s+", v)[0].strip().split(" ")[0]
            return urljoin(base, v)
    return ""


def with_page(url, p, param="page"):
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    q[param] = str(p)
    return urlunparse(u._replace(query=urlencode(q)))


def page_of(url, param="page"):
    q = dict(parse_qsl(urlparse(url).query))
    return int(q[param]) if q.get(param, "").isdigit() else None


def last_page(soup, sel, param="page"):
    """Номер останньої сторінки з пагінації: шукаємо ?{param}=N у посиланнях."""
    pages = [1]
    rx = re.compile(r"[?&]" + re.escape(param) + r"=(\d+)")
    for a in soup.select(sel):
        m = rx.search(a.get("href", ""))
        if m:
            pages.append(int(m.group(1)))
    return max(pages)


def detect_pages(soup, sel, par):
    """Остання сторінка; якщо за параметром магазину нічого — пробуємо інший (?page= / ?p=)."""
    last = last_page(soup, sel, par)
    if last == 1:
        for alt in ("page", "p"):
            if alt != par:
                l2 = last_page(soup, sel, alt)
                if l2 > 1:
                    return l2, alt
    return last, par


def h1_text(soup):
    h = soup.select_one("h1")
    return h.get_text(" ", strip=True) if h else ""


# ─────────── об'єм / ціна за одиницю ───────────
UNIT_RE = re.compile(
    r"(?:(\d+)\s*[xх×*]\s*)?(\d+(?:[.,]\d+)?)\s*(кг|гр|г|мл|л|шт|kg|ml|g|l)(?![а-яіїєґa-z])",
    re.IGNORECASE,
)


def parse_volume(text, price_unit="шт"):
    """-> (текст об'єму, база, підпис 'за ...')"""
    found = []
    for m in UNIT_RE.finditer(text or ""):
        mult = int(m.group(1)) if m.group(1) else 1
        num = float(m.group(2).replace(",", ".")) * mult
        u = m.group(3).lower().replace("гр", "г")
        u = {"kg": "кг", "ml": "мл", "g": "г", "l": "л"}.get(u, u)
        found.append((m.group(0).strip(), num, u))
    pick = next((f for f in found if f[2] != "шт"), None) or (found[0] if found else None)
    if pick is None:
        if price_unit == "кг":
            return "1 кг", ("кг", 1.0), "за 100 г"
        return "1 шт", ("шт", 1.0), "за 1 шт"
    t, num, unit = pick
    if num <= 0:
        return t, None, ""
    if unit in ("г", "кг"):
        return t, (unit, num), "за 100 г"
    if unit in ("мл", "л"):
        return t, (unit, num), "за 1 л"
    return t, ("шт", num), "за 1 шт"


def price_per_unit(price, base):
    if price is None or not base:
        return None
    unit, num = base
    if unit == "г":
        val = price / num * 100
    elif unit == "кг":
        val = price / (num * 1000) * 100
    elif unit == "мл":
        val = price / num * 1000
    else:
        val = price / num
    return round(val, 2)


def make_row(store, name, url, image, old_price, new_price, discount=None, price_unit="шт"):
    if new_price is None and old_price is not None:
        new_price, old_price = old_price, None
    if old_price is not None and new_price is not None and old_price <= new_price:
        old_price = None
    if discount is None and old_price and new_price:
        discount = round((old_price - new_price) / old_price * 100)
    vol, base, label = parse_volume(name, price_unit)
    return {"image": image, "name": name, "url": url,
            "old_price": old_price, "new_price": new_price, "discount": discount,
            "volume": vol, "unit_price": price_per_unit(new_price, base), "unit_label": label,
            "promo": "", "store": store,
            "category": "", "category_url": "", "subcategory": "", "subcategory_url": ""}


def discount_in(text):
    m = re.search(r"-\s?(\d{1,2})\s?%", text or "")
    return int(m.group(1)) if m else None


# ═════════════════════════ АТБ ═════════════════════════
ATB = "https://www.atbmarket.com"
ATB_LOCATION = "1154"        # номер магазину для пошуку (/sch?location=1154)


def parse_atb(soup):
    rows = []
    for art in soup.select("article.catalog-item"):
        t = art.select_one(".catalog-item__title a") or art.select_one(".catalog-item__title")
        if not t:
            continue
        href = t.get("href") if t.name == "a" else ""
        if not href:
            link = art.select_one("a.catalog-item__photo-link[href]")
            href = link["href"] if link else ""
        photo = art.select_one(".catalog-item__photo")
        image = (img_url(photo.select_one("img"), ATB) or img_url(photo.select_one("source"), ATB)) if photo else ""

        new_tag = art.select_one("data.product-price__top")
        old_tag = art.select_one("data.product-price__bottom")
        new = to_float(new_tag.get("value") if new_tag else None) or (to_float(new_tag.get_text()) if new_tag else None)
        old = to_float(old_tag.get("value") if old_tag else None) or (to_float(old_tag.get_text()) if old_tag else None)

        label = art.select_one(".custom-product-label")
        bottom = art.select_one(".catalog-item__bottom")
        unit = "кг" if bottom and "/кг" in bottom.get_text(" ", strip=True).lower() else "шт"
        rows.append(make_row("АТБ", t.get_text(" ", strip=True), urljoin(ATB, href) if href else "",
                             image, old, new, discount_in(label.get_text(" ", strip=True)) if label else None, unit))
    return rows


def parse_atb_promos(soup):
    promos = []
    for item in soup.select(".actions-list__item"):
        a = item.select_one("a.actions-list__img[href]") or item.select_one("a[href*='/promo/']")
        if not a:
            continue
        content = item.select_one(".actions-list__content") or item
        t = content.select_one("[class*='title']") or content.select_one("h2, h3, h4") or content.select_one("a")
        img = a.select_one("img")
        title = (t.get_text(" ", strip=True) if t else "") or (img.get("alt", "") if img else "")
        url = urljoin(ATB, a["href"]).split("?")[0]
        promos.append({"title": title or url.rsplit("/", 1)[-1], "url": url,
                       "image": img_url(img, ATB) or img_url(a.select_one("source"), ATB)})
    return promos


def get_atb_categories():
    """Дерево категорій з меню «Каталог товарів» АТБ."""
    def load():
        soup = soup_of(ATB + "/promo/all")
        nav = soup.select_one("nav.catalog-category") or soup
        out, seen = [], set()
        for a in nav.select("a[href*='/catalog/']"):
            name = a.get_text(" ", strip=True)
            url = urljoin(ATB, a["href"].split("?")[0])
            if not name or url in seen or name.lower().startswith("дивитись"):
                continue
            seen.add(url)
            out.append({"name": name, "url": url, "depth": len(a.find_parents(["ul", "ol"]))})
        if out:
            m = min(o["depth"] for o in out)
            stack = []
            for o in out:
                o["depth"] -= m
                while stack and stack[-1]["depth"] >= o["depth"]:
                    stack.pop()
                o["parent"] = stack[-1]["name"] if stack else ""
                stack.append(o)
        return out
    return cached("cats", load)


def atb_category_fields(url, title):
    url = url.split("?")[0]
    cats = _cache.get("cats", (0, []))[1]
    me = next((c for c in cats if c["url"] == url), None)
    parent = next((c for c in cats if me and c["name"] == me.get("parent")), None)
    if parent:
        return {"category": parent["name"], "category_url": parent["url"],
                "subcategory": me["name"], "subcategory_url": url}
    return {"category": (me or {}).get("name") or title, "category_url": url,
            "subcategory": "", "subcategory_url": ""}


# ═════════════════════════ АВРОРА (CS-Cart) ═════════════════════════
AVRORA = "https://avrora.ua/"


def parse_avrora(soup):
    rows = []
    for it in soup.select(".ty-grid-list__item, .ty-product-list, .ty-compact-list__item"):
        a = it.select_one("a.product-title")
        img = it.select_one("img.ty-pict") or it.select_one(".ty-grid-list__image img") or it.select_one("img")
        name = ((a.get("title") or a.get_text(" ", strip=True)) if a else "") or (img.get("alt", "") if img else "")
        name = " ".join(name.split())
        if not name:
            continue
        if a is None:
            a = it.select_one("a[href]") or {}
        image = ""
        if img is not None:
            image = img.get("data-src") or ""
            if not image:
                gal = it.select_one("[data-imggallery]")
                image = gal.get("data-imggallery", "") if gal else ""
            if not image and img.get("src") and "lazyimage" not in img["src"] and not img["src"].startswith("data:"):
                image = img["src"]
            image = image or img.get("data-lazy-src") or (img.get("srcset") or "").split(" ")[0]
            image = urljoin(AVRORA, image) if image else ""
        old_el = (it.select_one("[id^='sec_list_price_']") or it.select_one("[id^='sec_old_price_']")
                  or it.select_one(".ty-strike") or it.select_one(".ty-list-price"))
        new_el = (it.select_one("[id^='sec_discounted_price_']") or it.select_one(".ty-price .ty-price-num")
                  or it.select_one(".ty-price"))
        lab = it.select_one(".ty-product-labels__item--discount") or it.select_one(".ty-product-labels__content")
        rows.append(make_row("Аврора", name, urljoin(AVRORA, a.get("href", "")), image,
                             to_float(old_el.get_text(" ", strip=True)) if old_el else None,
                             to_float(new_el.get_text(" ", strip=True)) if new_el else None,
                             discount_in(lab.get_text(" ", strip=True)) if lab else None))
    return rows or parse_generic(soup, AVRORA, "Аврора")


# ═════════════════════════ ЕВА (Nuxt) ═════════════════════════
EVA = "https://eva.ua"


def parse_eva(soup):
    rows = []
    for card in soup.select('[data-testid="product-card-simple"], [data-testid="o-listing-product"]'):
        a = card.select_one('[data-testid="product-name"]') or card.select_one("a.product__title")
        if not a:
            continue
        name = (a.get("title") or a.get_text(" ", strip=True)).strip()
        img = card.select_one("picture img") or card.select_one("img")
        image = img_url(img, EVA) or img_url(card.select_one("picture source"), EVA)
        old_el = card.select_one('[data-testid="product-price"]')
        new_el = card.select_one('[data-testid="product-final-price"]')
        dis_el = card.select_one('[data-testid="product-discount-percent"]')
        rows.append(make_row("Ева", name, urljoin(EVA, a.get("href", "")), image,
                             to_float(old_el.get_text()) if old_el else None,
                             to_float(new_el.get_text()) if new_el else None,
                             discount_in(dis_el.get_text()) if dis_el else None))
    return rows or parse_generic(soup, EVA, "Ева")


_EVA_SKIP = re.compile(r"^(на сайті|в магазинах|діє до|подарунок|\d+\s*дн|\d{1,2}:\d{2}|до\s*$|-?\d+\s*%)", re.I)


def parse_eva_promos(soup):
    """Картки акцій на /ua/promotion/ — тільки ті, що мають картинку (меню і пагінацію пропускаємо)."""
    root = soup.select_one('[data-testid="promotion-page-root"]') or soup
    out, seen = [], set()
    for a in root.select("a[href*='/promotion/']"):
        if not (a.select_one("img") or a.select_one("picture")):
            continue
        url = urljoin(EVA, a["href"]).split("?")[0].rstrip("/") + "/"
        path = urlparse(url).path.rstrip("/")
        if path.endswith("/promotion") or url in seen:
            continue
        seen.add(url)
        texts = [t for t in a.stripped_strings if len(t) > 3 and not _EVA_SKIP.match(t)]
        title = max(texts, key=len) if texts else path.rsplit("/", 1)[-1]
        img = a.select_one("img")
        out.append({"title": title, "url": url,
                    "image": img_url(img, EVA) or img_url(a.select_one("source"), EVA)})
    return out


# ═════════════════════════ УНІВЕРСАЛЬНИЙ ПАРСЕР ═════════════════════════
# Шукає картки товарів за структурою: ціна «119 грн / 119 ₴», перекреслена стара ціна,
# «-20%», фото і назва. Працює на багатьох сайтах, але точні парсери вище надійніші.
_CUR = r"(?:грн|₴|uah|гривень|гривні)"
_PRICE_FULL = re.compile(r"^(?:" + _CUR + r"\.?\s*)?(\d[\d\s\u00a0\u2009\u202f]*(?:[.,]\d{1,2})?)\s*(?:" + _CUR + r"\.?)?$", re.I)
_HAS_CUR = re.compile(_CUR, re.I)
_OLD_CLS = re.compile(r"old|cross|prev|strike|through|regular|before", re.I)
_TITLE_CLS = re.compile(r"name|title", re.I)
_SKIP_IMG = re.compile(r"badge|icon|label|cashback|sticker|logo|\.svg", re.I)


def _cls(el):
    return " ".join(el.get("class") or [])


def _is_price_el(el):
    t = el.get_text(" ", strip=True)
    return len(t) <= 22 and bool(_HAS_CUR.search(t)) and bool(_PRICE_FULL.match(t))


def _price_elements(root):
    return [el for el in root.find_all(True)
            if el.name not in ("script", "style") and _is_price_el(el)
            and not any(_is_price_el(ch) for ch in el.find_all(True))]


def _has_title(el):
    for t in el.find_all(["a", "div", "span", "p", "h2", "h3", "h4"]):
        txt = t.get_text(" ", strip=True)
        if len(txt) >= 10 and not _HAS_CUR.search(txt) and not t.find(["div", "p"]):
            return True
    return False


def _card_of(el):
    p = el.parent
    while p is not None and p.name not in ("body", "html", "[document]"):
        if p.find("img") and _has_title(p):
            return p
        p = p.parent
    return None


def _attrs_txt(el):
    return _cls(el) + " " + " ".join(str(v) for k, v in el.attrs.items() if k.startswith(("data-", "itemprop", "aria")))


def _is_old(el, card):
    p = el
    while p is not None and p is not card:
        if p.name in ("s", "del", "strike") or _OLD_CLS.search(_attrs_txt(p)) \
                or "line-through" in (p.get("style") or "") + _cls(p):
            return True
        p = p.parent
    return False


def parse_generic(soup, base, store):
    cards, seen = [], set()
    for pe in _price_elements(soup):
        c = _card_of(pe)
        if c is not None and id(c) not in seen:
            seen.add(id(c))
            cards.append(c)
    ids = {id(c) for c in cards}
    cards = [c for c in cards if not any(id(d) in ids for d in c.find_all(True))]

    rows = []
    for card in cards:
        title_el = next((t for t in card.find_all(True) if _TITLE_CLS.search(_attrs_txt(t))
                         and len(t.get_text(" ", strip=True)) >= 5
                         and not _HAS_CUR.search(t.get_text())), None)
        if title_el is None:
            links = [a for a in card.find_all("a") if not _HAS_CUR.search(a.get_text())]
            title_el = max(links, key=lambda a: len(a.get_text(strip=True)), default=None)
        name = (title_el.get("title") or title_el.get_text(" ", strip=True)) if title_el else ""
        if not name:
            im = card.find("img", alt=True)
            name = im["alt"].strip() if im else ""
        if not name:
            continue
        a = title_el if title_el is not None and title_el.name == "a" else None
        if a is None and title_el is not None:
            a = title_el.find_parent("a") or title_el.find("a", href=True)
        if a is None or not a.get("href") or a["href"].startswith(("#", "javascript")):
            a = next((x for x in card.find_all("a", href=True)
                      if not x["href"].startswith(("#", "javascript"))), None)
        imgs = [i for i in card.find_all("img") if not _SKIP_IMG.search(img_url(i, base) + " " + _cls(i))]
        words = set(name.lower().split()[:3])
        best = next((i for i in imgs if words & set((i.get("alt") or "").lower().split())), imgs[0] if imgs else None)

        old_vals, new_vals = [], []
        for pe in _price_elements(card):
            v = to_float(_PRICE_FULL.match(pe.get_text(" ", strip=True)).group(1))
            if v is not None:
                (old_vals if _is_old(pe, card) else new_vals).append(v)
        if not old_vals:                         # «<del>33.99</del>» без «грн» — теж стара ціна
            for el in card.find_all(["del", "s", "strike"]) + card.find_all(class_=_OLD_CLS):
                t = el.get_text(" ", strip=True)
                if len(t) <= 14 and re.fullmatch(r"\d[\d\s]*(?:[.,]\d{1,2})?", t):
                    old_vals.append(to_float(t))
                    break
        new = min(new_vals) if new_vals else (min(old_vals) if len(old_vals) >= 2 else None)
        old = max(old_vals) if old_vals else (max(new_vals) if len(new_vals) >= 2 else None)
        rows.append(make_row(store, name, urljoin(base, a["href"]) if a else "", img_url(best, base),
                             old, new, discount_in(card.get_text(" ", strip=True))))
    return rows


def parse_ld(soup, base, store):
    """Товари з schema.org JSON-LD (ItemList / Product) — багато магазинів кладуть їх у код сторінки."""
    out = []

    def walk(o):
        if isinstance(o, list):
            for x in o:
                walk(x)
        elif isinstance(o, dict):
            t = o.get("@type")
            t = " ".join(t) if isinstance(t, list) else str(t or "")
            if "Product" in t and o.get("name"):
                of = o.get("offers") or {}
                of = of[0] if isinstance(of, list) and of else of
                if isinstance(of, dict):
                    new = to_float(of.get("price") or of.get("lowPrice"))
                    old = to_float(of.get("highPrice")) if of.get("lowPrice") else None
                    img = o.get("image")
                    img = (img[0] if isinstance(img, list) and img else img) or ""
                    img = img.get("url", "") if isinstance(img, dict) else img
                    out.append(make_row(store, str(o["name"]), urljoin(base, o.get("url") or of.get("url") or ""),
                                        urljoin(base, str(img)) if img else "", old if old and new and old > new else None, new, None))
                return
            for k in ("itemListElement", "item", "@graph", "mainEntity"):
                if k in o:
                    walk(o[k])
    for sc in soup.find_all("script", type="application/ld+json"):
        try:
            walk(json.loads(sc.string or ""))
        except Exception:
            pass
    return out


def parse_best(soup, base, store):
    rows = parse_generic(soup, base, store)
    if len(rows) < 4:
        ld = parse_ld(soup, base, store)
        if len(ld) > len(rows):
            return ld
    return rows


# ═════════════════════════ КОПІЙОЧКА (WordPress + JetEngine) ═════════════════════════
KOP = "https://www.kopiyochka.ua/"
_KOP_PRICE = re.compile(r"(\d{1,5})\s*[,.]\s*(\d{2})(?!\d)")


def _kop_img(img):
    if img is None:
        return ""
    for k in ("data-src", "src", "data-lazy-src"):
        v = img.get(k) or ""
        if v and not v.startswith("data:"):
            return urljoin(KOP, v)
    return ""


def _kop_prices(text):
    return [float(f"{a}.{b}") for a, b in _KOP_PRICE.findall(text or "")]


def parse_kopiyochka(soup):
    rows, seen = [], set()
    # 1) пошук і каталог: #catalog-results > .listing-item
    for it in soup.select(".listing-item"):
        a = it.select_one("a.listing-item-main-link") or it.select_one("a[href]")
        name = (a.get("aria-label") if a else "") or ""
        if not name:
            det = it.select_one(".item-details")
            if det:
                cand = [t for t in det.stripped_strings if len(t) > 4 and not t.lower().startswith("артикул")]
                name = cand[0] if cand else ""
        name = " ".join(name.split())
        if not name:
            continue
        url = urljoin(KOP, a["href"]) if a and a.get("href") else ""
        if url in seen:
            continue
        seen.add(url)
        price_el = it.select_one(".item-price-section") or it
        prices = _kop_prices(price_el.get_text(" ", strip=True))
        dis_el = it.select_one(".kopiyochka-discount-percent")
        img = it.select_one(".item-image-wrapper img") or it.select_one("img")
        rows.append(make_row("Копійочка", name, url, _kop_img(img),
                             max(prices) if len(prices) >= 2 else None, min(prices) if prices else None,
                             discount_in(dis_el.get_text()) if dis_el else None))
    # 2) сторінки акцій (Імба ціна): .jet-listing-grid__item
    for it in soup.select(".jet-listing-grid__item"):
        if "swiper-slide" in _cls(it):          # банери «Акції дня», не товари
            continue
        link = it.select_one("a[href*='/catalog/']") or it.select_one("a[href]")
        url = urljoin(KOP, link["href"]) if link else ""
        if url and url in seen:
            continue
        texts = []
        for el in it.select(".elementor-heading-title, .jet-listing-dynamic-field__content, h1, h2, h3, h4"):
            t = " ".join(el.get_text(" ", strip=True).split())
            if len(t) > 4 and not t.lower().startswith("артикул") and not re.fullmatch(r"[-\d\s,.%₴грн]+", t):
                texts.append(t)
        name = max(texts, key=len) if texts else ""
        if not name:
            continue
        seen.add(url)
        dis_el = it.select_one(".kopiyochka-discount-percent")
        txt = it.get_text(" ", strip=True).replace(name, " ")
        txt = re.sub(r"Артикул:?\s*\d+", " ", txt, flags=re.I)
        txt = re.sub(r"-\s?\d{1,2}\s?%", " ", txt)
        prices = _kop_prices(txt)
        img = it.select_one("img.jet-listing-dynamic-image__img") or it.select_one("img")
        rows.append(make_row("Копійочка", name, url, _kop_img(img),
                             max(prices) if len(prices) >= 2 else None, min(prices) if prices else None,
                             discount_in(dis_el.get_text()) if dis_el else None))
    return rows or parse_generic(soup, KOP, "Копійочка")


KOP_AJAX = KOP + "user-pannel/admin-ajax.php"
KOP_PER = 18                  # стільки товарів сайт віддає за один запит
KOP_MAX_PAGES = 40            # до 720 товарів з одного посилання: у всьому каталозі їх понад 4500
_KOP_TERM = re.compile(r"categoryTermId\s*=\s*(\d+|null)")
_kop_cats = {}                # адреса розділу -> (номер розділу, назва)
_kop_block = [0.0]            # до якого часу сайт просив більше не питати (429 + Retry-After)


def kop_category(url):
    """Номер і назва розділу каталогу. Номер лежить у скрипті сторінки, а скрипт схований у data:…;base64."""
    url = urljoin(KOP, urlparse(url).path)
    if url not in _kop_cats:
        soup = soup_of(url)
        term = None
        for sc in soup.find_all("script"):
            txt, src = sc.string or "", sc.get("src") or sc.get("data-src") or ""
            if src.startswith("data:") and ";base64," in src:
                try:
                    txt = base64.b64decode(src.split(";base64,", 1)[1]).decode("utf-8", "replace")
                except ValueError:
                    continue
            m = _KOP_TERM.search(txt)
            if m:
                term = "" if m.group(1) == "null" else m.group(1)
                break
        name = soup.title.get_text(" ", strip=True) if soup.title else ""
        _kop_cats[url] = (term, re.split(r"\s+[-–—|]\s+", name)[0].strip())
    return _kop_cats[url]


def kop_ajax(term, phrase, offset):
    """Те саме, що робить сайт при відкритті розділу й на кнопку «Завантажити більше»."""
    if time.time() < _kop_block[0]:
        raise RuntimeError("Копійочка просить зачекати (забагато запитів), пропускаю")
    r = requests.post(KOP_AJAX, timeout=30, headers={**HEADERS, "Accept": "application/json", "Referer": KOP},
                      data={"action": "get_catalog_products", "place_id": "", "category_term_id": term,
                            "offset": offset, "search_query": phrase, "sort_by": "discount"})
    if r.status_code == 429:
        wait = r.headers.get("Retry-After") or ""
        _kop_block[0] = time.time() + (int(wait) if wait.isdigit() else 600)
        raise RuntimeError("Копійочка просить зачекати (HTTP 429, забагато запитів)")
    r.raise_for_status()
    data = r.json()
    items = data.get("items") if isinstance(data, dict) else data
    if isinstance(items, dict):              # PHP віддає масив із пропусками як об'єкт
        items = list(items.values())
    if not isinstance(items, list):
        raise RuntimeError("Копійочка відповіла без списку товарів")
    return items, int((data.get("total") if isinstance(data, dict) else 0) or len(items))


def kop_row(it):
    name = " ".join(html_mod.unescape(str(it.get("post_title") or "")).split())
    row = make_row("Копійочка", name, urljoin(KOP, it.get("url") or it.get("guid") or ""),
                   urljoin(KOP, it["image_url"]) if it.get("image_url") else "",
                   to_float(it.get("base_unit_price")), to_float(it.get("promo_unit_price")) or None)
    if row["old_price"]:                     # відсоток, який показує сам сайт
        row["discount"] = discount_in(it.get("percent_badge")) or row["discount"]
    return row


def kop_api_page(url):
    """Розділ каталогу або пошук: товари із запиту сайту, по 18, сторінка _p (з 1). Сторінки акцій: звичайний HTML."""
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    p = max(1, int(q["_p"])) if q.get("_p", "").isdigit() else 1
    phrase = q.get("phrase") or ""
    path = u.path.strip("/")
    term = None
    if path == "search" and phrase:
        term = ""
    elif path.split("/")[0] == "catalog":
        term = kop_category(url)[0]
    if term is None:                         # не список товарів каталогу (акція, картка одного товару)
        rows = parse_kopiyochka(soup_of(urlunparse(u._replace(query=""))))
        return {"total": len(rows), "pages": 1}, rows
    items, total = kop_ajax(term, phrase, (p - 1) * KOP_PER)
    rows = [r for r in map(kop_row, items) if r["name"] and r["url"] and r["new_price"]]
    pages = min(KOP_MAX_PAGES, max(1, -(-total // KOP_PER)))
    return {"total": min(total, pages * KOP_PER), "pages": pages}, rows


def kop_promo_names(promos):
    """Банер розділу підписуємо назвою розділу, а не латиницею з адреси."""
    for p in promos:
        if urlparse(p["url"]).path.startswith("/catalog/") and p["title"].startswith("Акція дня: "):
            try:
                name = kop_category(p["url"])[1]
            except Exception:
                continue
            if name:
                p["title"] = f"Акція дня: {name}"
    return promos


def parse_kop_promos(soup):
    """Акції Копійочки: пункти меню /akcziyi/… + банери «Акції дня» (ведуть на каталог або пошук)."""
    out, seen = [], set()
    for a in soup.select("a[href*='/akcziyi/']"):
        url = urljoin(KOP, a["href"]).split("?")[0].rstrip("/") + "/"
        if urlparse(url).path.strip("/").count("/") < 1 or url in seen:
            continue
        if url.endswith("/ekonomiya-tyzhnya/"):      # стара адреса «Імба ціни», сайт перекидає на imba-czina
            continue
        title = " ".join(a.get_text(" ", strip=True).split())
        if len(title) < 3:
            continue
        seen.add(url)
        out.append({"title": title[0].upper() + title[1:], "url": url, "image": ""})
    for it in soup.select(".jet-listing-grid__item.swiper-slide"):
        if "swiper-slide-duplicate" in _cls(it):
            continue
        if it.select_one(".kopiyochka-discount-percent, .kopiyochka-promo-price"):      # картка одного товару, а не банер
            continue
        a = it.select_one("a[href]")
        if not a:
            continue
        url = urljoin(KOP, a["href"])
        if url in seen:
            continue
        seen.add(url)
        q = dict(parse_qsl(urlparse(url).query))
        slug = q.get("phrase") or urlparse(url).path.strip("/").rsplit("/", 1)[-1].replace("-", " ")
        img = it.select_one("img")
        alt = (img.get("alt") if img else "") or ""
        title = alt if re.search(r"[а-яіїєґ]{3}", alt, re.I) else f"Акція дня: {slug}"      # часто там лише номер картинки
        out.append({"title": title, "url": url, "image": _kop_img(img)})
    imba = KOP + "akcziyi/imba-czina/"
    if imba not in seen:
        out.insert(0, {"title": "Імба ціна", "url": imba, "image": ""})
    return out


# ═════════════════════════ СІМІ (simi.ua, колишня Сім 23) ═════════════════════════
SIMI = "https://simi.ua/"


def _simi_price(p):
    nums = re.findall(r"\d+", p.get_text(" ", strip=True))
    if not nums:
        return None
    return float(f"{nums[0]}.{nums[1]}") if len(nums) >= 2 and len(nums[1]) == 2 else float(nums[0])


def parse_simi(soup):
    rows, seen = [], set()
    for it in soup.select(".promo-item"):
        if "splide__slide--clone" in _cls(it):
            continue
        pid = it.get("data-id") or ""
        if pid in seen:
            continue
        seen.add(pid)
        h = it.select_one(".promo-text h4") or it.select_one("h4, h3")
        name = " ".join(h.get_text(" ", strip=True).split()) if h else ""
        if not name:
            continue
        img = it.select_one(".img-wrap img") or it.select_one("img")
        image = ""
        if img is not None:
            image = img.get("data-src") or img.get("src") or ""
            image = "" if image.startswith("data:") else urljoin(SIMI, image)
        ps = [v for v in (_simi_price(p) for p in it.select(".price-label p")) if v]
        lab = it.select_one(".promo-label")
        row = make_row("Сімі", name, SIMI + "promo/#" + pid if pid else SIMI + "promo/", image,
                       max(ps) if len(ps) >= 2 else None, min(ps) if ps else None,
                       discount_in(lab.get_text()) if lab else None)
        cat = it.get("parent-name") or ""
        if cat:
            row["category"] = cat
        until = it.select_one(".promo-add .prop span")
        if until:
            row["until"] = until.get_text(strip=True)
        rows.append(row)
    return rows or parse_generic(soup, SIMI, "Сімі")


# ═════════════════════════ БРОКАРД (Magento) ═════════════════════════
BRO = "https://www.brocard.ua/"


BRO_MAX_PAGES = 20            # до 480 товарів з однієї акції: у «Знижці 40%» 1097 сторінок по 3,6 МБ, усі не потрібні
BRO_PAUSE = 1800              # скільки секунд не питати наступні сторінки товарів після перевірки Cloudflare
_bro_block = {}               # вид сторінок (promotion / brand) -> коли сайт відмовив
_BRO_PG = re.compile(r"/(promotion)/[^/?#]+/page-\d+|/ua/(brand)/")


def brocard_brands():
    """Відкриті перші сторінки брендів із карти сайту Brocard: звідти беремо знижки, яких немає серед перших 24 товарів акцій.
    У brocard_brands.json 400 брендів, у яких найбільше товарів."""
    try:
        slugs = json.loads((REF / "brocard_brands.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [f"{BRO}ua/brand/{x}" for x in slugs]


def brocard_pages(soup, url, n1):
    """Сторінки Brocard мають адреси …/page-2, а не ?p=2. Працює і для списку акцій, і для товарів акції."""
    base = re.sub(r"/page-\d+/?$", "", url.split("?")[0].rstrip("/"))
    nums = [int(m.group(1)) for a in soup.select(".pagination a[href]")
            for m in [re.search(r"/page-(\d+)/?$", a["href"].split("?")[0])] if m]
    last = max(nums) if nums and n1 else 1           # без товарів гортати нічого: там перелік магазинів, де діє акція
    page_url = lambda p: f"{base}/page-{p}" if p > 1 else base
    if last > 1 and _BRO_PG.search(page_url(2)):
        last = min(last, BRO_MAX_PAGES)
        try:                                         # чи пускає сайт далі першої сторінки: один запит, а не десятки відмов
            _HCACHE[page_url(2)] = (time.time(), get_html(page_url(2)))
        except RuntimeError:
            last = 1
    return last, page_url


def _js_state(soup, mark):
    for s in soup.find_all("script"):
        txt = s.string or ""
        i = txt.find(mark)
        if i >= 0:
            try:
                return json.JSONDecoder().raw_decode(txt[i + len(mark):])[0] or {}
            except ValueError:
                return {}
    return {}


def brocard_photos(soup):
    """Фото нижніх товарів у HTML порожні (вставляє JS), але є у стані сторінки: кінець адреси товару → фото."""
    out = {}

    def put(it, pic):
        for k in (it.get("default_simple_url"), it.get("url_key")):
            if k and pic:
                out.setdefault(k.rstrip("/").rsplit("/", 1)[-1], pic)
    st = _js_state(soup, "window.__INITIAL_STATE__=")
    for it in ((st.get("catalog") or {}).get("plpProductsData") or {}).get("items") or []:
        put(it, (it.get("desktop_image") or it.get("mobile_image") or {}).get("url") or "")
    if not out:                                      # сторінки брендів: товари лежать у стані Apollo
        ap = _js_state(soup, "window.__APOLLO_STATE__=")
        for it in ap.values():
            if isinstance(it, dict) and it.get("default_simple_url"):
                for k, v in it.items():
                    if k.startswith("image(") and isinstance(v, dict):
                        put(it, (ap.get(v.get("id")) or {}).get("url") or "")
    return out


def parse_brocard(soup):
    rows, seen = [], set()
    photos = None
    for it in soup.select(".product-list-item, .product-item-info"):
        if it.find_parent(class_="product-list-item") is not None and "product-item-info" in _cls(it):
            continue                                # картку вже взяли як .product-list-item
        a = it.select_one("a[href*='/product/']") or it.select_one("a[href]")
        url = urljoin(BRO, a["href"]) if a and a.get("href") else ""
        if url and url in seen:
            continue
        brand = it.select_one(".product-brand")
        pname = it.select_one(".product-name")
        ptype = it.select_one(".product-type")
        parts = [x.get_text(" ", strip=True) for x in (brand, pname) if x]
        name = " ".join(" ".join(parts).split())
        if not name:
            img = it.select_one("img[alt]")
            name = img["alt"].strip() if img else ""
        if not name:
            continue
        seen.add(url)
        sw = it.select_one(".swatch-label") or it.select_one(".swatch")
        vol = " ".join(sw.get_text(" ", strip=True).replace("Вибір", "").split()) if sw else ""
        full = f"{name}, {vol}" if vol and vol.lower() not in name.lower() else name
        if ptype:
            full = f"{name} ({ptype.get_text(' ', strip=True)})" + (f", {vol}" if vol else "")
        old_el = it.select_one(".old-price")
        new_el = it.select_one(".special-price") or it.select_one(".price-format .price") or it.select_one(".price")
        img = it.select_one("picture img") or it.select_one("img")
        image = img_url(img, BRO) or img_url(it.select_one("picture source"), BRO)
        if not image:
            if photos is None:
                photos = brocard_photos(soup)
            image = photos.get(url.split("?")[0].rstrip("/").rsplit("/", 1)[-1], "")
        row = make_row("Брокард", full, url, image,
                       to_float(old_el.get_text(" ", strip=True)) if old_el else None,
                       to_float(new_el.get_text(" ", strip=True)) if new_el else None)
        if ptype:
            row["category"] = ptype.get_text(" ", strip=True)
        rows.append(row)
    return rows


def brocard_promo_photos(html):
    """Фото банерів Brocard у HTML порожні (вставляє JS), але є в стані Apollo: url_key → url картинки."""
    h = html.replace("\\u002F", "/")
    keys, pics = {}, {}
    for m in re.finditer(r'"\$ROOT_QUERY\.(promotionsList\([^)]*\))\.items\.(\d+)":\{"promotion_id".{0,1500}?"url_key":"([^"]+)"', h, re.S):
        keys[(m.group(1), m.group(2))] = m.group(3)
    for m in re.finditer(r'"\$ROOT_QUERY\.(promotionsList\([^)]*\))\.items\.(\d+)\.promo_photo\([^)]*\)":\{"alt":"[^"]*","title":"[^"]*","url":"([^"]+)"', h):
        pics[(m.group(1), m.group(2))] = m.group(3)
    return {keys[k]: v for k, v in pics.items() if k in keys}


def parse_brocard_promos(soup):
    out, seen = [], set()
    photos = brocard_promo_photos(str(soup))
    for it in soup.select(".promotion-item"):
        a = it.select_one("a.promotion-img[href]") or it.select_one("a[href*='/promotion/']")
        if not a:
            continue
        url = urljoin(BRO, a["href"]).split("?")[0]
        if url in seen:
            continue
        seen.add(url)
        content = it.select_one(".promotion-content")
        texts = list(content.stripped_strings) if content else []
        title = texts[0] if texts else urlparse(url).path.rsplit("/", 1)[-1]
        dates = next((t for t in texts[1:] if re.search(r"\d{4}|листопад|жовтн|груд|по\s", t)), "")
        img = a.select_one("img")
        image = img_url(img, BRO) or img_url(a.select_one("source"), BRO)
        if not image or image.rstrip("/") == BRO.rstrip("/") or image.endswith("/ua/promotion"):
            image = photos.get(url.rstrip("/").rsplit("/", 1)[-1], "")
        out.append({"title": title, "url": url, "image": image, "dates": dates})
    return out


# ═════════════════════════ MAKEUP (React, класи з «хвостиками» — шукаємо за початком назви) ═════════════════════════
MKP = "https://makeup.com.ua/"
_ML_RE = re.compile(r"^\s*\d+(?:[.,]\d+)?\s*(ml|мл|g|г|гр|шт|pcs)\s*$", re.I)


def parse_makeup(soup):
    rows, seen = [], set()
    for card in soup.select('[class*="ProductCard__cardContainer"], [class*="ProductCard__card "]'):
        t = card.select_one('a[class*="ProductCard__title"]')
        if not t:
            continue
        url = urljoin(MKP, t.get("href", "")).replace(MKP + "product/", MKP + "ua/product/")    # одна адреса на товар
        if url in seen:
            continue
        seen.add(url)
        title = " ".join(t.get_text(" ", strip=True).split())
        sub = card.select_one('[class*="ProductCard__subTitle"]')
        subt = " ".join(sub.get_text(" ", strip=True).split()) if sub else ""
        vol = next((x.strip() for x in card.stripped_strings if _ML_RE.match(x)), "")
        name = title + (f" — {subt}" if subt and subt.lower() not in title.lower() else "") + (f", {vol}" if vol else "")
        img = card.select_one('img[class*="Image__image"]') or card.select_one("img")
        new_el = card.select_one('[class*="Price__priceCurrent"]')
        old_el = card.select_one('[class*="Price__priceOld"]')
        rows.append(make_row("Мейкап", name, url, img_url(img, MKP) or img_url(card.select_one("source"), MKP),
                             to_float(old_el.get_text(" ", strip=True)) if old_el else None,
                             to_float(new_el.get_text(" ", strip=True)) if new_el else None))
    return rows


def parse_makeup_promos(soup):
    out, seen = [], set()
    for card in soup.select('[class*="ActionCard__card"]'):
        a = card.select_one('a[class*="ActionCard__link"]') or card.select_one("a[href*='/news/']")
        if not a or not a.get("href"):
            continue
        url = urljoin(MKP, a["href"]).split("#")[0]
        if url in seen:
            continue
        seen.add(url)
        img = a.select_one("img")
        title = (a.get("aria-label") or (img.get("alt") if img else "") or "").strip()
        title = re.sub(r"\s*Ціни на сайті вказані.*$", "", title).rstrip(" .") or urlparse(url).path
        desc = card.select_one('[class*="ActionCard__description"]')
        out.append({"title": title, "url": url, "image": img_url(img, MKP) or img_url(a.select_one("source"), MKP),
                    "dates": " ".join(desc.get_text(" ", strip=True).split()) if desc else ""})
    return out


def makeup_pages(soup, url, n_on_page):
    """Пагінація Makeup — кнопки 1…N, а сторінки мають адреси …/offset-36/, …/offset-72/ (36 товарів на сторінці)."""
    nums = [int(b.get_text(strip=True)) for b in soup.find_all(class_=True)
            if "Pagination__page" in b["class"] and b.get_text(strip=True).isdigit()]
    last = max(nums) if nums else 1
    if last <= 1:
        return 1, None
    base, step = None, None
    for a in soup.select("a[href*='offset-']"):
        m = re.search(r"^(.*?/)offset-(\d+)/?", urljoin(MKP, a["href"]))
        txt = a.get_text(strip=True)
        if m and txt.isdigit() and int(txt) > 1:
            base, step = m.group(1), int(m.group(2)) // (int(txt) - 1)
            break
    if base is None:
        u = urlparse(url)
        m = re.search(r"/news/(\d+)", u.path)
        base = f"{MKP}ua/categorys/{m.group(1)}/" if m else url.split("?")[0].split("#")[0].rstrip("/") + "/"
        step = n_on_page or 36
    if "?" in url and "offset-" not in base:            # пошук: ?q=…&offset=N
        return last, lambda p: with_page(url, (p - 1) * step, "offset")
    return last, lambda p: f"{base}offset-{(p - 1) * step}/"


MKP_ACTIONS = MKP + "ua/actions/"
MKP_ACTIONS_STEP = 24                    # 24 акції на сторінці: #offset=24 — 2-га, #offset=264 — 12-та


def _mkp_action_cards(soup):
    """Тільки основна сітка акцій (без каруселі зверху, яка однакова на всіх сторінках)."""
    sec = soup.select_one('[class*="ActionsPage__cards"]')
    return parse_makeup_promos(sec) if sec is not None else []


def _mkp_last(soup):
    nums = [int(b.get_text(strip=True)) for b in soup.find_all(class_=True)
            if "Pagination__page" in b["class"] and b.get_text(strip=True).isdigit()]
    return max(nums) if nums else 1


def makeup_promos_load():
    """Список акцій Makeup з усіх сторінок.
    На сайті сторінки мають вигляд /ua/actions/#offset=24, але «#…» обробляє лише JavaScript у браузері —
    сервер на такий запит віддає першу сторінку. Тому пробуємо кілька способів і беремо той, що дає НОВІ акції:
    /actions/offset-24/  →  /actions/?offset=24  →  справжній браузер з #offset=24 (Playwright)."""
    first = soup_of(MKP_ACTIONS)
    last = _mkp_last(first)
    if last <= 1 and HAS_PW:                    # пагінацію малює JavaScript — дивимось у браузері
        try:
            first = mksoup(rendered_html(MKP_ACTIONS))
            last = _mkp_last(first)
        except Exception:
            pass
    promos = parse_makeup_promos(first)
    seen = {p["url"] for p in promos}
    print(f"[Мейкап] акції: сторінка 1 — {len(promos)}, усього сторінок: {last}")
    if last <= 1:
        return promos

    variants = [
        ("адреса offset-N", lambda off: soup_of(f"{MKP_ACTIONS}offset-{off}/")),
        ("параметр ?offset=N", lambda off: soup_of(f"{MKP_ACTIONS}?offset={off}")),
    ]
    if HAS_PW:
        variants.append(("браузер #offset=N", lambda off: mksoup(rendered_html(f"{MKP_ACTIONS}#offset={off}"))))

    def try_get(fn, off):
        try:
            return _mkp_action_cards(fn(off)) or parse_makeup_promos(fn(off))
        except Exception:
            return []

    # 1) на 2-й сторінці з'ясовуємо, який спосіб працює
    chosen = None
    for vname, fn in variants:
        cards = try_get(fn, MKP_ACTIONS_STEP)
        new = [c for c in cards if c["url"] not in seen]
        if new:
            chosen = (vname, fn)
            promos += new
            seen.update(c["url"] for c in new)
            break
    if not chosen:
        print("[Мейкап] ⚠ не вдалося відкрити 2-гу сторінку акцій"
              + ("" if HAS_PW else " — встанови Playwright, сайт перемикає сторінки через JavaScript"))
        return promos
    print(f"[Мейкап] сторінки акцій вантажу так: {chosen[0]}")

    # 2) решту сторінок — паралельно (браузер — не більше 2 одночасно)
    offs = [(p - 1) * MKP_ACTIONS_STEP for p in range(3, last + 1)]
    with ThreadPoolExecutor(2 if chosen[0].startswith("браузер") else MAX_WORKERS) as ex:
        results = list(ex.map(lambda off: try_get(chosen[1], off), offs))
    for cards in results:
        for c in cards:
            if c["url"] not in seen:
                seen.add(c["url"])
                promos.append(c)
    print(f"[Мейкап] усього акцій: {len(promos)}")
    return promos


def makeup_normalize(url):
    """…/news/120326/#offset=180 → …/categorys/120326/offset-180/ (одна конкретна сторінка)."""
    m = re.search(r"/news/(\d+)/?#offset=(\d+)", url) or re.search(r"/categorys/(\d+)/offset-(\d+)", url)
    if m and int(m.group(2)) > 0:
        return f"{MKP}ua/categorys/{m.group(1)}/offset-{m.group(2)}/", True
    return url.split("#")[0], False


# ═════════════════════════ МАГАЗИНИ ═════════════════════════
STORES = [
    {"key": "atb", "name": "АТБ", "emoji": "🔴", "color": "#e2231a", "host": "atbmarket.com", "ready": True},
    {"key": "silpo", "name": "Сільпо", "emoji": "🟠", "color": "#ff7a00", "host": "silpo.ua", "ready": True},
    {"key": "simi", "name": "Сімі", "emoji": "🟣", "color": "#5b2bd6", "host": "simi.ua", "ready": True},
    {"key": "avrora", "name": "Аврора", "emoji": "🟡", "color": "#e0b000", "host": "avrora.ua", "ready": True},
    {"key": "kopiyochka", "name": "Копійочка", "emoji": "🟤", "color": "#e0531f", "host": "kopiyochka", "ready": True},
    {"key": "eva", "name": "Ева", "emoji": "🟢", "color": "#2e9d4a", "host": "eva.ua", "ready": True},
    {"key": "brocard", "name": "Брокард", "emoji": "🔵", "color": "#1e7f8f", "host": "brocard.ua", "ready": True},
    {"key": "makeup", "name": "Мейкап", "emoji": "⚫️", "color": "#222222", "host": "makeup.com.ua", "ready": True},
    {"key": "jysk", "name": "JYSK", "emoji": "🔷", "color": "#143c8a", "host": "jysk.ua", "ready": True},
    {"key": "sinsay", "name": "Sinsay", "emoji": "⚫️", "color": "#111111", "host": "sinsay.com", "ready": True},
    {"key": "podorozhnyk", "name": "Подорожник", "emoji": "💊", "color": "#009F76", "host": "podorozhnyk.ua", "ready": True},
    {"key": "epicentr", "name": "Епіцентр", "emoji": "🏗", "color": "#0050A0", "host": "epicentrk.ua", "ready": True},
    {"key": "rozetka", "name": "Rozetka", "emoji": "🟢", "color": "#00A046", "host": "rozetka.com.ua", "ready": True},
    {"key": "varus", "name": "Varus", "emoji": "🟠", "color": "#FF6100", "host": "varus.ua", "ready": True},
    {"key": "fora", "name": "Фора", "emoji": "🟢", "color": "#E2001A", "host": "fora.ua", "ready": True},
    {"key": "anc", "name": "АНЦ", "emoji": "💚", "color": "#00A651", "host": "anc.net.ua", "ready": True},
    {"key": "apteka911", "name": "Аптека 9-1-1", "emoji": "❤️", "color": "#E31E24", "host": "apteka911.ua", "ready": True},
    {"key": "apteka3i", "name": "Аптека 3і", "emoji": "💙", "color": "#2B2E83", "host": "3i.ua", "ready": True},
    {"key": "apteka", "name": "Бажаємо здоров'я", "emoji": "💙", "color": "#0A5DB5", "host": "apteka.net.ua", "ready": True},
    {"key": "blyzenko", "name": "Близенько", "emoji": "🥬", "color": "#8FC95C", "host": "blyzenko.ua", "ready": True},
    {"key": "rukavychka", "name": "Рукавичка", "emoji": "🧤", "color": "#F37021", "host": "rukavychka.ua", "ready": True},
    {"key": "auchan", "name": "Ашан", "emoji": "🔴", "color": "#e2001a", "host": "auchan.ua", "ready": True},
]
STORE = {s["key"]: s for s in STORES}
NAME2KEY = {s["name"]: s["key"] for s in STORES}

# ───────────── Сільпо — без HTML і без браузера: напряму через їхній API (JSON) ─────────────
# Ціни й наявність залежать від магазину. Інші ID магазинів — у «Парсінг Сільпо/silpo_api.py» (CITIES_BRANCHES).
SILPO_BRANCH = "1edb735f-9da6-606c-8fe5-51c4e9ef1e54"     # Дніпро, вул. Європейська, 18А
SILPO_API = f"https://sf-ecom-api.silpo.ua/v1/uk/branches/{SILPO_BRANCH}/products"
SILPO_PAGE = 48                                            # товарів за один запит
SILPO_PROMOS = {"cinotyzhyky": "Цінотижики", "cinodidjiky": "Цінодіджики", "znyzhkonyky": "Знижконики",
                "akciyi-vlasnogo-importu": "Власний імпорт", "vlasny-import": "Власний імпорт",
                "melkoopt": "Гуртом дешевше", "harbuzyky": "Гарбузики", "only_online": "Тільки онлайн",
                "kupuy-zaoshchadzhuy": "Купуй та заощаджуй", "pakunok-shkolyara": "Пакунок школяра",
                "dobri-promo": "Добрі промо"}


def silpo_url(**q):
    q = dict({"limit": SILPO_PAGE, "offset": 0, "sortBy": "popularity", "sortDirection": "desc"}, **q)
    return SILPO_API + "?" + urlencode(q)


def silpo_json(url):
    hdr = {"Accept": "application/json", "Origin": "https://silpo.ua", "Referer": "https://silpo.ua/"}
    last = None
    for bi in range(len(BACKENDS)):
        for i in range(2):
            try:
                r = _session(bi).get(url, timeout=25, headers=hdr)
                if r.status_code == 200:
                    return r.json()
                last = f"HTTP {r.status_code}"
                if r.status_code in (401, 403, 429, 503):
                    break
            except Exception as e:
                last = str(e)[:200]
            time.sleep(1 + i)
    raise RuntimeError(f"Сільпо API не відповідає: {last}")


def silpo_promo_name(pr):
    if not isinstance(pr, dict):
        return ""
    return SILPO_PROMOS.get(pr.get("id")) or pr.get("title") or pr.get("name") or ""


def silpo_rows(data):
    rows = []
    for it in data.get("items") or []:
        title = (it.get("title") or "").strip()
        if not title:
            continue
        price, old = it.get("price"), it.get("oldPrice")
        slug, icon = it.get("slug") or "", it.get("icon")
        ratio = (it.get("displayRatio") or "").strip()
        r = make_row("Сільпо", title, f"https://silpo.ua/product/{slug}" if slug else "",
                     f"https://images.silpo.ua/products/300x300/webp/{icon}" if icon else "",
                     float(old) if old else None, float(price) if price is not None else None,
                     price_unit="кг" if (it.get("ratio") or "") == "кг" else "шт")
        if ratio and r["volume"] in ("1 шт", "1 кг"):          # вага/об'єм з окремого поля API
            vol, base, label = parse_volume(f"{title} {ratio}")
            r.update(volume=vol, unit_price=price_per_unit(r["new_price"], base), unit_label=label)
        names = []
        for pr in it.get("promotions") or []:
            n = silpo_promo_name(pr)
            if n and n not in names:
                names.append(n)
        r["promo"] = ", ".join(names)
        rows.append(r)
    return rows


def silpo_api_page(url):
    """-> (дані, товари). Для fetch_listing: url уже з потрібним offset."""
    data = silpo_json(url)
    return data, silpo_rows(data)


def silpo_pages(data, url, n_on_page):
    total = data.get("total") or 0
    q = dict(parse_qsl(urlparse(url).query))
    lim = int(q.get("limit") or SILPO_PAGE)
    last = max(1, -(-int(total) // lim))
    return last, lambda p: with_page(url, (p - 1) * lim, "offset")


def silpo_normalize(url):
    """Посилання з сайту silpo.ua (пошук) → запит до API."""
    u = urlparse(url)
    if "sf-ecom-api" in u.netloc:
        return url, False
    q = dict(parse_qsl(u.query))
    text = q.get("find") or q.get("search") or q.get("q") or q.get("query")
    if text:
        return silpo_url(search=text), False
    return silpo_url(mustHavePromotion="true"), False


# ───────────── JYSK (jysk.ua) ─────────────
JYSK = "https://jysk.ua"
_jysk_pg = {}                # як сайт рахує сторінки: {"base": 0 або 1}


def parse_jysk(soup):
    rows, seen = [], set()
    txt = soup.get_text(" ", strip=True)[:6000].upper()
    if "НЕ ЗНАЙШЛИ РЕЗУЛЬТАТІВ" in txt or "НЕ ЗНАЙДЕНО РЕЗУЛЬТАТІВ" in txt:
        return []                                   # нічого не знайдено — «Рекомендовано» й «Нещодавно переглянуто» не беремо
    scope = soup.select_one(".tabbed-search__content") or soup
    for it in scope.select("[data-search-product-id], .product-card-wrapper, .product-teaser"):
        if it.find_parent(class_=re.compile(r"recently-viewed|carousel|recommend", re.I)) is not None:
            continue
        if it.find_parent(attrs={"data-search-product-id": True}) is not None and not it.has_attr("data-search-product-id"):
            continue                                # уже взяли зовнішню картку
        body = it.select_one(".product-teaser-body a[href]") or it.select_one("a[href]")
        url = urljoin(JYSK, body["href"].split("#")[0]) if body and body.get("href") else ""
        if not url or url in seen:
            continue
        ser = it.select_one(".product-teaser-title__series")
        nm = it.select_one(".product-teaser-title__name") or it.select_one(".product-teaser-title")
        parts = [x.get_text(" ", strip=True) for x in (ser, nm) if x]
        name = " ".join(" ".join(parts).split())
        if ser and nm and ser.get_text(strip=True).lower() in nm.get_text(" ", strip=True).lower():
            name = " ".join(nm.get_text(" ", strip=True).split())     # серія вже є в назві
        if not name:
            continue
        seen.add(url)
        new_el = it.select_one(".discountprice .product-price-value") or it.select_one(".product-price-value")
        old_el = it.select_one(".price-before") or it.select_one(".beforeprice") or it.select_one("[class*='before']")
        unit = it.select_one(".product-price-unit")
        img = it.select_one(".product-teaser-header img") or it.select_one("img")
        sticker = it.select_one(".w3-product-sticker")
        row = make_row("JYSK", name, url, img_url(img, JYSK),
                       to_float(old_el.get_text(" ", strip=True)) if old_el else None,
                       to_float(new_el.get_text(" ", strip=True)) if new_el else None,
                       discount_in(sticker.get_text(" ", strip=True)) if sticker else None,
                       price_unit="шт" if not unit or "шт" in unit.get_text() else unit.get_text(strip=True).strip("/ "))
        rows.append(row)
    return rows


def jysk_pages(soup, url, n_on_page):
    """Пагінація на JYSK — кнопки «Сторінка N». Яке число в ?page= — з нуля чи з одиниці — перевіряємо один раз."""
    nums = [1]
    for a in soup.select("[aria-label^='Сторінка'], .pagination .page-link"):
        m = re.search(r"(\d+)", a.get("aria-label", "") or a.get_text(" ", strip=True))
        if m:
            nums.append(int(m.group(1)))
    last = max(nums)
    if last <= 1:
        return 1, None
    if "base" not in _jysk_pg:
        first = {r["url"] for r in parse_jysk(soup)}
        for base in (0, 1):                          # ?page=1 — це друга сторінка (з нуля) чи перша?
            try:
                rows = parse_jysk(soup_of(with_page(url, 2 - base, "page")))
            except Exception:
                rows = []
            if rows and {r["url"] for r in rows} != first:
                _jysk_pg["base"] = base
                break
        else:
            _jysk_pg["base"] = 0
    base = _jysk_pg["base"]
    return last, (lambda p: with_page(url, p - 1 + base, "page"))


# як завантажувати товари кожного магазину:
#   param  — як називається номер сторінки в адресі (?page=N, у Еви ?p=N)
#   pager  — де шукати посилання пагінації
#   more   — кнопка «Завантажити ще» замість сторінок (натискаємо її у браузері)
#   search — адреса пошуку на сайті

# ═════════════════════════ АШАН (express.auchan.ua) — товари є прямо в HTML ═════════════════════════
AUCHAN = "https://express.auchan.ua/"


def parse_auchan(soup):
    """Картки акцій і пошуку: ціна-факт «priceFormatter» (9 ,90) або «176,90 грн», стара — *_price_value_old."""
    out, seen = [], set()
    for actual in soup.select("[class*='price_value_actual']"):
        card = actual
        for _ in range(9):
            card = card.parent
            if card is None or (card.select_one("img") and card.select_one("a[href]")):
                break
        if card is None:
            continue
        a = card.select_one("a[class*='data__name']") or card.select_one("a[title]") or card.select_one("a[href]")
        if not a:
            continue
        url = urljoin(AUCHAN, a.get("href", ""))
        if url in seen:
            continue
        seen.add(url)
        for x in a.select("[class*='promotion']"):
            x.decompose()
        name = " ".join(a.get_text(" ", strip=True).split()) or a.get("title", "")
        num = lambda el: to_float(re.sub(r"[^\d,.\s]", " ", "".join(
            t for t in el.find_all(string=True, recursive=True)
            if not (t.parent and "currency" in " ".join(t.parent.get("class", []))))).strip()) if el else None
        new = num(actual)
        old_el = card.select_one("[class*='price_value_old']")
        old = num(old_el)
        unit = ""
        cur = actual.select_one("[class*='currency']")
        if cur and "/" in cur.get_text():
            unit = "за " + cur.get_text(" ", strip=True).split("/", 1)[1].strip()
        disc_el = card.select_one("[class*='discount']") or card.select_one("[class*='percent']")
        disc = int(to_float(disc_el.get_text()) or 0) if disc_el else None
        img = (card.select_one("img[src*='/catalog/product/']") or card.select_one("img[alt]:not([src*='Logo'])")
               or card.select_one("img"))
        if not name or not new:
            continue
        row = make_row("Ашан", name, url, img_url(img, AUCHAN) if img else "",
                       old if old and old > new else None, new, disc or None)
        out.append(row)
    return out


def parse_auchan_promos(soup):
    out = []
    for li in soup.select("li[class*='_promo']"):
        a = li.select_one("a[href*='/promotion/']")
        if not a or "Завершена" in li.get_text(" "):
            continue
        img = li.select_one("img")
        t = li.select_one("[class*='promo_title']")
        out.append({"title": (t.get_text(" ", strip=True) if t else (img.get("alt") if img else "")) or "Акція Ашан",
                    "url": urljoin(AUCHAN, a["href"]), "image": img_url(img, AUCHAN) if img else ""})
    return out


AUCHAN_MAX_PAGES = 200        # найбільша акція зараз має 175 сторінок по 24 товари
AUCHAN_PAUSE = 1800           # скільки секунд не питати наступні сторінки після відмови сайту
_auc_block = [0.0]
_AUC_PG = re.compile(r"/l/page-\d+")


def _auchan_last(soup):
    """Найбільший номер серед видимих кнопок сторінок («Вперед» і «Назад» не рахуємо)."""
    return max([int(t) for a in soup.select("a[href*='/l/page-']")
                for t in [a.get_text(strip=True)] if t.isdigit()] or [1])


_AUC_CAT = re.compile(r'"include_in_menu":1,"name":"(?:[^"\\]|\\.)*","position":\d+,"path":"([\d/]+)","url_key":"[^"]*","url_path":"([^"]+)"')


def auchan_categories():
    """Перші сторінки найдрібніших категорій: товари зі знижкою Ашан ставить у них першими, по 24 на сторінці.
    Дерево категорій лежить у даних кожної сторінки сайту."""
    tree = dict(_AUC_CAT.findall(get_html(AUCHAN + "promotions/").replace('\\"', '"')))
    parents = {p.rsplit("/", 1)[0] for p in tree}
    return list(dict.fromkeys(f"{AUCHAN}{u}/" for p, u in tree.items() if p not in parents))


def auchan_pages(first, url, n1):
    """Сторінки у вигляді …/l/page-5/. Видно лише 5 сусідніх номерів, тому справжню останню сторінку
    питаємо в сайту: на адресі далеко за кінцем списку він показує останні номери."""
    base = re.sub(r"/l/page-\d+/?$", "", url.split("?")[0].rstrip("/"))
    page_url = lambda p: f"{base}/l/page-{p}/" if p > 1 else base + "/"
    last = _auchan_last(first)
    if last > 1:
        try:
            last = max(last, _auchan_last(soup_of(page_url(999))))
        except RuntimeError:
            if time.time() - _auc_block[0] < AUCHAN_PAUSE:      # далі першої сторінки сайт не пускає: не гаємо час на відмови
                last = 1
    return min(last, AUCHAN_MAX_PAGES), page_url


# ═════════════════════════ SINSAY — через їхній API (розпродаж) і Algolia (пошук) ═════════════════════════
SINSAY = "https://www.sinsay.com/ua/uk/"
SIN_SALE_API = ("https://arch.sinsay.com/api/1045/category/66595/productsWithoutFilters?"
                "filters[sortBy]=3&dsVersion=spv_v1.0.1-white&flags[MappedSizes]=1&offset=0&pageSize=50")
SIN_PAGE = 50
_sin_algolia = {"t": 0, "cfg": ("4DBLBFMEJV", "566e6cfa36d8f8ff321859922732bbd3", "PRODUCT_SIN_UA_UK")}


def sinsay_algolia():
    """Публічний пошуковий ключ Algolia, який Sinsay сам віддає браузеру на головній (оновлюємо раз на 6 год)."""
    if time.time() - _sin_algolia["t"] > 6 * 3600:
        _sin_algolia["t"] = time.time()
        try:
            h = get_html(SINSAY)
            m = [re.search(p + r"\s*:\s*['\"](\w+)['\"]", h) for p in ("applicationId", "searchApiKey", "productPrimaryIndex")]
            if all(m):
                _sin_algolia["cfg"] = tuple(x.group(1) for x in m)
        except Exception:
            pass
    return _sin_algolia["cfg"]


def _first_url(o):
    if isinstance(o, str):
        return o if o.startswith("http") else ""
    if isinstance(o, dict):
        for k in ("medium", "original", "front", "url", "small"):
            if k in o:
                u = _first_url(o[k])
                if u:
                    return u
        o = list(o.values())
    if isinstance(o, list):
        for x in o:
            u = _first_url(x)
            if u:
                return u
    return ""


def sinsay_row(p):
    new = to_float(p.get("final_price") or p.get("mobile_final_price"))
    old = to_float(p.get("price") or p.get("regular_price") or p.get("mobile_regular_price"))
    img = _first_url(p.get("img") or p.get("images") or p.get("photos") or p.get("gallery"))
    return make_row("Sinsay", str(p.get("name") or ""), p.get("url") or "", img,
                    old if old and new and old > new else None, new, None)


def sinsay_api_page(url):
    """url: адреса API розпродажу (з offset) або сторінка пошуку …/?query=…&p=N."""
    q = dict(parse_qsl(urlparse(url).query))
    if "query" in q:                                      # пошук через Algolia
        app, key, index = sinsay_algolia()
        r = requests.post(f"https://{app.lower()}-dsn.algolia.net/1/indexes/{index}/query", timeout=25,
                          headers={"x-algolia-application-id": app, "x-algolia-api-key": key, "Content-Type": "application/json"},
                          data=json.dumps({"query": q["query"].replace("-", " "), "hitsPerPage": SIN_PAGE, "page": int(q.get("p", 1)) - 1}))
        r.raise_for_status()
        d = r.json()
        return {"total": d.get("nbHits") or 0, "pages": d.get("nbPages") or 1}, [x for x in map(sinsay_row, d.get("hits") or []) if x["name"] and x["new_price"]]
    d = json.loads(get_html(url))
    return {"total": d.get("productsTotalAmount") or 0}, [x for x in map(sinsay_row, d.get("products") or []) if x["name"] and x["new_price"]]


def sinsay_pages(data, url, n1):
    if "query=" in url:
        return max(1, int(data.get("pages") or 1)), (lambda p: with_page(url, p, "p"))
    last = max(1, -(-int(data.get("total") or 0) // SIN_PAGE))
    return last, (lambda p: with_page(url, (p - 1) * SIN_PAGE, "offset"))


# ═════════════════════════ ПОДОРОЖНИК — сайт на Next.js, товари беремо з JSON у сторінці (__NEXT_DATA__) ═════════════════════════
POD = "https://podorozhnyk.ua/"


def pod_data(html):
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html if isinstance(html, str) else str(html), re.S)
    if not m:
        raise RuntimeError("Подорожник: на сторінці немає даних __NEXT_DATA__")
    return (json.loads(m.group(1)).get("props") or {}).get("pageProps") or {}


def pod_row(it):
    pr = it.get("price") or {}
    new, old = to_float(pr.get("current")), to_float(pr.get("old"))
    disc = (it.get("sale") or {}).get("percent")
    pv = it.get("preview") or {}
    pv = pv.get("src") if isinstance(pv.get("src"), dict) else pv
    row = make_row("Подорожник", " ".join(str(it.get("name") or "").split()), urljoin(POD, it.get("url") or ""),
                   pv.get("medium") or pv.get("large") or pv.get("original") or "", old, new, int(disc) if disc else None)
    cat = it.get("category") or {}
    row["category"], row["category_url"] = cat.get("name") or "", urljoin(POD, cat.get("url") or "") if cat.get("url") else ""
    return row


def pod_api_page(url):
    """Сторінка акції (/promo/<акція>/page-N/) або пошуку (/search/?query=…&page=N) → товари."""
    d = pod_data(get_html(url)).get("initialData") or {}
    if "search" in d:
        sd = d["search"] or {}
        items, pg = sd.get("searchItems") or [], sd.get("paginationData") or {}
        info = {"total": pg.get("total") or len(items), "pages": pg.get("totalPages") or 1}
    else:
        pd = d.get("products") or {}
        items = pd.get("items") or []
        per = pd.get("itemsPerPage") or 60
        info = {"total": pd.get("count") or len(items), "pages": max(1, -(-int(pd.get("count") or 0) // per))}
    return info, [r for r in map(pod_row, items) if r["name"] and r["new_price"]]


def pod_pages(data, url, n1):
    last = max(1, int(data.get("pages") or 1))
    if "/search/" in url:
        return last, (lambda p: with_page(url, p, "page"))
    base = re.sub(r"page-\d+/?$", "", url.split("?")[0]).rstrip("/") + "/"
    return last, (lambda p, base=base: base if p == 1 else f"{base}page-{p}/")


def pod_promo_sort(promos):
    """Спершу акції з найменшою кількістю товарів (1 сторінка, 2, …) — великі (кешбек на тисячі товарів) в кінці."""
    def cnt(p):
        try:
            return int(pod_api_page(p["url"])[0].get("total") or 0)
        except Exception:
            return 10 ** 9
    with ThreadPoolExecutor(6) as ex:
        counts = list(ex.map(cnt, promos))
    for p, n in zip(promos, counts):
        if n < 10 ** 9:
            p["count"] = n
    return [p for _, p in sorted(zip(counts, promos), key=lambda x: x[0])]


def parse_pod_promos(soup):
    """Список акцій із JSON сторінки /promo/ — лише ті, що ще діють."""
    pp = pod_data(str(soup))
    now = datetime.now().astimezone()
    out = []
    for it in ((pp.get("initialData") or {}).get("promotions") or {}).get("items") or []:
        exp = it.get("expiresAt")
        try:
            if exp and datetime.fromisoformat(exp) < now:
                continue
        except ValueError:
            pass
        if it.get("active") is False or not it.get("url"):
            continue
        src = ((it.get("image") or {}).get("src") or {})
        out.append({"title": " ".join(str(it.get("name") or "").split()) or "Акція Подорожника",
                    "url": urljoin(POD, it["url"]), "image": src.get("large") or src.get("medium") or ""})
    return out


# ═════════════════════════ РУКАВИЧКА (market.rukavychka.ua, OpenCart) ═════════════════════════
RUK = "https://market.rukavychka.ua/"


def parse_ruk(soup):
    out, seen = [], set()
    for it in soup.select(".product-layout .fm-module-item, .fm-module-item"):
        cls = " ".join(it.get("class", []))
        if "fm-no-stock" in cls or it.select_one("[class*='stickers_sold']"):
            continue                                    # «Товар в дорозі» — немає в наявності
        a = it.select_one(".fm-module-title a[href]") or it.select_one("a[href]")
        if not a:
            continue
        url = urljoin(RUK, a["href"])
        if url in seen:
            continue
        seen.add(url)
        name = " ".join(a.get_text(" ", strip=True).split()) or (it.select_one("img") or {}).get("alt", "")
        new_el = it.select_one(".fm-module-price-new") or it.select_one(".fm-module-price-bottom span")
        old_el = it.select_one(".fm-module-price-old")
        new, old = to_float(new_el.get_text(" ", strip=True)) if new_el else None, to_float(old_el.get_text(" ", strip=True)) if old_el else None
        disc_el = it.select_one(".fm-module-sticker-discount")
        img = it.select_one(".fm-module-img img") or it.select_one("img")
        if not name or not (new or old):
            continue
        out.append(make_row("Рукавичка", name, url, img_url(img, RUK) if img else "", old if old and new and old > new else None,
                            new or old, discount_in(disc_el.get_text(" ", strip=True)) if disc_el else None))
    return out



def ruk_pages(first, url, n1):
    """Сторінок до 53, але з ~30-ї лишаються тільки «Товар в дорозі». Шукаємо (діленням навпіл) останню сторінку,
    де ще є товари в наявності, — далі не ходимо."""
    nums = [int(m.group(1)) for a in first.select(".pagination a[href]") for m in [re.search(r"[?&]page=(\d+)", a.get("href", ""))] if m]
    last = max(nums) if nums else 1
    purl = lambda p: with_page(url, p, "page")

    def in_stock(p):
        try:
            sp = mksoup(get_html(purl(p)))
        except Exception:
            return True
        items = sp.select(".fm-module-item")
        return bool(items) and any("fm-no-stock" not in " ".join(i.get("class", [])) for i in items)
    if last > 3 and not in_stock(last):
        lo, hi = 1, last                    # lo — точно є в наявності, hi — точно немає
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if in_stock(mid):
                lo = mid
            else:
                hi = mid
        last = lo
    return last, purl



# ═════════════════════════ VARUS (varus.ua — Vue Storefront: товари з /api/catalog, пошук через multisearch.io) ═════════════════════════
VRS = "https://varus.ua/"
VRS_INC = "name,sku,url_key,category,fv_image_timestamp,sqpp_data_region_default,weight,volume"
VRS_PER = 40
VRS_MS = {"id": "12138", "key": "177bd4f7593c0ab03369b1890606a63a"}     # публічний ключ пошуку з сайту Varus


def vrs_catalog(filters, frm=0, size=VRS_PER):
    req = {"_availableFilters": [], "_appliedSort": [], "_searchText": "",
           "_appliedFilters": [{"attribute": "visibility", "value": {"in": [2, 4]}, "scope": "default"},
                               {"attribute": "status", "value": {"in": [0, 1]}, "scope": "default"}] + filters}
    q = {"_source_exclude": "", "_source_include": VRS_INC, "from": frm,
         "request": json.dumps(req, ensure_ascii=False, separators=(",", ":")), "request_format": "search-query",
         "response_format": "compact", "shop_id": 3, "size": size, "sort": ""}
    r = requests.get(VRS + "api/catalog/vue_storefront_catalog_2/product_v2/_search?" + urlencode(q), timeout=30,
                     headers={**HEADERS, "Accept": "application/json", "Referer": VRS})
    r.raise_for_status()
    return r.json()


def vrs_row(h):
    sq = h.get("sqpp_data_region_default") or {}
    price, sp = to_float(sq.get("price")), to_float(sq.get("special_price"))
    new = sp if sp and (not price or sp < price) else price
    cats = [c for c in (h.get("category") or []) if c.get("is_product_category") and (c.get("level") or 0) > 1]
    row = make_row("Varus", " ".join(str(h.get("name") or "").split()), VRS + (h.get("url_key") or ""),
                   f"{VRS}img/product/414/414/{h.get('sku')}" + (f"?t={h['fv_image_timestamp']}" if h.get("fv_image_timestamp") else ""),
                   price if new and price and new < price else None, new, sq.get("special_price_discount") or None)
    if cats:
        cats.sort(key=lambda c: c.get("level") or 0)
        row["category"] = cats[0].get("name") or ""
        row["subcategory"] = cats[-1].get("name") or ""
    if sq.get("special_price_to_date"):
        row["until"] = sq["special_price_to_date"]
    return row


def vrs_state(html):
    i = html.find("window.__INITIAL_STATE__=")
    if i < 0:
        return {}
    try:
        return json.JSONDecoder().raw_decode(html, i + len("window.__INITIAL_STATE__="))[0]
    except ValueError:
        return {}


def vrs_walk(o, hit):
    if isinstance(o, dict):
        if hit(o):
            yield o
        for v in o.values():
            yield from vrs_walk(v, hit)
    elif isinstance(o, list):
        for v in o:
            yield from vrs_walk(v, hit)


def vrs_promo_id(slug):
    st = vrs_state(get_html(f"{VRS}promotion/{slug}"))
    for o in vrs_walk(st, lambda d: d.get("slug") == slug and "is_salesrule_based" in d):
        return o.get("id")
    return None


def vrs_api_page(url):
    """/promotion/<slug>?_pid=198 — товари акції; /search?q=… — пошук. Сторінка — параметр _p (з 1)."""
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    p = max(1, int(q.get("_p") or 1))
    if u.path.rstrip("/").endswith("/search"):
        text = q.get("q") or ""
        ms = requests.get("https://api.multisearch.io/", timeout=20, headers={**HEADERS, "Accept": "application/json", "Referer": VRS},
                          params={"id": VRS_MS["id"], "query": text, "uid": "guest", "lang": "uk", "tags": 1, "key": VRS_MS["key"],
                                  "location": "default", "limit": VRS_PER, "offset": (p - 1) * VRS_PER, "categories": 0,
                                  "fields": "id", "sort": "relevance", "filters": "{}"}).json()
        ids = [str(x.get("id")) for x in ((ms.get("results") or {}).get("items") or []) if x.get("id")]
        total = int(ms.get("total") or len(ids))
        hits = vrs_catalog([{"attribute": "id", "value": {"in": ids}, "scope": "default"}], 0, len(ids) or 1).get("hits") if ids else []
        order = {k: i for i, k in enumerate(ids)}
        hits = sorted(hits or [], key=lambda h: order.get(str(h.get("id")), 999))
    else:
        slug = u.path.rstrip("/").rsplit("/", 1)[-1]
        pid = q.get("_pid") or vrs_promo_id(slug)
        if not pid:
            return {"total": 0, "pages": 1}, []
        d = vrs_catalog([{"attribute": "promotion_page_id", "value": {"eq": int(pid)}, "scope": "default"},
                         {"attribute": "markdown_id", "value": {"nin": None}, "scope": "default"}], (p - 1) * VRS_PER)
        hits, total = d.get("hits") or [], int(((d.get("total") or {}).get("value")) or 0)
    rows = [r for r in map(vrs_row, hits) if r["name"] and r["new_price"]]
    return {"total": total, "pages": max(1, -(-total // VRS_PER))}, rows


def parse_vrs_promos(soup):
    """Список акцій зі стану сторінки /promotion (там є id, назва, банер і дати)."""
    out, seen = [], set()
    today = datetime.now().strftime("%Y-%m-%d")
    for o in vrs_walk(vrs_state(str(soup)), lambda d: "is_salesrule_based" in d and d.get("slug")):
        if str(o.get("is_active", "1")) != "1" or o["slug"] in seen or (o.get("date_to") and str(o["date_to"])[:10] < today):
            continue
        seen.add(o["slug"])
        img = o.get("desktop_image") or o.get("mobile_image") or ""
        out.append({"title": " ".join(str(o.get("name") or "").split()) or "Акція Varus",
                    "url": f"{VRS}promotion/{o['slug']}?_pid={o.get('id')}",
                    "image": f"{VRS}img/media/584/250{img}" if img.startswith("/") else img,
                    "count": None if o.get("has_products") else 0})
    return [x for x in out if x.get("count") != 0]


# ═════════════════════════ ФОРА (fora.ua — та сама група, що Сільпо; API api.catalog.ecom.fora.ua) ═════════════════════════
FORA = "https://fora.ua/"
FORA_API = "https://api.catalog.ecom.fora.ua/api/2.0/exec/EcomCatalogGlobal"
FORA_BASE = {"merchantId": 2, "deliveryType": 2, "filialId": 3805, "businessId": 1}
FORA_PER = 30


def fora_call(method, data):
    r = requests.post(FORA_API, json={"method": method, "data": data}, timeout=30,
                      headers={**HEADERS, "Accept": "application/json", "Origin": FORA.rstrip("/"), "Referer": FORA})
    r.raise_for_status()
    return r.json()


def fora_row(it):
    cats = it.get("categories") or []
    row = make_row("Фора", " ".join(str(it.get("name") or "").split()), FORA + "product/" + (it.get("slug") or str(it.get("id") or "")),
                   it.get("mainImage") or "", to_float(it.get("oldPrice")), to_float(it.get("price")))
    if it.get("promoTitle"):
        row["promo"] = it["promoTitle"]
    ratio = str(it.get("unit") or "").strip()
    if ratio and row["volume"] == "1 шт":                  # вага/об'єм з окремого поля API, як у Сільпо
        vol, base, label = parse_volume(f"{row['name']} {ratio}", "кг" if ratio == "кг" else "шт")
        row.update(volume=vol, unit_price=price_per_unit(row["new_price"], base), unit_label=label)
    if cats:
        row["category"] = cats[0].get("name") or ""
        row["subcategory"] = cats[-1].get("name") or ""
    if it.get("priceStopAfter"):
        row["until"] = it["priceStopAfter"]
    return row


def fora_api_page(url):
    """/offers/<id> — товари акції; /search/all?find=… — пошук; інакше всі акційні. Сторінка — _p (з 1)."""
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    p = max(1, int(q.get("_p") or 1))
    data = {**FORA_BASE, "From": (p - 1) * FORA_PER + 1, "To": p * FORA_PER, "RangeFilters": {}, "MultiFilters": {},
            "UniversalFilters": [], "CategoryFilter": [], "Promos": []}
    if q.get("find"):
        data["customFilter"] = q["find"]
    else:
        data["onlyPromo"] = True
        m = re.search(r"/offers/([^/?#]+)", u.path)
        if m:
            data["Promos"] = [m.group(1)]
    d = fora_call("GetSimpleCatalogItems", data)
    total = int(d.get("itemsCount") or 0)
    rows = [r for r in map(fora_row, d.get("items") or []) if r["name"] and r["new_price"]]
    return {"total": total, "pages": max(1, -(-total // FORA_PER))}, rows


def fora_promos():
    """Акції Фори з фільтра «Акції» — від найменших до найбільших."""
    d = fora_call("GetFilters", {**FORA_BASE, "From": 1, "slug": "", "To": 30, "onlyPromo": True, "RangeFilters": {},
                                 "MultiFilters": {}, "UniversalFilters": [], "CategoryFilter": [], "PromoFilter": []})
    items = []
    for f in d.get("filters") or []:
        if f.get("typeId") == 4:
            items = (f.get("props") or {}).get("items") or []
    items = [x for x in items if x.get("id") and (x.get("itemsCount") or 0) > 0]
    items.sort(key=lambda x: x.get("itemsCount") or 0)
    return [{"title": " ".join(str(x.get("name") or "").split()), "url": f"{FORA}offers/{x['id']}", "image": "",
             "count": x.get("itemsCount")} for x in items]


# ═════════════════════════ АНЦ (anc.net.ua — Nuxt: товари в __NUXT_DATA__ сторінки) ═════════════════════════
ANC = "https://anc.net.ua/"
_NUXT_WRAP = {"ShallowReactive", "Reactive", "Ref", "ShallowRef", "EmptyRef", "EmptyShallowRef", "NuxtError"}


def nuxt_data(html):
    m = re.search(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return {}
    arr = json.loads(m.group(1))
    memo = {}

    def res(i):
        if not isinstance(i, int) or isinstance(i, bool):
            return i
        if i < 0 or i >= len(arr):
            return None
        if i in memo:
            return memo[i]
        v = arr[i]
        if isinstance(v, list):
            if v and isinstance(v[0], str) and v[0] in _NUXT_WRAP:
                memo[i] = res(v[1]) if len(v) > 1 else None
                return memo[i]
            if v and v[0] in ("Set", "Map", "Date", "BigInt", "RegExp"):
                memo[i] = v
                return v
            out = []
            memo[i] = out
            out.extend(res(x) for x in v)
            return out
        if isinstance(v, dict):
            out = {}
            memo[i] = out
            for k, x in v.items():
                out[k] = res(x)
            return out
        memo[i] = v
        return v
    return res(0) or {}


def anc_row(it):
    price = to_float(it.get("price"))
    d = ((it.get("promotion") or {}).get("discount")) or 0
    cands = [x for x in (price * (100 - d) / 100 if price and d else None, to_float(it.get("pharmacyMinPrice"))) if x]
    new = round(min(cands), 2) if d and cands else price
    pic = it.get("picture") or ""
    if pic and not re.search(r"\.(webp|jpe?g|png|gif)(\?|$)", pic, re.I):
        pic += ".webp"                                  # сайт додає .webp сам; без нього картинка не віддається
    return make_row("АНЦ", " ".join(str(it.get("name") or "").split()), ANC + "item/" + (it.get("link") or ""),
                    pic, price if new and price and new < price else None, new)


def anc_api_page(url):
    """/discounts/<акція> або /search/<запит>; сторінка _p (з 1) → /page-N."""
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    p = max(1, int(q.get("_p") or 1))
    path = re.sub(r"/page-\d+/?$", "", u.path.rstrip("/"))
    def load(pth):
        data = (nuxt_data(get_html(ANC.rstrip("/") + pth + ("" if p == 1 else f"/page-{p}"))).get("data") or {})
        return next((v for v in data.values() if isinstance(v, dict) and "products" in v), {})
    block = load(path)
    if not (block.get("products") or []) and path.startswith("/search/"):
        # пошук АНЦ на бренд / групу препаратів одразу перекидає на /product/<бренд> (напр. «метіда»)
        rb, rc = block.get("redirectToBrand"), block.get("redirectToCategory")
        alt = f"/product/{rb}" if isinstance(rb, str) and rb else (rc if isinstance(rc, str) and rc.startswith("/") else None)
        if alt:
            path = alt.rstrip("/")
            block = load(path)
    total = int(block.get("total") or block.get("products_total") or 0)
    per = int(block.get("page_size") or 0) or max(15, len(block.get("products") or []))
    rows = [r for r in map(anc_row, block.get("products") or []) if r["name"] and r["new_price"]]
    title = block.get("name") if "/discounts/" in path else None
    if title and "/discounts/" in path:
        for r in rows:
            r["promo"] = title
    return {"total": total or len(rows), "pages": max(1, -(-total // per)) if total else 1}, rows


def parse_anc_promos(soup):
    out, seen = [], set()
    for a in soup.select('a[href^="/discounts/"]'):
        img = a.select_one("img")
        href = a.get("href", "")
        if not img or href in seen or "page-" in href:
            continue
        seen.add(href)
        t = a.select_one(".text-size-16") or a
        out.append({"title": a.get("alt") or " ".join(t.get_text(" ", strip=True).split())[:80] or "Акція АНЦ",
                    "url": urljoin(ANC, href), "image": img_url(img, ANC)})
    return out


# ═════════════════════════ АПТЕКА 9-1-1 (apteka911.ua — звичайний HTML) ═════════════════════════
A911 = "https://apteka911.ua/"


def parse_911(soup):
    out, seen = [], set()
    for it in soup.select(".b-prod__tile, .block-prod-full"):
        a = it.select_one(".prod__header a[href]") or it.select_one("a[href*='-p']")
        if not a:
            continue
        url = urljoin(A911, a["href"]).split("#")[0]
        if url in seen:
            continue
        seen.add(url)
        new_el, old_el = it.select_one(".price-new"), it.select_one(".price-old")
        disc = it.select_one(".g-tag-sales b, .g-tag-sales")
        img = it.select_one(".b-prod__thumb img") or it.select_one("img")
        meta = it.select_one("meta[itemprop=contentUrl]")
        lazy = re.search(r"https?://\S+?\.(?:jpe?g|png|webp)", (img.get("v-img-lazy-load") or "") if img else "")
        image = (meta.get("content") if meta and meta.get("content") else "") or (lazy.group(0) if lazy else "") or (img_url(img, A911) if img else "")
        if "noPhoto" in image:
            image = ""
        name = " ".join(a.get_text(" ", strip=True).split())
        new = to_float(new_el.get_text(" ", strip=True)) if new_el else None
        if not name or not new:
            continue
        out.append(make_row("Аптека 9-1-1", name, url, image,
                            to_float(old_el.get_text(" ", strip=True)) if old_el else None, new,
                            discount_in(disc.get_text(" ", strip=True)) if disc else None))
    return out


def _911_page(url, p):
    base = re.sub(r"/page=\d+$", "", url.split("?")[0].rstrip("/"))
    return base if p <= 1 else f"{base}/page={p}"


def pages_911(soup, url, n1):
    """9-1-1 показує по 50 товарів, далі — «/page=N» (кнопки сторінок малює JavaScript). Рахуємо, поки йдуть нові товари."""
    if n1 < 40 or "/search" in url:
        return (1, lambda p: url)
    prev = {r["url"] for r in parse_911(soup)}
    last = 1
    for p in range(2, 41):
        u = _911_page(url, p)
        try:
            html = get_html(u)
        except Exception:
            break
        cur = {r["url"] for r in parse_911(mksoup(html))}
        if not cur or cur <= prev:
            break
        _HCACHE[u] = (time.time(), html)
        last, prev = p, cur
        if len(cur) < 40:
            break
    return (last, lambda p: _911_page(url, p))


def parse_911_promos(soup):
    out, seen = [], set()
    for it in soup.select(".actions-list__item"):
        a = it.select_one("a[href]")
        if not a or a["href"] in seen:
            continue
        seen.add(a["href"])
        img = it.select_one("img")
        out.append({"title": (img.get("alt") if img else "") or " ".join(a.get_text(" ", strip=True).split()) or "Акція 9-1-1",
                    "url": urljoin(A911, a["href"]), "image": img_url(img, A911) if img else ""})
    return out


# ═════════════════════════ АПТЕКА 3і (3i.ua — HTML; старої ціни немає — рахуємо з % знижки) ═════════════════════════
A3I = "https://3i.ua/"


def parse_3i(soup):
    out, seen = [], set()
    for f in soup.select("form.product"):
        a = f.select_one("a[href]")
        if not a:
            continue
        url = urljoin(A3I, a["href"]).split("#")[0]
        if url in seen:
            continue
        seen.add(url)
        name = " ".join((f.select_one(".name") or a).get_text(" ", strip=True).split())
        pr = f.select_one(".price")
        new = to_float(pr.get_text(" ", strip=True)) if pr else None
        if not name or not new:              # «В наявності» без ціни — ціна лише в певному місті, пропускаємо
            continue
        disc = None
        for m in f.select(".TL img, .TR img, .BL img, .BR img"):
            d = discount_in(m.get("alt") or "")
            if d:
                disc = d
                break
        old = round(new / (1 - disc / 100), 2) if disc and 0 < disc < 95 else None
        img = f.select_one("img.responsive") or f.select_one("img")
        out.append(make_row("Аптека 3і", name, url, img_url(img, A3I) if img else "", old, new, disc))
    return out


def parse_3i_promos(soup):
    out, seen = [], set()
    for a in soup.select(".items > a[href]"):
        if a["href"] in seen:
            continue
        seen.add(a["href"])
        img, t = a.select_one("img"), a.select_one(".title")
        out.append({"title": " ".join((t.get_text(" ", strip=True) if t else "") .split()) or (img.get("alt") if img else "") or "Акція 3і",
                    "url": urljoin(A3I, a["href"]), "image": img_url(img, A3I) if img else ""})
    return out


def _3i_page(url, p):
    """3i.ua: сторінки — /page-N перед ?query (https://3i.ua/search/page-2?search=…)."""
    u = urlparse(url)
    path = re.sub(r"/page-\d+$", "", u.path.rstrip("/"))
    return urlunparse(u._replace(path=path + (f"/page-{p}" if p > 1 else "")))


def pages_3i(soup, url, n1):
    nums = [int(m.group(1)) for a in soup.select(".pagination a[href]") for m in [re.search(r"/page-(\d+)", a["href"])] if m]
    return (max(nums + [1]), lambda p: _3i_page(url, p))


# ═════════════════════════ ЕПІЦЕНТР (epicentrk.ua — HTML з data-атрибутами, сторінки ?PAGEN_1=N) ═════════════════════════
EPI = "https://epicentrk.ua/"


def _data_val(el):
    d = el.select_one("data[itemprop=price]") or el.select_one("data[value]") if el else None
    return to_float(d.get("value") or d.get("content")) if d else (to_float(el.get_text(" ", strip=True)) if el else None)


def parse_epi(soup):
    out, seen = [], set()
    for nm in soup.select("[data-product-card-name]"):
        card = nm
        for _ in range(10):
            card = card.parent
            if card is None or (card.select_one("[data-product-price-main]") and card.select_one("[data-product-picture] img, img")):
                break
        if card is None:
            continue
        a = nm.select_one("a[href]") or card.select_one("a[data-product-picture][href]")
        if not a:
            continue
        url = urljoin(EPI, a["href"]).split("?")[0]
        if url in seen:
            continue
        seen.add(url)
        img = card.select_one("a[data-product-picture] img") or card.select_one("img[itemprop=image]") or card.select_one("img")
        new = _data_val(card.select_one("[data-product-price-main]"))
        old = _data_val(card.select_one("[data-product-price-old]"))
        st = card.select_one("[data-sticker-title]")
        name = " ".join((a.get("title") or a.get_text(" ", strip=True)).split())
        if not name or not new:
            continue
        out.append(make_row("Епіцентр", name, url, img_url(img, EPI) if img else "", old, new,
                            discount_in(st.get("data-sticker-title")) if st else None))
    return out


def epi_pages(soup, url, n1):
    nums, base = [], None
    for a in soup.select('a[href*="PAGEN_1="]'):
        m = re.search(r"PAGEN_1=(\d+)", a.get("href", ""))
        if m:
            nums.append(int(m.group(1)))
            base = base or urljoin(EPI, a["href"])
    last = max(nums) if nums else 1
    base = base or url
    return last, (lambda p: with_page(base, p, "PAGEN_1"))


def epi_count(soup):
    m = re.search(r"Всі товари\s*\((\d+)\)", soup.get_text(" ", strip=True))
    return int(m.group(1)) if m else None


def parse_epi_promos(soup):
    out, seen = [], set()
    for a in soup.select('a[href*="/actions/"]'):
        href = a.get("href", "")
        if not href.endswith(".html") or href in seen:
            continue
        seen.add(href)
        m = re.search(r"url\(['\"]?([^'\")]+)", a.get("style") or "")
        img = a.select_one("img")
        out.append({"title": " ".join((a.get("title") or a.get_text(" ", strip=True) or "Акція Епіцентру").split()),
                    "url": urljoin(EPI, href), "image": urljoin(EPI, m.group(1)) if m else (img_url(img, EPI) if img else "")})
    return [p for p in out if p["image"] or p["title"] != "Акція Епіцентру"]


def promo_sort_by_count(counter, workers=6):
    """Спершу акції з найменшою кількістю товарів (сторінок), великі — в кінці."""
    def sorter(promos):
        def cnt(p):
            try:
                n = counter(p["url"])
                return n if n is not None else 10 ** 8
            except Exception:
                return 10 ** 9
        with ThreadPoolExecutor(workers) as ex:
            counts = list(ex.map(cnt, promos))
        for p, n in zip(promos, counts):
            if n < 10 ** 8:
                p["count"] = n
        return [p for _, p in sorted(zip(counts, promos), key=lambda x: x[0])]
    return sorter


# ═════════════════════════ ROZETKA (rozetka.com.ua — Angular SSR; пошук через search API → сторінка категорії) ═════════════════════════
RZ = "https://rozetka.com.ua/"
RZ_PROMO_PAGES = 3                     # акцій сотні — беремо найсвіжіші з перших сторінок списку


def parse_rz(soup):
    out, seen = [], set()
    for a in soup.select("a.tile-title[href]"):
        card = a
        for _ in range(8):
            card = card.parent
            if card is None or (card.select_one("[data-testid=tile-price]") and card.select_one("img")):
                break
        if card is None:
            continue
        url = urljoin(RZ, a["href"]).split("?")[0]
        if url in seen:
            continue
        seen.add(url)
        name = " ".join((a.get("title") or a.get_text(" ", strip=True)).split())
        img = card.select_one("img.tile-image") or card.select_one("img")
        new_el, old_el = card.select_one("[data-testid=tile-price]"), card.select_one("[data-testid=tile-old-price]")
        new = to_float(new_el.get_text(" ", strip=True)) if new_el else None
        if not name or not new:
            continue
        out.append(make_row("Rozetka", name, url, img_url(img, RZ) if img else "",
                            to_float(old_el.get_text(" ", strip=True)) if old_el else None, new))
    return out


def rz_pages(soup, url, n1):
    nums = [int(m.group(1)) for a in soup.select('a[href*="page="]') for m in [re.search(r"page=(\d+)", a.get("href", ""))] if m]
    last = max(nums) if nums else 1
    base = re.sub(r"page=\d+/?$", "", url.split("#")[0].split("?")[0].rstrip("/")).rstrip("/") + "/"
    return last, (lambda p: base if p == 1 else f"{base}page={p}/")


def rz_count(soup):
    m = re.search(r"Знайдено\s*([\d\s]+)\s*товар", soup.get_text(" ", strip=True))
    return int(re.sub(r"\D", "", m.group(1))) if m else None


def parse_rz_promos(soup):
    out, seen = [], set()
    for a in soup.select("a.promo-tile[href]"):
        url = urljoin(RZ, a["href"])
        if url in seen:
            continue
        seen.add(url)
        img = a.select_one("img")
        body = a.select_one(".promo-tile__body")
        title = (img.get("alt") if img else "") or (" ".join(body.get_text(" ", strip=True).split()) if body else "")
        out.append({"title": title or "Акція Rozetka", "url": url, "image": img_url(img, RZ) if img else ""})
    return out


def rz_promos():
    promos = []
    for p in range(1, RZ_PROMO_PAGES + 1):
        url = RZ + "ua/news-articles-promotions/promotions/" + ("" if p == 1 else f"page={p}/")
        try:
            got = parse_rz_promos(soup_of(url))
        except Exception:
            break
        if not got:
            break
        promos += [g for g in got if g["url"] not in {x["url"] for x in promos}]
    return promo_sort_by_count(lambda u: rz_count(soup_of(u)))(promos)


def rz_search_url(q):
    """Пошук Розетки веде на сторінку категорії з товарами — беремо її адресу з search API."""
    try:
        d = requests.get("https://search.rozetka.com.ua/ua/search/api/v7/", timeout=15,
                         params={"front-type": "xl", "country": "UA", "lang": "ua", "text": q},
                         headers={**HEADERS, "Accept": "application/json", "Referer": RZ}).json()
        nav = ((d.get("data") or {}).get("meta") or {}).get("navigateTo") or {}
        if nav.get("url"):
            return nav["url"].split("#")[0]
    except Exception:
        pass
    return f"{RZ}ua/search/?text={quote(q)}"


# ═════════════════════════ АПТЕКА «БАЖАЄМО ЗДОРОВ'Я» (apteka.net.ua — товари віддає POST /api/search_result) ═════════════════════════
APT = "https://apteka.net.ua/"


def apt_api_page(url):
    """Акція (/search/by?sid=B-8432) або пошук (/search/result?search=…). Номер сторінки — у параметрі _p (з 1)."""
    u = urlparse(url)
    q = dict(parse_qsl(u.query))
    p = int(q.pop("_p", "1") or 1)
    search = q.get("search", "")
    body = {"type": "load", "q": search, "isSp": 0, "mode": "teaser", "sort": "relevance|DESC", "filterPrice": None,
            "pathname": u.path or "/search/by", "actionId": None, "portalId": None, "catId": None, "all": None,
            "query": "&".join(f"{k}={v}" for k, v in q.items()), "isInitFilter": True, "page": p - 1}
    if "sid=" not in body["query"] and not search:
        return {"total": 0, "pages": 1}, []                 # банер без товарів (розіграш тощо)
    r = requests.post(APT + "api/search_result", json=body, timeout=30,
                      headers={**HEADERS, "Accept": "application/json", "Referer": url, "Origin": APT.rstrip("/")})
    r.raise_for_status()
    d = r.json()
    rows = []
    for it in d.get("pageItems") or []:
        name = " ".join(str(it.get("name") or "").split())
        if not name or not it.get("price"):
            continue
        pic = (it.get("pictures") or {})
        row = make_row("Бажаємо здоров'я", name, urljoin(APT, it.get("url") or ""), urljoin(APT, pic.get("teaser") or pic.get("img") or ""),
                       to_float(it.get("price_old")), to_float(it.get("price")))
        cats = it.get("categories") or []
        if cats:
            row["category"] = cats[-1]
            row["subcategory"] = cats[0]
        rows.append(row)
    np = d.get("nextPage") or {}
    return {"total": np.get("total") or len(rows), "pages": np.get("pages") or 1}, rows


def apt_pages(data, url, n1):
    return max(1, int(data.get("pages") or 1)), (lambda p: with_page(url, p, "_p"))


def parse_apt_promos(soup):
    out, seen = [], set()
    for it in soup.select("li.special-offers__item, .special-offers__item"):
        a = it.select_one("a.item-offer__img[href]") or it.select_one("a[href]")
        if not a:
            continue
        url = urljoin(APT, a["href"])
        if url in seen:
            continue
        seen.add(url)
        t = it.select_one(".item-offer__title") or it.select_one(".item-offer__link")
        title = " ".join((t.get_text(" ", strip=True) if t else "").split()) or "Акція"
        d = it.select_one(".item-offer__date")
        out.append({"title": title, "url": url, "image": img_url(it.select_one("img"), APT) or img_url(it.select_one("source"), APT),
                    "dates": d.get_text(" ", strip=True) if d else "", "page": url})
    return out


# ═════════════════════════ БЛИЗЕНЬКО (blyzenko.ua — WordPress, акції віддає wp-json) ═════════════════════════
BLZ = "https://blyzenko.ua/"


def blz_api_page(url):
    """Сторінка «Акції» малюється Vue з /wp-json/wp/v2/blyzenko-page/promotions: acf.sale (тижневі) і acf.sale_suddenly («раптові»)."""
    acf = (json.loads(get_html(BLZ + "wp-json/wp/v2/blyzenko-page/promotions")) or {}).get("acf") or {}
    today = datetime.now().date()
    rows, seen = [], set()
    for grp, title in (("sale", "Акції тижня"), ("sale_suddenly", "Раптові знижки")):
        for it in acf.get(grp) or []:
            name = " ".join(str(it.get("name_product") or "").split()).capitalize()
            extra = " ".join(str(it.get("producer") or "").split())
            try:
                if it.get("sale_period_to") and datetime.strptime(it["sale_period_to"], "%d/%m/%Y").date() < today:
                    continue
            except ValueError:
                pass
            full = f"{name}, {extra}" if extra else name
            im = it.get("image_product") or {}
            img = (im.get("sizes") or {}).get("medium") or im.get("url") or ""
            slug = re.sub(r"[^a-z0-9]+", "-", (im.get("name") or "")).strip("-") or str(abs(hash(full)) % 10 ** 8)
            u = f"{BLZ}promotions#{slug}"
            if not name or u in seen:
                continue
            seen.add(u)
            r = make_row("Близенько", full, u, img, to_float(it.get("product_price")), to_float(it.get("sale_price")))
            r["promo"] = title
            if it.get("sale_period_to"):
                r["until"] = it["sale_period_to"].replace("/", ".")
            rows.append(r)
    return {"total": len(rows), "pages": 1}, rows


def parse_blz_promos(soup):
    out = []
    try:
        d = json.loads(get_html(BLZ + "wp-json/wp/v2/promo?page=1&per_page=100"))
    except Exception:
        d = {}
    for it in d.get("posts") or []:
        m = re.search(r'src="([^"]+)"', it.get("image") or "")
        out.append({"title": " ".join(str(it.get("title") or "").split()) or "Акція Близенька",
                    "url": it.get("url") or BLZ + "promotions", "image": m.group(1) if m else ""})
    return out


ADAPTERS = {
    "atb":    {"base": ATB, "parser": parse_atb, "pager": ".product-pagination a[href]", "param": "page",
               "promos_url": ATB + "/promo/all", "promos_parser": parse_atb_promos,
               "search": lambda q: f"{ATB}/sch?lang=uk&location={ATB_LOCATION}&query={quote(q)}"},
    "silpo":  {"base": "https://silpo.ua/", "api": silpo_api_page, "pages": silpo_pages, "normalize": silpo_normalize,
               "parser": lambda soup: [], "pager": ".nothing", "param": "offset",
               "promos_static": [{"title": "Усі акції Сільпо", "url": silpo_url(mustHavePromotion="true"), "image": ""}],
               "search": lambda q: silpo_url(search=q)},
    "simi":   {"base": SIMI, "parser": parse_simi, "pager": ".nothing", "param": "page",
               "promos_static": [{"title": "Промо", "url": SIMI + "promo/", "image": ""}]},
    "avrora": {"base": AVRORA, "parser": parse_avrora, "pager": "a[href]", "param": "page",
               "promos_static": [{"title": "Суперпропозиція", "url": AVRORA + "?page=1", "image": ""}],
               "search": lambda q: (AVRORA + "?subcats=Y&status=A&pshort=Y&pfull=Y&pname=Y&pkeywords=Y"
                                    f"&pcode_from_q=Y&search_performed=Y&q={quote_plus(q)}&dispatch=products.search")},
    "kopiyochka": {"base": KOP, "api": kop_api_page,
                   "pages": lambda data, url, n1: (max(1, int(data.get("pages") or 1)), lambda p: with_page(url, p, "_p")),
                   "parser": parse_kopiyochka, "pager": ".nothing", "param": "_p",
                   "workers": 1, "delay": 1,          # на часті запити сайт відповідає 429 і закривається на 10 хв
                   "promos_url": KOP + "akcziyi/", "promos_parser": parse_kop_promos, "promos_sort": kop_promo_names,
                   "search": lambda q: f"{KOP}search/?phrase={quote_plus(q)}"},
    "brocard": {"base": BRO, "parser": parse_brocard, "pager": ".nothing", "param": "p", "js": True,
                "pages": brocard_pages, "workers": 2, "extra": brocard_brands,
                "promos_url": BRO + "ua/promotion", "promos_parser": parse_brocard_promos,
                "search": lambda q: f"{BRO}ua/multisearch/results/index/?q={quote(q)}"},
    "makeup": {"base": MKP, "parser": parse_makeup, "pager": "a[href]", "param": "page", "js": True,
               "pages": makeup_pages, "normalize": makeup_normalize,
               "promos_url": MKP + "ua/actions/", "promos_parser": parse_makeup_promos,
               "promos_loader": makeup_promos_load,
               "search": lambda q: f"{MKP}ua/search?q={quote_plus(q)}"},
    "jysk":   {"base": JYSK + "/", "parser": parse_jysk, "pager": ".pagination a", "param": "page", "js": True,
               "pages": jysk_pages,
               "promos_static": [{"title": "Акції JYSK", "url": JYSK + "/campaigns", "image": ""}],
               "search": lambda q: f"{JYSK}/search?query={quote(q)}"},
    "eva":    {"base": EVA, "parser": parse_eva, "pager": "a[href]", "param": "p",
               "promos_url": EVA + "/ua/promotion/", "promos_parser": parse_eva_promos,
               "search": lambda q: f"{EVA}/ua/search/?q={quote_plus(q)}"},
    "sinsay": {"base": SINSAY, "api": sinsay_api_page, "pages": sinsay_pages,
               "parser": lambda soup: [], "pager": ".nothing", "param": "offset",
               "promos_static": [{"title": "До -50% РОЗПРОДАЖ", "url": SIN_SALE_API, "image": "",
                                  "page": SINSAY + "all/rozprodazh-do-50"}],
               "search": lambda q: f"{SINSAY}?query={quote(q.replace(' ', '-'))}"},
    "epicentr": {"base": EPI, "parser": parse_epi, "pager": ".nothing", "param": "PAGEN_1", "pages": epi_pages,
                 "promos_url": EPI + "ua/actions/", "promos_parser": parse_epi_promos,
                 "promos_sort": promo_sort_by_count(lambda u: epi_count(soup_of(u))),
                 "search": lambda q: f"{EPI}ua/search/?q={quote(q)}"},
    "rozetka": {"base": RZ, "parser": parse_rz, "pager": ".nothing", "param": "page", "pages": rz_pages,
                "promos_loader": rz_promos, "search": rz_search_url},
    "varus": {"base": VRS, "api": vrs_api_page, "pages": lambda data, url, n1: (max(1, int(data.get("pages") or 1)), lambda p: with_page(url, p, "_p")),
              "parser": lambda soup: [], "pager": ".nothing", "param": "_p", "promos_url": VRS + "promotion", "promos_parser": parse_vrs_promos,
              "promos_sort": promo_sort_by_count(lambda u: vrs_api_page(u)[0].get("total")),
              "search": lambda q: f"{VRS}search?q={quote(q)}"},
    "fora": {"base": FORA, "api": fora_api_page, "pages": lambda data, url, n1: (max(1, int(data.get("pages") or 1)), lambda p: with_page(url, p, "_p")),
             "parser": lambda soup: [], "pager": ".nothing", "param": "_p", "promos_loader": fora_promos,
             "search": lambda q: f"{FORA}search/all?find={quote(q)}"},
    "anc": {"base": ANC, "api": anc_api_page, "pages": lambda data, url, n1: (max(1, int(data.get("pages") or 1)), lambda p: with_page(url, p, "_p")),
            "parser": lambda soup: [], "pager": ".nothing", "param": "_p", "promos_url": ANC + "discounts", "promos_parser": parse_anc_promos,
            "promos_sort": promo_sort_by_count(lambda u: anc_api_page(u)[0].get("total")),
            "search": lambda q: f"{ANC}search/{quote(q)}"},
    "apteka3i": {"base": A3I, "parser": parse_3i, "pager": ".nothing", "param": "page", "pages": pages_3i,
                 "promos_url": A3I + "promos", "promos_parser": parse_3i_promos,
                 "promos_sort": promo_sort_by_count(lambda u: len(parse_3i(soup_of(u)))),
                 "search": lambda q: f"{A3I}search?search={quote_plus(q)}"},
    "apteka911": {"base": A911, "parser": parse_911, "pager": ".nothing", "param": "page",
                  "pages": pages_911,
                  "promos_url": A911 + "ua/shop/actions", "promos_parser": parse_911_promos,
                  "promos_sort": promo_sort_by_count(lambda u: len(parse_911(soup_of(u)))),
                  "search": lambda q: f"{A911}ua/shop/search?query={quote(q)}"},
    "apteka": {"base": APT, "api": apt_api_page, "pages": apt_pages, "parser": lambda soup: [], "pager": ".nothing", "param": "_p",
               "promos_url": APT + "promotions_and_discounts", "promos_parser": parse_apt_promos,
               "search": lambda q: f"{APT}search/result?search={quote(q)}"},
    "blyzenko": {"base": BLZ, "api": blz_api_page, "pages": lambda data, url, n1: (1, lambda p: url), "parser": lambda soup: [],
                 "pager": ".nothing", "param": "page", "banners": lambda: parse_blz_promos(None),
                 "promos_static": [{"title": "Акції тижня", "url": BLZ + "promotions", "image": ""}]},
    "rukavychka": {"base": RUK, "parser": parse_ruk, "pager": ".pagination a[href]", "param": "page", "pages": ruk_pages,
                   "promos_static": [{"title": "Акції Рукавички", "url": RUK + "specials/", "image": ""}],
                   "search": lambda q: f"{RUK}search/?search={quote(q)}"},
    "podorozhnyk": {"base": POD, "api": pod_api_page, "pages": pod_pages, "parser": lambda soup: [], "pager": ".nothing",
                    "param": "page", "promos_url": POD + "promo/", "promos_parser": parse_pod_promos, "promos_sort": pod_promo_sort,
                    "search": lambda q: f"{POD}search/?query={quote(q)}"},
    "auchan": {"base": AUCHAN, "parser": parse_auchan, "workers": 1, "delay": 1.5, "pager": "a[href*='/l/page-']", "param": "page",
               "pages": auchan_pages, "promos_url": AUCHAN + "promotions/", "promos_parser": parse_auchan_promos,
               "extra": auchan_categories,
               "search": lambda q: f"{AUCHAN}search/{quote(q)}/"},
}


def detect_store(url):
    host = urlparse(url).netloc.lower()
    if "sim23" in host:
        return "simi"
    return next((s["key"] for s in STORES if s["host"] in host), None)


def store_name(key, url=""):
    return STORE[key]["name"] if key in STORE else (urlparse(url).netloc.replace("www.", "") or "Сайт")


def adapter(key, url=""):
    if key in ADAPTERS:
        return ADAPTERS[key]
    u = urlparse(url)
    base = f"{u.scheme}://{u.netloc}/"
    name = store_name(key, url)
    return {"base": base, "parser": lambda s: parse_generic(s, base, name), "pager": "a[href]", "param": "page"}


def get_store_promos(key):
    ad = ADAPTERS.get(key)
    if not ad:
        raise RuntimeError(f"{store_name(key)} ще не підключено")
    if "promos_static" in ad:
        return ad["promos_static"]
    if "promos_loader" in ad:
        return cached("promos:" + key, ad["promos_loader"])

    def load():
        first, promos = page_rows(ad, ad["promos_url"], ad["promos_parser"])
        if ad.get("pages"):
            last, purl = ad["pages"](first, ad["promos_url"], len(promos))
        else:
            last, par = detect_pages(first, ad["pager"], ad.get("param", "page"))
            purl = lambda p: with_page(ad["promos_url"], p, par)
        for p in range(2, last + 1):
            try:
                got = page_rows(ad, purl(p), ad["promos_parser"])[1]
            except Exception:
                break
            if not got or all(g["url"] in {x["url"] for x in promos} for g in got):
                break                                   # сторінка повторює попередню — далі нема сенсу
            promos += got
        seen, uniq = set(), []
        for p in promos:
            if p["url"] not in seen:
                seen.add(p["url"])
                uniq.append(p)
        if ad.get("promos_sort"):
            uniq = ad["promos_sort"](uniq)
        return uniq
    return cached("promos:" + key, load)


# ═════════════════════════ БРАУЗЕР (натискання «Завантажити ще») ═════════════════════════
try:
    import playwright  # noqa: F401
    HAS_PW = True
except ImportError:
    HAS_PW = False
_browser_slots = threading.Semaphore(2)     # не більше 2 браузерів одночасно


def browser_listing(job, url, label, name, ad, on_batch):
    """Відкриває сторінку в невидимому Chrome (Playwright) і натискає «Завантажити ще»,
    поки кнопка не зникне. Після кожного натискання нові товари одразу йдуть у таблицю."""
    from playwright.sync_api import sync_playwright
    with _browser_slots, sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="uk-UA", user_agent=HEADERS["User-Agent"])
            page.goto(url, wait_until="domcontentloaded", timeout=60000)
            page.wait_for_timeout(1500)
            clicks, stale = 0, 0
            on_batch(page.content(), clicks)
            while clicks < 300 and not job.halted(name):
                n = page.locator(ad["items"]).count()
                btn = page.locator(ad["more"]).first
                try:
                    if btn.count() == 0 or not btn.is_visible():
                        break
                    btn.scroll_into_view_if_needed(timeout=5000)
                    btn.click(timeout=5000)
                except Exception:
                    break
                clicks += 1
                job.cur(name, f"«Завантажити ще» ×{clicks} · {label}")
                for _ in range(40):                        # чекаємо нові товари до 10 с
                    page.wait_for_timeout(250)
                    if page.locator(ad["items"]).count() > n:
                        break
                if page.locator(ad["items"]).count() <= n:
                    stale += 1
                    if stale >= 2:
                        break
                    continue
                stale = 0
                page.wait_for_timeout(300)
                on_batch(page.content(), clicks)
        finally:
            browser.close()


def rendered_html(url):
    """Сторінка, яку збирає JavaScript: відкриваємо в невидимому Chrome і беремо готовий HTML."""
    from playwright.sync_api import sync_playwright
    with _browser_slots, sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="uk-UA", user_agent=HEADERS["User-Agent"])
            page.goto(url, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(800)
            return page.content()
        finally:
            browser.close()


# ─────────── «розумний» режим: сайт на JavaScript бере товари зі свого API — знаходимо це API ───────────
_SNIFF = {}                                          # url сторінки -> [(method, url, body, json)] з останнього рендеру
_NAME_KEYS = ("name", "title", "productName", "product_name", "fullName", "full_name", "displayName")
_PRICE_KEY = re.compile(r"price|cost|amount|ціна|цена", re.I)
_PRICE_BAD = re.compile(r"discount|percent|per_?100|unit|qty|count|threshold|wholesale|date|from|to_|type|bonus|cashback|"
                        r"delivery|shipping|min|max_?qty|step|currency|label", re.I)
_DISC_KEY = re.compile(r"discount|sale_?percent|percent", re.I)
_PG_OFFSET = ("from", "offset", "start", "skip")
_PG_PAGE = ("page", "p", "pageNumber", "page_number", "pageNum", "currentPage")


def rendered_capture(url):
    """Як rendered_html, але ще й запам'ятовує JSON-відповіді, які сторінка отримала від свого сервера."""
    from playwright.sync_api import sync_playwright
    with _browser_slots, sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="uk-UA", user_agent=HEADERS["User-Agent"])
            resp = []
            page.on("response", lambda r: resp.append(r) if r.request.resource_type in ("xhr", "fetch") else None)
            page.goto(url, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(1200)
            html = page.content()
            got = []
            for r in resp:
                try:
                    if "json" not in (r.headers.get("content-type") or "") or r.status != 200:
                        continue
                    got.append((r.request.method, r.url, r.request.post_data, r.json()))
                except Exception:
                    pass
            return html, got
        finally:
            browser.close()


def _flat(o, pre="", d=0, out=None):
    out = {} if out is None else out
    if d > 3:
        return out
    if isinstance(o, dict):
        for k, v in o.items():
            _flat(v, f"{pre}{k}" if not pre else f"{pre}.{k}", d + 1, out)
    elif not isinstance(o, list):
        out[pre] = o
    return out


def _num(v):
    if isinstance(v, bool) or v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str) and re.fullmatch(r"\s*\d+(?:[.,]\d+)?\s*", v):
        return float(v.replace(",", "."))
    return None


def _get(o, path):
    for k in path.split("."):
        if isinstance(o, dict):
            o = o.get(k)
        elif isinstance(o, list) and k.isdigit() and int(k) < len(o):
            o = o[int(k)]
        else:
            return None
    return o


def _product_lists(data):
    """Списки об'єктів, схожих на товари: є назва і хоч одна ціна."""
    found = []

    def walk(o, path, d):
        if d > 6:
            return
        if isinstance(o, list):
            items = [x for x in o if isinstance(x, dict)]
            if len(items) >= 4:
                good = 0
                for it in items[:10]:
                    f = _flat(it)
                    has_name = any(isinstance(it.get(k), str) and len(it.get(k)) > 3 for k in _NAME_KEYS)
                    has_price = any(_PRICE_KEY.search(k.split(".")[-1]) and not _PRICE_BAD.search(k.split(".")[-1])
                                    and (_num(v) or 0) > 0 for k, v in f.items())
                    good += has_name and has_price
                if good >= min(4, len(items[:10])) * .7:
                    found.append((path, len(items)))
                    return
            for i, x in enumerate(o[:3]):
                walk(x, f"{path}.{i}" if path else str(i), d + 1)
        elif isinstance(o, dict):
            for k, v in o.items():
                walk(v, f"{path}.{k}" if path else k, d + 1)
    walk(data, "", 0)
    return found


def _template(items, field_vals, candidates):
    """Шаблон посилання/картинки: шукаємо в готовій сторінці src/href, де є значення якогось поля товару."""
    for it in items[:4]:
        f = {k: str(v) for k, v in _flat(it).items() if isinstance(v, (str, int)) and not isinstance(v, bool) and len(str(v)) >= 4}
        keys = sorted(f, key=lambda k: -len(f[k]))
        for c in candidates:
            hit = [k for k in keys if f[k] in c]
            if not hit:
                continue
            t = c
            for k in hit:
                if f[k] in t:
                    t = t.replace(f[k], "{" + k + "}")
            return t
    return ""


def _fill(t, it):
    f = _flat(it)
    ok = True

    def rep(m):
        nonlocal ok
        v = f.get(m.group(1))
        if v is None:
            ok = False
            return ""
        return str(v)
    s = re.sub(r"\{([^{}]+)\}", rep, t)
    return s if ok else ""


def api_config(page_url, html, captures):
    """З рендеру сторінки: яке API повертає товари, які поля — назва/ціни/фото/посилання, як гортати сторінки."""
    soup = mksoup(html)
    base = f"{urlparse(page_url).scheme}://{urlparse(page_url).netloc}/"
    dom_names = {norm_text(x["name"]) for x in parse_best(soup, base, "x")}
    best = None
    for method, url, body, data in captures:
        for path, n in _product_lists(data):
            items = [x for x in (_get(data, path) if path else data) if isinstance(x, dict)]
            nk = next((k for k in _NAME_KEYS if isinstance(items[0].get(k), str)), None)
            if not nk:
                continue
            seen = sum(1 for x in items if norm_text(str(x.get(nk, ""))) in dom_names)
            score = n + seen * 5
            if best is None or score > best[0]:
                best = (score, method, url, body, data, path, items, nk, seen)
    if not best:
        return None
    _, method, url, body, data, path, items, nk, seen = best
    flat0 = [_flat(x) for x in items[:10]]
    price_keys = sorted({k for f in flat0 for k, v in f.items()
                         if _PRICE_KEY.search(k.split(".")[-1]) and not _PRICE_BAD.search(k.split(".")[-1]) and (_num(v) or 0) > 0})
    disc_key = next((k for k in sorted(flat0[0]) if _DISC_KEY.search(k.split(".")[-1]) and 0 < (_num(flat0[0][k]) or 0) < 100), "")
    imgs = [img_url(i, base) for i in soup.find_all("img")]
    imgs = [x for x in imgs if x and not _SKIP_IMG.search(x)]
    hrefs = [urljoin(base, a["href"]) for a in soup.find_all("a", href=True)]
    img_t = _template(items, None, imgs)
    if not img_t:
        k = next((k for k in flat0[0] if re.search(r"image|img|photo|picture|thumb", k, re.I) and isinstance(flat0[0][k], str)), "")
        img_t = "{" + k + "}" if k else ""
    url_t = _template(items, None, [h for h in hrefs if urlparse(h).path.strip("/")])
    if not url_t:
        k = next((k for k in ("url", "link", "href", "slug", "url_key", "url_path", "path") if isinstance(flat0[0].get(k), str)), "")
        url_t = "{" + k + "}" if k else ""
    # гортання: offset/page у параметрах адреси або в тілі POST-запиту
    q = dict(parse_qsl(urlparse(url).query, keep_blank_values=True))
    try:
        jb = json.loads(body) if body else None
    except Exception:
        jb = None
    pg = None
    for where, src in (("q", q), ("body", jb if isinstance(jb, dict) else {})):
        for k in list(src):
            if k in _PG_OFFSET and _num(src[k]) is not None:
                pg = {"where": where, "param": k, "kind": "offset", "start": int(_num(src[k]))}
                break
            if k in _PG_PAGE and _num(src[k]) is not None:
                pg = {"where": where, "param": k, "kind": "page", "start": int(_num(src[k]))}
                break
        if pg:
            break
    if pg and pg["kind"] == "offset":                  # «from=40» на 2-й сторінці → повертаємось до нуля
        pg["start"] = pg["start"] % max(1, len(items))
    total_key = next((k for k in ("total", "total.value", "totalCount", "total_count", "count", "nbHits", "totalItems",
                                  "pagination.total", "meta.total", "data.total")
                      if _num(_get(data, k)) is not None), "")
    return {"method": method, "url": url, "body": body if method == "POST" else None, "list": path, "name": nk,
            "prices": price_keys, "disc": disc_key, "img": img_t, "link": url_t, "page": pg, "per": len(items),
            "total": total_key, "matched": seen}


def api_fetch(cfg, p):
    """Сторінка p (з 1) з API магазину -> (json, елементи)."""
    url, body = cfg["url"], cfg.get("body")
    pg = cfg.get("page")
    if pg and p > 1 or pg and pg["kind"] == "offset":
        v = pg["start"] + ((p - 1) * cfg["per"] if pg["kind"] == "offset" else p - 1)
        if pg["where"] == "q":
            url = with_page(url, v, pg["param"])
        else:
            jb = json.loads(body)
            jb[pg["param"]] = v
            body = json.dumps(jb, ensure_ascii=False)
    host = urlparse(url)
    hd = dict(HEADERS, Referer=f"{host.scheme}://{host.netloc}/", Accept="application/json, text/plain, */*")
    if cfg.get("method") == "POST":
        r = requests.post(url, data=(body or "").encode("utf-8"), timeout=30,
                          headers=dict(hd, **{"Content-Type": "application/json"}))
        if r.status_code != 200:
            raise RuntimeError(f"API {r.status_code}")
        data = r.json()
    else:
        data = json.loads(get_html(url))
    lst = _get(data, cfg["list"]) if cfg["list"] else data
    return data, [x for x in (lst or []) if isinstance(x, dict)]


def api_rows(cfg, items, store, base):
    rows = []
    for it in items:
        f = _flat(it)
        name = str(it.get(cfg["name"]) or "").strip()
        if not name:
            continue
        vals = [v for v in (_num(f.get(k)) for k in cfg["prices"]) if v and v > 0]
        new = min(vals) if vals else None
        old = max(vals) if vals and max(vals) > new * 1.001 else None
        link = _fill(cfg["link"], it) if cfg.get("link") else ""
        img = _fill(cfg["img"], it) if cfg.get("img") else ""
        disc = _num(f.get(cfg["disc"])) if cfg.get("disc") else None
        rows.append(make_row(store, name, urljoin(base, link) if link else "", urljoin(base, img) if img else "",
                             old, new, int(disc) if disc and old else None))
    return rows


def _probe_last(ok, lo, cap):
    """Остання сторінка, коли загальна кількість невідома: стрибки ×2, потім поділ навпіл."""
    hi, p = None, max(lo * 2, 2)
    while p <= cap:
        if ok(p):
            lo, p = p, p * 2
        else:
            hi = p
            break
    if hi is None:
        if lo < cap and ok(cap):
            return cap
        hi = cap
    while hi - lo > 1:
        m = (lo + hi) // 2
        lo, hi = (m, hi) if ok(m) else (lo, m)
    return lo


def page_rows(ad, url, parser=None):
    """Завантажити сторінку й розібрати. Для сайтів на JavaScript (js=True), якщо в HTML порожньо, — через браузер."""
    parser = parser or ad["parser"]
    soup = soup_of(url)
    rows = parser(soup)
    if not rows and ad.get("js") and HAS_PW:
        soup = mksoup(rendered_html(url))
        rows = parser(soup)
    return soup, rows


# ═════════════════════════ МАГАЗИНИ КОРИСТУВАЧІВ (додаються з сайту, ШІ/автоаналіз) ═════════════════════════
CUSTOM_FILE = DATA / "stores.json"
_custom_lock = threading.Lock()
_PROMO_WORDS = [("акці", 6), ("знижк", 6), ("розпродаж", 6), ("sale", 5), ("promo", 5), ("aktsi", 5), ("akci", 5),
                ("akcii", 5), ("rozprodazh", 5), ("znyzhk", 5), ("discount", 4), ("outlet", 3), ("campaign", 4),
                ("special", 3), ("offer", 3), ("спецпропоз", 5), ("вигідн", 3), ("ціна тижня", 4), ("hot", 1),
                ("black", 2), ("superprice", 3), ("економ", 3), ("уцін", 4), ("best-price", 3), ("deals", 3)]


def load_custom():
    try:
        with open(CUSTOM_FILE, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, list) else []
    except Exception:
        return []


def save_custom(lst):
    tmp = CUSTOM_FILE.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(lst, f, ensure_ascii=False, indent=1)
    os.replace(tmp, CUSTOM_FILE)


def check_public_url(url):
    """Пускаємо тільки звичайні сайти в інтернеті — не роутер і не комп'ютери в домашній мережі."""
    import ipaddress
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise RuntimeError("Потрібне посилання на сайт, напр. https://shop.ua")
    try:
        infos = socket.getaddrinfo(u.hostname, None)
    except OSError:
        raise RuntimeError(f"Сайт {u.hostname} не знайдено — перевір адресу")
    for inf in infos:
        ip = ipaddress.ip_address(inf[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise RuntimeError("Це адреса в локальній мережі — так не можна")


def selector_parse(soup, c):
    """Парсер за селекторами, які знайшов ШІ (або автоаналіз)."""
    s, base, rows = c.get("selectors") or {}, c["base"], []
    for card in soup.select(s["item"]):
        def pick(sel):
            return card.select_one(sel) if sel else None
        nm = pick(s.get("name"))
        name = " ".join((nm.get("title") or nm.get_text(" ", strip=True)).split()) if nm else ""
        if not name:
            continue
        a = pick(s.get("link")) or (nm if nm is not None and nm.name == "a" else None) or card.find("a", href=True)
        if a is not None and a.name != "a":
            a = a.find("a", href=True) or a.find_parent("a")
        img = pick(s.get("image")) or card.find("img")
        if img is not None and img.name != "img":
            img = img.find("img") or img
        pn, po = pick(s.get("price")), pick(s.get("old_price"))
        new = to_float(pn.get_text(" ", strip=True)) if pn else None
        old = to_float(po.get_text(" ", strip=True)) if po else None
        rows.append(make_row(c["name"], name, urljoin(base, a["href"]) if a is not None and a.get("href") else "",
                             img_url(img, base), old, new, discount_in(card.get_text(" ", strip=True))))
    return rows


def custom_parse(soup, c):
    if (c.get("selectors") or {}).get("item"):
        try:
            rows = selector_parse(soup, c)
            if rows:
                return rows
        except Exception:
            pass
    return parse_best(soup, c["base"], c["name"])


LOGO_DIR = DATA / "logos"
CUSTOM_LIMIT = 2000                                  # скільки товарів максимум брати з магазину користувача


def custom_pages(c):
    """Скільки сторінок. Якщо видно лише «наступна / більше товарів» (?page=2) — шукаємо кінець стрибками 4, 8, 16…
    і поділом навпіл, але не далі, ніж треба для ліміту товарів."""
    def fn(first, url, n1):
        par = c.get("param") or "page"
        last, par2 = detect_pages(first, "a[href]", par)
        page_url = (lambda p, par2=par2: with_page(url, p, par2))
        if last != 2 or not n1:
            return last, page_url
        cap = max(2, min(300, -(-int(c.get("limit") or CUSTOM_LIMIT) // n1)))
        seen1 = {r["url"] or r["name"] for r in custom_parse(first, c)}
        cache = {}

        def ok(p):
            if p not in cache:
                try:
                    rows = custom_parse(soup_of(page_url(p)), c)
                except Exception:
                    rows = []
                keys = {r["url"] or r["name"] for r in rows}
                cache[p] = bool(keys) and not keys <= seen1
            return cache[p]
        lo, hi, p = 2, None, 4
        while p <= cap:
            if ok(p):
                lo, p = p, p * 2
            else:
                hi = p
                break
        if hi is None:
            if lo < cap and ok(cap):
                return cap, page_url
            hi = cap
        while hi - lo > 1:
            m = (lo + hi) // 2
            lo, hi = (m, hi) if ok(m) else (lo, m)
        return lo, page_url
    return fn


def register_custom(c):
    key = c["key"]
    ad = {"base": c["base"], "parser": (lambda soup, c=c: custom_parse(soup, c)), "pager": "a[href]",
          "param": c.get("param") or "page", "js": bool(c.get("js")),
          "promos_static": [{"title": c.get("promo_title") or f"Акції {c['name']}", "url": c["promo_url"], "image": ""}]}
    if c.get("api"):
        cfg = c["api"]

        def api_page(u, cfg=cfg, c=c):
            m = re.search(r"#api=(\d+)$", u)
            data, items = api_fetch(cfg, int(m.group(1)) if m else 1)
            tk = _num(_get(data, cfg["total"])) if cfg.get("total") else None
            return {"total": int(tk) if tk else None}, api_rows(cfg, items, c["name"], c["base"])

        def api_pages(first, url, n1, cfg=cfg, c=c):
            per = cfg.get("per") or n1 or 1
            cap = max(1, -(-int(c.get("limit") or CUSTOM_LIMIT) // per))
            pu = (lambda p, url=url: url.split("#")[0] + f"#api={p}")
            if not cfg.get("page") or not n1:
                return 1, pu
            if first.get("total"):
                return max(1, min(cap, -(-first["total"] // per))), pu
            k1 = None

            def ok(p):
                rows = api_page(pu(p))[1]
                return bool(rows) and rows[0]["url"] != k1
            k1 = api_page(url)[1][0]["url"] if n1 else None
            return _probe_last(ok, 1, cap), pu
        ad["api"], ad["pages"], ad["js"] = api_page, api_pages, False
    elif not c.get("more"):
        ad["pages"] = custom_pages(c)
    if c.get("more"):
        ad["more"] = c["more"]
        ad["items"] = (c.get("selectors") or {}).get("item") or "a[href] img"
    if c.get("search"):
        ad["search"] = lambda q, t=c["search"]: t.replace("{q}", quote_plus(q))
    ADAPTERS[key] = ad
    st = {"key": key, "name": c["name"], "emoji": "🛍", "color": c.get("color") or "#555555", "host": c["host"],
          "ready": True, "custom": True, "group": c.get("group") or "home", "logo": c.get("logo") or "",
          "search": bool(c.get("search")), "limit": int(c.get("limit") or CUSTOM_LIMIT)}
    for i, s in enumerate(STORES):
        if s["key"] == key:
            STORES[i] = st
            break
    else:
        STORES.append(st)
    STORE[key] = st


def unregister_custom(key):
    ADAPTERS.pop(key, None)
    STORE.pop(key, None)
    STORES[:] = [s for s in STORES if s["key"] != key]


def _soup_any(url, allow_js=True):
    """HTML сторінки; якщо там майже порожньо (сайт на JavaScript) — через невидимий браузер."""
    soup, js = None, False
    try:
        soup = soup_of(url)
    except Exception:
        soup = None
    if (soup is None or len(parse_best(soup, url, "x")) < 3) and allow_js and HAS_PW:
        try:
            html2, got = rendered_capture(url)
            _SNIFF[url] = got
            soup2 = mksoup(html2)
            if soup is None or len(parse_best(soup2, url, "x")) > len(parse_best(soup, url, "x")):
                soup, js = soup2, True
        except Exception:
            pass
    if soup is None:
        raise RuntimeError("Сайт не відкривається")
    return soup, js


_BAD_LINK = re.compile(r"умов|правил|terms|rules|condition|privacy|політик|blog|news|новин|статт|faq|help|"
                       r"допомог|login|account|cart|кошик|vacanc|ваканс|contact|контакт|about|про-нас|delivery|доставк", re.I)


def _promo_score(hay):
    sc = 0
    for k, w in _PROMO_WORDS:
        if len(k) <= 5 and re.match(r"[a-z]", k):
            if re.search(r"(?<![a-z])" + k + r"(?![a-z])", hay):
                sc += w
        elif k in hay:
            sc += w
    return sc


def _looks_product(path):
    seg = path.rstrip("/").split("/")[-1]
    if re.search(r"\.html?$", seg) and re.search(r"\d{4,}", seg):
        return True
    toks = seg.split("-")
    return len(toks) >= 4 and any(re.search(r"\d", t) and re.search(r"[a-z]", t) for t in toks[-2:])


def promo_links(soup, base):
    host = urlparse(base).netloc.replace("www.", "")
    out = {}
    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        if href.startswith(("#", "javascript", "mailto", "tel")):
            continue
        url = urljoin(base, href).split("#")[0]
        if urlparse(url).netloc.replace("www.", "") != host:
            continue
        text = " ".join(a.get_text(" ", strip=True).split())[:80]
        path = urlparse(url).path
        hay = (text + " " + path).lower()
        if _BAD_LINK.search(hay) or _looks_product(path.lower()):
            continue
        score = _promo_score(hay)
        if score:
            score += 2 if len(urlparse(url).path.strip("/").split("/")) <= 1 else 0
            if url not in out or out[url][0] < score:
                out[url] = (score, text)
    return sorted(((s, u, t) for u, (s, t) in out.items()), reverse=True)


def site_meta(soup, base, own=False):
    name = ""
    og = soup.find("meta", property="og:site_name")
    if og and og.get("content"):
        name = og["content"].strip()
    if not name and soup.title:
        parts = [x.strip() for x in re.split(r"\s[|–—\-:]\s", soup.title.get_text(strip=True)) if x.strip()]
        stem = urlparse(base).netloc.lower().replace("www.", "").split(".")[0]
        name = next((x for x in parts if stem in re.sub(r"[^a-z0-9]", "", x.lower())), "")
        if not name:
            name = stem.capitalize() if own or not parts else parts[0]
    color = ""
    tc = soup.find("meta", attrs={"name": "theme-color"})
    if tc and re.match(r"^#[0-9a-fA-F]{6}$", (tc.get("content") or "").strip()):
        color = tc["content"].strip()
    logo, best = "", -1
    for l in soup.find_all("link", href=True):
        rel = " ".join(l.get("rel") or []).lower()
        if "icon" not in rel:
            continue
        m = re.search(r"(\d+)", l.get("sizes") or "")
        size = int(m.group(1)) if m else (180 if "apple" in rel else 32)
        if l["href"].lower().endswith(".svg"):
            size = 512
        if size > best:
            best, logo = size, urljoin(base, l["href"])
    if not logo:
        ogi = soup.find("meta", property="og:image")
        logo = urljoin(base, ogi["content"]) if ogi and ogi.get("content") else urljoin(base, "/favicon.ico")
    search = ""
    for f in soup.find_all("form"):
        inp = f.find("input", attrs={"name": re.compile(r"^(q|query|search|s|text|find|keyword|searchtext)$", re.I)})
        if inp is not None:
            act = urljoin(base, f.get("action") or "/")
            search = act + ("&" if "?" in act else "?") + inp["name"] + "={q}"
            break
    return name, color, logo, search


def _trim_html(el, limit=3500):
    el = mksoup(str(el))
    for t in el.find_all(["script", "style", "svg", "noscript", "source"]):
        t.decompose()
    for t in el.find_all(True):
        for k in list(t.attrs):
            if k not in ("class", "href", "src", "data-src", "alt", "title", "itemprop", "data-testid"):
                del t.attrs[k]
            elif k in ("href", "src", "data-src") and len(t.attrs[k]) > 80:
                t.attrs[k] = t.attrs[k][:80]
    return str(el)[:limit]


_KEY_RE = re.compile(r"^(AIza[\w-]{30,}|AQ\.[\w.-]{30,})$")


def user_ai_key():
    """Власний ключ відвідувача (заголовок X-AI-Key) — ШІ-помічник працює на ньому, а не на ключі сайту. Ніде не зберігається."""
    try:
        k = (request.headers.get("X-AI-Key") or "").strip()
    except RuntimeError:
        return ""
    return k if _KEY_RE.match(k) else ""


def ai_key():
    """Ключ Gemini: ключ відвідувача, інакше змінна середовища GEMINI_API_KEY (Vercel) або поле в адмін-панелі. У коді ключа немає."""
    return user_ai_key() or (os.environ.get("GEMINI_API_KEY") or os.environ.get("AI_KEY") or load_admin()["site"].get("ai_key") or "").strip()


def ai_chat_key_ok():
    """ШІ-помічник: відвідувач — зі своїм ключем або, якщо так увімкнено в адмінці, на ключі сайту; адмін може завжди."""
    return bool(user_ai_key() or ((is_admin() or ai_cfg().get("key") == "site") and ai_key()))


AI_CALLS = 4                             # приблизно стільки звернень до ШІ коштує одне запитання


def ai_quota():
    """Денний ліміт на ключі сайту. Повертає текст відмови або None. Свій ключ і адмін — без ліміту."""
    if user_ai_key() or is_admin():
        return None
    cfg = ai_cfg()
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    who = hashlib.sha256((_TRK_SALT + ip).encode()).hexdigest()[:16]
    try:
        r = _rpc("ai_take", p_who=who, p_one=int(cfg["day_one"]) * AI_CALLS, p_all=int(cfg["day_all"]) * AI_CALLS)
    except Exception:
        log_exc("Ліміт ШІ")
        r = "all"                        # лічильник не відповів — ключ сайту не витрачаємо
    if r == "ok":
        return None
    return ("Твої безкоштовні запитання на сьогодні закінчилися" if r == "one" else "Безкоштовні запитання на сьогодні закінчилися") + \
        ". Приходь завтра або підключи свій безкоштовний ключ нижче."


_AI_MODELS = {}
_GL = "https://generativelanguage.googleapis.com/v1beta"


def _ai_models(key):
    """Текстові моделі, доступні цьому ключу (кеш 6 год). Спершу flash-lite (найбільший безкоштовний ліміт), потім flash."""
    ck = hashlib.sha256(key.encode()).hexdigest()[:16]
    c = _AI_MODELS.get(ck)
    if c and c["list"] and time.time() - c["t"] < 6 * 3600:
        return c["list"]
    out = []
    try:
        r = requests.get(f"{_GL}/models", headers={"x-goog-api-key": key}, params={"pageSize": 200}, timeout=20)
        for m in (r.json().get("models") or []) if r.status_code == 200 else []:
            n = (m.get("name") or "").split("/")[-1]
            if "generateContent" not in (m.get("supportedGenerationMethods") or []):
                continue
            if not n.startswith("gemini") or re.search(r"tts|image|audio|live|embed|vision|exp|preview|think", n):
                continue
            out.append(n)
    except Exception:
        pass
    def ver(n):
        v = re.search(r"gemini-(\d+(?:\.\d+)?)", n)
        return float(v.group(1)) if v else 0
    rank = lambda n: (0 if "flash-lite" in n else 1 if "flash" in n else 2, -ver(n), n.count("-"))
    out.sort(key=rank)
    if len(_AI_MODELS) > 500:
        _AI_MODELS.clear()
    _AI_MODELS[ck] = {"t": time.time(), "list": out}
    return out


def ai_generate(body, timeout=90):
    """Виклик Gemini через Google AI Studio (ключі «AIza…» і нові «AQ.…»).
    Якщо модель недоступна або в неї вичерпано ліміт — пробує інші доступні моделі."""
    key = ai_key()
    if not key:
        raise RuntimeError("Немає ключа ШІ")
    pref = (os.environ.get("GEMINI_MODEL") or load_admin()["site"].get("ai_model") or "").strip()
    tried, last = [], None
    cands = ([pref] if pref else []) + [m for m in _ai_models(key) if m != pref][:5]
    if not cands:
        cands = ["gemini-2.5-flash-lite", "gemini-2.5-flash"]
    for model in cands:
        tried.append(model)
        r = requests.post(f"{_GL}/models/{model}:generateContent",
                          headers={"x-goog-api-key": key}, json=body, timeout=timeout)
        if r.status_code == 200:
            return r.json()
        last = r
        if r.status_code in (500, 503, 504):                 # Google перевантажений — ще раз за секунду, потім інша модель
            time.sleep(1.2)
            r = requests.post(f"{_GL}/models/{model}:generateContent", headers={"x-goog-api-key": key}, json=body, timeout=timeout)
            if r.status_code == 200:
                return r.json()
            last = r
            continue
        if r.status_code in (404, 429, 400) and ("not found" in r.text.lower() or r.status_code == 429
                                                 or "not supported" in r.text.lower()):
            continue
        break
    t, c = last.text, last.status_code
    print("[ai]", c, tried, t[:300])
    if c in (500, 503, 504):
        raise RuntimeError("сервери Google ШІ зараз перевантажені, спробуй ще раз за хвилину")
    if c == 429:
        raise RuntimeError("вичерпано безкоштовний ліміт запитів до ШІ (Google AI Studio), спробуй пізніше")
    if c == 403 and ("has not been used" in t or "SERVICE_DISABLED" in t):
        raise RuntimeError("у проєкті Google не увімкнено Generative Language API")
    if c in (400, 401, 403) and ("API key" in t or "API_KEY" in t or c != 400):
        raise RuntimeError(f"ключ ШІ не підходить ({c})")
    raise RuntimeError(f"помилка {c}")


def ai_json(prompt):
    """Запит до ШІ (Google Gemini). Ключ і модель — в адмін-панелі. Повертає dict або None."""
    if not ai_key():
        return None
    d = ai_generate({"contents": [{"role": "user", "parts": [{"text": prompt}]}],
                     "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}})
    txt = d["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(txt)


def _cards_sample(soup, n=2):
    """Кілька карток товарів (як їх бачить автоаналіз) — для ШІ."""
    cards, seen = [], set()
    for pe in _price_elements(soup):
        c = _card_of(pe)
        if c is not None and id(c) not in seen:
            seen.add(id(c))
            cards.append(c)
    ids = {id(c) for c in cards}
    cards = [c for c in cards if not any(id(d) in ids for d in c.find_all(True))]
    return cards[:n], len(cards)


def _repeat_blocks(soup, n=2):
    """Картки без впізнаваної ціни: батьківський блок з ≥4 однаковими дітьми, де є фото і посилання."""
    best, bc = None, 0
    for par in soup.find_all(True):
        kids = [k for k in par.find_all(recursive=False) if k.name not in ("script", "style")]
        if len(kids) < 4:
            continue
        sig = {}
        for k in kids:
            if k.find("img") is not None and k.find("a", href=True) is not None and re.search(r"\d", k.get_text()):
                sig.setdefault((k.name, _cls(k)), []).append(k)
        for v in sig.values():
            if len(v) > bc:
                best, bc = v, len(v)
    return (best or [])[:n]


def ai_selectors(job, soup, base, n):
    """ШІ дивиться на HTML двох карток і каже, де назва/ціна/фото/посилання. Перевіряємо на всій сторінці."""
    try:
        cards, _ = _cards_sample(soup, 2)
        if not cards:
            cards = _repeat_blocks(soup, 2)
        if not cards:
            return None
        a = ai_json("Ось HTML двох карток товарів з інтернет-магазину:\n" + "\n\n".join(_trim_html(c) for c in cards) +
                    "\n\nДай CSS-селектори. item — селектор однієї картки товару на сторінці (через класи або data-атрибути), решта — ВСЕРЕДИНІ картки. "
                    'Відповідай JSON: {"item":"","name":"","link":"","image":"","price":"поточна ціна","old_price":"стара (закреслена) ціна або порожньо"}')
        if a and a.get("item"):
            test = selector_parse(soup, {"base": base, "name": "x", "selectors": a})
            ok = [r for r in test if r["name"] and r["new_price"]]
            if len(ok) >= max(3, (n or 0) * .6):
                job.logm(f"🤖 ШІ знайшов, де в коді назва, ціна, фото: картка «{a['item']}» — {len(ok)} товарів ✓")
                return a
            job.logm(f"🤖 Селектори ШІ дали лише {len(ok)} товарів — лишаю автоаналіз")
    except Exception as e:
        job.logm(f"⚠ ШІ: {str(e)[:160]}")
    return None


def job_discover(url, name="", group="", color="", limit=None):
    """Новий магазин: знайти сторінку акцій, зрозуміти, де в коді назва/ціна/фото/посилання, скільки сторінок."""
    def fn(job):
        u = url.strip()
        if not u.startswith("http"):
            u = "https://" + u
        check_public_url(u)
        p = urlparse(u)
        base = f"{p.scheme}://{p.netloc}/"
        job.title = f"Новий магазин: {p.netloc}"
        use_ai = bool((load_admin()["site"].get("ai_key") or "").strip())
        job.logm(f"🌐 Відкриваю {p.netloc}…" + (" · 🤖 ШІ увімкнено" if use_ai else " · 🔎 автоаналіз (ключ ШІ не вказано)"))
        home, js0 = _soup_any(u)
        sname, scolor, logo, search = site_meta(home, base, bool(p.path.strip("/") or p.query))
        found = []                                   # (кількість товарів, url, soup, js, назва вкладки)
        sel = None
        n0 = len(parse_best(home, base, "x"))
        own = bool(p.path.strip("/") or p.query)     # користувач дав не головну, а конкретну сторінку
        if own and n0 < 4 and use_ai:                # товари є, але ціни незвичні — хай ШІ подивиться на картки
            sel = ai_selectors(job, home, base, None)
            if sel:
                n0 = len(selector_parse(home, {"base": base, "name": "x", "selectors": sel}))
        if own and n0 >= 4:
            found.append((n0, u, home, js0, "Ваше посилання"))
            job.logm(f"✓ Це сторінка з товарами: {n0} на першій сторінці — інші вкладки не перевіряю")
        else:
            if own:
                job.logm(f"На цій сторінці товарів не видно — шукаю вкладку з акціями на сайті")
                try:
                    root, _ = _soup_any(base, allow_js=False)
                    home = root
                    sname, scolor, logo, search = site_meta(root, base)
                except Exception:
                    pass
            links = promo_links(home, base)
            job.logm(f"🔗 Посилань, схожих на акції: {len(links)}" + (": " + ", ".join(f"«{t or u2}»" for _, u2, t in links[:5]) if links else ""))
            order = [u2 for _, u2, _ in links]
            if use_ai and len(links) > 1:
                try:
                    lst = "\n".join(f"{i}. {t} — {u2}" for i, (_, u2, t) in enumerate(links[:50]))
                    a = ai_json("Ти аналізуєш інтернет-магазин. Ось посилання з його головної сторінки:\n" + lst +
                                "\nЯке посилання веде на сторінку-СПИСОК з усіма акційними/знижковими товарами (не умови акції, не один товар, не стаття)? "
                                'Відповідай JSON: {"best": номер, "also": [номери ще 2 запасних]}')
                    if a:
                        pick = [a.get("best")] + list(a.get("also") or [])
                        ai_order = [links[i][1] for i in pick if isinstance(i, int) and 0 <= i < len(links)]
                        order = ai_order + [x for x in order if x not in ai_order]
                        job.logm(f"🤖 ШІ вибрав вкладку: {ai_order[0] if ai_order else '—'}")
                except Exception as e:
                    job.logm(f"⚠ ШІ: {str(e)[:160]}")
            for u2 in order[:5]:
                if job.cancel or (found and found[0][0] >= 12):
                    break
                try:
                    job.logm(f"… перевіряю {u2}")
                    s2, js2 = _soup_any(u2)
                    n2 = len(parse_best(s2, base, "x"))
                    job.logm(f"   товарів на сторінці: {n2}" + (" (через браузер)" if js2 else ""))
                    if n2 < 6:                       # можливо, це список акцій — заходимо в найкращу
                        for _, u3, t3 in promo_links(s2, base)[:2]:
                            if u3 in (u, u2) or u3 in order[:5]:
                                continue
                            s3, js3 = _soup_any(u3)
                            n3 = len(parse_best(s3, base, "x"))
                            job.logm(f"   ↳ «{t3 or u3}»: {n3} товарів")
                            if n3 > n2:
                                u2, s2, js2, n2 = u3, s3, js3, n3
                    if n2:
                        found.append((n2, u2, s2, js2, ""))
                        found.sort(key=lambda x: -x[0])
                except Exception as e:
                    job.logm(f"   ⚠ {str(e)[:120]}")
        if not found:
            raise RuntimeError("Не вдалось знайти сторінку з акційними товарами. Встав посилання на сторінку акцій вручну.")
        found.sort(key=lambda x: -x[0])
        n, purl, psoup, js, _ = found[0]
        job.logm(f"🏷 Сторінка акцій: {purl} — {n} товарів на першій сторінці")
        last, par = detect_pages(psoup, "a[href]", "page")
        for a in psoup.find_all("a", href=True):              # Bitrix: ?PAGEN_1=2
            m = re.search(r"[?&](PAGEN_\d+)=(\d+)", a["href"])
            if m:
                par = m.group(1)
                last = max(last, last_page(psoup, "a[href]", par))
        more = ""
        if last <= 1:
            for b in psoup.find_all(["button", "a"]):
                t = b.get_text(" ", strip=True).lower()
                if re.search(r"(показати|завантажити|показать|загрузить)\s+(ще|більше|еще|больше)|load more|show more", t):
                    more = f"{b.name}:has-text('{b.get_text(' ', strip=True)[:30]}')"
                    break
        lim = int(limit or CUSTOM_LIMIT)
        if last == 2:
            job.logm(f"📄 Сторінки йдуть далі (?{par}=2, 3…) — кінець знайду під час завантаження, візьму до {lim} товарів")
        else:
            job.logm(f"📄 Сторінок: {last}" + (f" (параметр ?{par}=)" if last > 1 else "") + (" · кнопка «показати ще»" if more else ""))
        if sel is None and use_ai:
            sel = ai_selectors(job, psoup, base, n)
        cfg = {"base": base, "name": (name or sname or p.netloc.replace("www.", "")).strip()[:30], "selectors": sel}
        rows = custom_parse(psoup, cfg)
        good = [r for r in rows if r["new_price"]]
        api = None
        if js and _SNIFF.get(purl):                  # сайт на JavaScript — шукаємо, звідки він бере товари
            try:
                job.logm(f"🛰 Сторінку малює JavaScript — шукаю, звідки вона бере товари ({len(_SNIFF[purl])} JSON-відповідей)…")
                ac = api_config(purl, str(psoup), _SNIFF[purl])
                if ac:
                    d1, it1 = api_fetch(ac, 1)
                    r1 = api_rows(ac, it1, cfg["name"], base)
                    r2 = api_rows(ac, api_fetch(ac, 2)[1], cfg["name"], base) if ac.get("page") else []
                    fresh = r2 and r2[0]["url"] != (r1[0]["url"] if r1 else None)
                    tot = _num(_get(d1, ac["total"])) if ac.get("total") else None
                    if len([r for r in r1 if r["new_price"]]) >= 4:
                        api = ac
                        good = [r for r in r1 if r["new_price"]]
                        job.logm(f"⚡ Знайшов API магазину: {len(r1)} товарів за запит"
                                 + (f", усього ~{int(tot)}" if tot else "") + (" · сторінки гортаються ✓" if fresh else "")
                                 + " — завантаження буде без браузера, швидко")
                        job.logm(f"   назва «{ac['name']}», ціни {', '.join(ac['prices'][:3])}"
                                 + (f", фото {ac['img'][:60]}" if ac['img'] else ", без фото"))
                        if tot and ac.get("page"):
                            last = max(2, -(-int(tot) // max(1, ac["per"])))
                    else:
                        job.logm(f"   API знайдено, але товари з нього не розпізнались ({len(r1)}) — лишаю браузер")
                else:
                    job.logm("   окремого API з товарами не знайдено — сторінки відкриватимуться в браузері")
            except Exception as e:
                job.logm(f"   ⚠ API не вийшло ({str(e)[:120]}) — лишаю браузер")
        job.logm(f"✅ Готово: розпізнано {len(good)} товарів, зі знижкою — {sum(1 for r in good if r['discount'])}")
        key = "c_" + re.sub(r"[^a-z0-9]+", "", p.netloc.lower().replace("www.", "").split(".")[0])[:20]
        job.result = {"key": key, "name": cfg["name"], "base": base, "host": p.netloc.replace("www.", ""),
                      "promo_url": purl, "promo_title": f"Акції {cfg['name']}", "param": par, "pages": last,
                      "js": js, "more": more, "search": search, "logo": logo,
                      "color": color or scolor or "#444444", "group": group or "home", "selectors": sel,
                      "count": len(good), "ai": bool(sel), "preview": good[:8], "limit": lim,
                      "open": last == 2 and not api, "api": api}
    return fn


def add_custom(c):
    need = ("key", "name", "base", "host", "promo_url")
    if not all(c.get(k) for k in need):
        raise RuntimeError("Неповні дані магазину")
    check_public_url(c["promo_url"])
    logo_data = c.get("logo_data") or ""
    c = {k: c.get(k) for k in need + ("promo_title", "param", "js", "more", "search", "logo", "color", "group", "selectors", "limit", "api")}
    if c.get("api"):
        if not isinstance(c["api"], dict) or not c["api"].get("url"):
            c["api"] = None
        else:
            check_public_url(c["api"]["url"])
    c["name"] = str(c["name"])[:30]
    c["key"] = re.sub(r"[^a-z0-9_]", "", str(c["key"]).lower())[:24] or "c_shop"
    try:
        c["limit"] = max(20, min(20000, int(c.get("limit") or CUSTOM_LIMIT)))
    except (TypeError, ValueError):
        c["limit"] = CUSTOM_LIMIT
    if not re.match(r"^#[0-9a-fA-F]{6}$", str(c.get("color") or "")):
        c["color"] = "#444444"
    m = re.match(r"^data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$", logo_data)
    if m:                                         # своє лого, яке користувач завантажив
        import base64
        raw = base64.b64decode(m.group(2))
        if len(raw) > 1_500_000:
            raise RuntimeError("Лого завелике (до 1,5 МБ)")
        LOGO_DIR.mkdir(exist_ok=True)
        ext = {"jpeg": "jpg"}.get(m.group(1), m.group(1))
        for old in LOGO_DIR.glob(c["key"] + ".*"):
            old.unlink()
        (LOGO_DIR / f"{c['key']}.{ext}").write_bytes(raw)
        c["logo"] = f"/logos/{c['key']}.{ext}?v={int(time.time())}"
    elif c.get("logo") and not str(c["logo"]).startswith(("http://", "https://", "/logos/")):
        c["logo"] = ""
    if c.get("group") not in ("food", "home", "beauty", "furniture", "clothes"):
        c["group"] = "home"
    with _custom_lock:
        lst = [x for x in load_custom() if x["key"] != c["key"]]
        if c["key"] in {s["key"] for s in STORES if not s.get("custom")}:
            c["key"] += "_u"
        c["added"] = datetime.now().isoformat(timespec="seconds")
        lst.append(c)
        save_custom(lst)
    register_custom(c)
    return c


for _c in load_custom():                          # магазини, додані раніше
    try:
        register_custom(_c)
    except Exception as _e:
        print("⚠ Магазин", _c.get("name"), "не підключено:", _e)


# ═════════════════════════ ПОТОКОВЕ ЗАВАНТАЖЕННЯ ═════════════════════════
_pstats = {}                 # url акції -> {"pages", "products", "approx", "more"}



# ─────────── журнал подій: усе важливе й усі помилки (з трасуванням) — у пам'яті й у Supabase ───────────
import traceback
from collections import deque
INSTANCE = uuid.uuid4().hex[:6]               # який саме екземпляр сервера (на Vercel їх буває кілька)
SRC = ("Vercel " + (os.environ.get("VERCEL_REGION") or "")).strip() if PUBLIC else "Mac"
LOG_RING = deque(maxlen=3000)
_log_q = deque(maxlen=5000)
_log_flusher = [None]


def log_event(level, msg, job=None, ctx=None, tb=None):
    """level: info | warn | error. Пишемо в пам'ять, у консоль і (якщо є секретний ключ) у таблицю logs у Supabase."""
    ev = {"t": datetime.now().astimezone().isoformat(timespec="seconds"), "level": level, "src": SRC, "inst": INSTANCE,
          "job": job, "msg": str(msg)[:2000], "ctx": ctx or None, "tb": (tb or None) and str(tb)[-6000:]}
    LOG_RING.append(ev)
    if level != "info":
        print(f"[{level.upper()}] {msg}" + (f"\n{tb}" if tb else ""))
    _log_q.append(ev)
    if level == "error" and PUBLIC and "notify" in globals():
        notify.on_error(msg)                  # адмін дізнається про збій у Telegram
    if _log_flusher[0] is None or not _log_flusher[0].is_alive():
        _log_flusher[0] = threading.Thread(target=_log_flush_loop, daemon=True)
        _log_flusher[0].start()


def _log_flush_loop():
    while True:
        time.sleep(2)
        _log_flush()
        if "notify" in globals():
            notify.drain()


def _log_flush():
    if not _log_q:
        return
    try:
        if not supa_on():
            return
    except Exception:
        return
    batch = []
    while _log_q and len(batch) < 500:
        batch.append(_log_q.popleft())
    try:
        supa_req("POST", "logs", data=json.dumps(batch, ensure_ascii=False, default=str).encode(),
                 headers={"Prefer": "return=minimal"})
    except Exception as e:
        print("журнал → Supabase:", str(e)[:200])


def log_exc(msg, job=None, ctx=None):
    log_event("error", f"{msg}: {sys.exc_info()[1]}", job=job, ctx=ctx, tb=traceback.format_exc())


class Job:
    def __init__(self):
        self.status = "running"
        self.error = None
        self.title = ""
        self.cancel = False
        self.save_partial = False # зупинили оновлення кнопкою «Зупинити і зберегти»
        self.started = time.time()
        self.limits = {}          # назва магазину -> ліміт товарів (немає / None — без обмежень)
        self.limit_total = None   # ліміт товарів усього
        self.events = []          # нові товари або {"url", "add_promo"}
        self.log = []
        self.seen = set()
        self.lock = threading.Lock()
        self.per = {}             # магазин -> лічильники
        self.append = False       # режим «доповнити базу» (продовжити з місця зупинки)
        self.resume = {}          # url списку -> {"page", "pages", "complete"} з минулих оновлень
        self.progress = {}        # те саме — що пройшли в цьому оновленні
        self.db_keys = set()      # ключі товарів, які вже є в tovars.json
        self.stats = {"promos_done": 0, "promos_total": 0, "pages_done": 0, "pages_total": 0,
                      "products_raw": 0, "products": 0, "products_total": 0, "approx": False}

    def ps(self, name):
        if name not in self.per:
            self.per[name] = {"name": name, "color": STORE.get(NAME2KEY.get(name, ""), {}).get("color", "#666"),
                              "promos_done": 0, "promos_total": 0, "pages_done": 0, "pages_total": 0,
                              "products": 0, "status": "run", "current": "", "more": False,
                              "errors": 0, "t_start": None, "t_end": None}
        return self.per[name]

    def add(self, name, **inc):
        with self.lock:
            p = self.ps(name)
            for k, v in inc.items():
                if k in self.stats:
                    self.stats[k] += v
                if k in p:
                    p[k] += v

    def cur(self, name, text):
        with self.lock:
            self.ps(name)["current"] = text or ""

    def logm(self, msg, ctx=None):
        self.log.append({"t": time.strftime("%H:%M:%S"), "m": msg})
        log_event("warn" if msg.startswith("⚠") else "info", msg, job=getattr(self, "id", None),
                  ctx=dict(ctx or {}, title=self.title) if (ctx or self.title) else None)
        if msg.startswith("⚠"):                       # рахуємо помилки по магазинах для адмін-панелі
            with self.lock:
                for n, p in self.per.items():
                    if n in msg:
                        p["errors"] += 1

    def full(self, name=None):
        """Чи досягнуто ліміту — загального або (якщо вказано) для магазину name."""
        if self.limit_total and self.stats["products"] >= self.limit_total:
            return True
        lim = self.limits.get(name) if name else None
        if lim and self.per.get(name, {}).get("products", 0) >= lim:
            return True
        return False

    def new_only(self, rows):
        """Товари, яких ще нема в базі (і які не зустрічались у цьому оновленні)."""
        return [r for r in rows if (r["url"] or (r["store"] + r["name"])) not in self.db_keys
                and (r["url"] or (r["store"] + r["name"])) not in self.seen]

    def halted(self, name=None):
        return self.cancel or self.full(name)

    def emit(self, rows, promo_title=None):
        """Повертає, скільки товарів відкинуто через ліміт (0 — сторінка взята повністю)."""
        dropped = 0
        with self.lock:
            self.stats["products_raw"] += len(rows)
            for r in rows:
                key = r["url"] or (r["store"] + r["name"])
                if key in self.seen:
                    if promo_title:
                        self.events.append({"url": key, "add_promo": promo_title})
                    continue
                if self.full(r["store"]):          # ліміт — зайві товари не беремо
                    dropped += 1
                    continue
                self.seen.add(key)
                r = dict(r, key=key)
                r["promo"] = r.get("promo") or promo_title or ", ".join(sorted(_promo_of.get(r["url"], [])))
                c = _cat_of.get(r["url"])
                if c:
                    r.update(c)
                self.events.append(r)
                self.stats["products"] += 1
                self.ps(r["store"])["products"] += 1
        return dropped

    def snapshot(self):
        cur = [f"{p['name']}: {p['current']}" for p in self.per.values() if p["current"]]
        return {"stats": dict(self.stats), "current": cur, "per": [dict(p) for p in self.per.values()],
                "elapsed": int(time.time() - self.started), "stopping": self.cancel and self.status == "running",
                "limits": {"stores": self.limits, "total": self.limit_total},
                "is_update": bool(getattr(self, "keep", False))}


def parse_count(soup, n1, last):
    el = soup.select_one(".product-search-count-bottom")
    if el:
        c = to_float(el.get_text(" ", strip=True))
        if c and n1 <= c <= last * max(n1, 1):
            return int(c)
    return None


def fetch_listing(job, url, label, on_rows, key, single=False):
    """Сторінка 1 → номер останньої → ?page=2..N паралельно (або «Завантажити ще» у браузері).
    Кожна сторінка одразу йде в таблицю. single=True — тільки ця одна сторінка."""
    ad = adapter(key, url)
    parser, par, name = ad["parser"], ad.get("param", "page"), store_name(key, url)
    ck = ("L1:" if single else "L:") + url
    hit = _cache.get(ck)
    if hit and time.time() - hit[0] < CACHE_TTL:
        d = hit[1]
        job.add(name, pages_total=d["pages"], products_total=d["count"])
        for p in sorted(d["by_page"]):
            on_rows(d["by_page"][p], d["title"])
            job.add(name, pages_done=1)
        job.logm(f"{label}: {d['pages']} стор., {d['count']} товарів (з кешу)")
        return d

    if ad.get("more") and not single and HAS_PW:
        try:
            return fetch_with_browser(job, url, label, on_rows, key, ad, ck)
        except Exception as e:
            job.logm(f"⚠ {label}: браузер не запустився ({str(e)[:120]}) — вантажу без нього, лише першу порцію")

    p1 = page_of(url, par) or 1
    job.cur(name, f"сторінка {p1} · {label}")
    api = ad.get("api")
    if api:                                          # магазин з API (Сільпо): JSON замість HTML
        first, rows1 = api(url)
        title = ""
    else:
        first, rows1 = page_rows(ad, url)
        title = h1_text(first)
    last, page_url = 1, None
    if not single:
        if ad.get("pages"):
            last, page_url = ad["pages"](first, url, len(rows1))
        else:
            last, par = detect_pages(first, ad["pager"], par)
    if page_url is None:
        page_url = lambda p: with_page(url, p, par)
    if not rows1 and not api:
        dbg = DATA / f"debug_{key}.html"
        try:
            dbg.write_text(str(first), encoding="utf-8")
        except OSError:
            pass
        job.logm(f"⚠ {label}: на сторінці товарів не знайдено, HTML збережено в {dbg.name}")
    count = (first.get("total") if api else parse_count(first, len(rows1), last))
    estimate = count if count is not None else last * len(rows1)
    if not single and url not in _pstats:          # цифри для головної — з того, що вже завантажили
        _pstats[url] = {"pages": last, "products": estimate, "approx": count is None and last > 1, "more": False}
    job.add(name, pages_total=last, pages_done=1, products_total=estimate)
    if count is None and last > 1:
        job.stats["approx"] = True

    def get_rows(p):
        return api(page_url(p))[1] if api else page_rows(ad, page_url(p))[1]

    # ── режим «доповнити базу»: продовжуємо з місця, де зупинились минулого разу ──
    plan = resume_plan(job, url, last, rows1) if not single else None
    by_page = {1: rows1}
    full_pages = set()                               # сторінки, товари яких узяті повністю (не обрізані лімітом)
    if plan is None:
        if not on_rows(rows1, title):
            full_pages.add(1)
        job.logm(f"{label}: стор. {p1}{'' if single else '/' + str(last)} — {len(rows1)} товарів")
        forward, base = range(2, last + 1), 1
    else:
        new1 = job.new_only(rows1)
        if not on_rows(new1, title):
            full_pages.add(1)
        mode, P = plan
        if mode == "skip":
            job.logm(f"↷ {label}: уже була завантажена повністю, на 1-й сторінці нових товарів нема — пропускаю")
            job.add(name, pages_total=1 - last, products_total=len(rows1) - estimate)
            job.progress[url] = {"page": last, "pages": last, "complete": True, "t": time.time()}
            return {"title": title, "pages": last, "count": len(rows1), "by_page": by_page}
        if mode == "full":
            job.logm(f"{label}: на 1-й сторінці {len(new1)} нових товарів — перевіряю всі {last} стор.")
            forward, base = range(2, last + 1), 1
        else:
            P = min(P, last)
            job.logm(f"⏩ {label}: минулого разу дійшли до стор. {P} з {last} — перевіряю її і назад, потім далі")
            p, base = P, P
            while p >= 2 and not job.halted(name):
                job.cur(name, f"перевірка стор. {p} · {label}")
                try:
                    rows = get_rows(p)
                except Exception as e:
                    job.logm(f"⚠ {label}: стор. {p} — помилка: {e}")
                    break
                by_page[p] = rows
                new = job.new_only(rows)
                if on_rows(new, title):
                    break                                # ліміт — далі не перевіряємо
                job.add(name, pages_done=1, pages_total=1)
                if not new:
                    job.logm(f"✓ {label}: стор. {p} — усі {len(rows)} товарів уже в базі, йду далі зі стор. {P + 1}")
                    break
                job.logm(f"＋ {label}: стор. {p} — {len(new)} товарів не було в базі, додав; перевіряю стор. {p - 1}")
                p -= 1
            job.add(name, pages_done=P - 1, pages_total=0)      # сторінки до P вважаємо пройденими
            forward = range(P + 1, last + 1)

    pause = ad.get("delay", 0)              # деякі сайти (Ашан) блокують, якщо качати сторінки надто швидко

    def fetch(p):
        if job.halted(name):
            return p, None
        job.cur(name, f"сторінка {p} з {last} · {label}")
        for attempt in range(3):
            if pause:
                time.sleep(pause * (1 + 2 * attempt))
            try:
                return p, get_rows(p)
            except Exception as e:
                if "403" in str(e) and attempt < 2:
                    continue                        # Cloudflare: зачекати довше і спробувати ще
                job.logm(f"⚠ {label}: стор. {p} — помилка: {e}")
                return p, None

    if len(forward):
        with ThreadPoolExecutor(ad.get("workers", MAX_WORKERS)) as ex:
            for fut in as_completed([ex.submit(fetch, p) for p in forward]):
                p, rows = fut.result()
                if rows is None:
                    continue
                by_page[p] = rows
                if not on_rows(rows, title):
                    full_pages.add(p)
                job.add(name, pages_done=1)
                job.logm(f"{label}: стор. {p}/{last} — {len(rows)} товарів")

    if not single and getattr(job, "keep", False) and done_ok(base, full_pages):    # запам'ятовуємо, до якої сторінки дійшли
        done = base if (base > 1 or 1 in full_pages) else 0
        while done + 1 in full_pages:
            done += 1
        job.progress[url] = {"page": done, "pages": last, "complete": done >= last, "t": time.time()}

    if ad.get("more") and not single and rows1:
        job.logm(f"⚠ {label}: на сайті кнопка «Завантажити ще» — щоб завантажились УСІ товари, "
                 f"встанови Playwright (див. консоль). Зараз показано лише першу порцію.")
        with job.lock:
            job.ps(name)["more"] = True

    real = sum(len(v) for v in by_page.values())
    job.add(name, products_total=real - estimate)
    data = {"title": title, "pages": last, "count": real, "by_page": by_page}
    if plan is None and not job.cancel and len(by_page) == last:
        _cache[ck] = (time.time(), data)
        if not single and not ad.get("more"):
            _pstats[url] = {"pages": last, "products": real, "approx": False, "more": False}
    return data


def done_ok(base, full_pages):
    return base > 1 or 1 in full_pages


def resume_plan(job, url, last, rows1):
    """None — звичайне завантаження; ("skip", N) / ("full", 1) / ("resume", P) — для «доповнити базу»."""
    if not getattr(job, "append", False):
        return None
    pr = job.resume.get(url)
    if not pr:
        return ("full", 1) if job.new_only(rows1) or last > 1 else ("skip", last)
    if pr.get("complete") or pr.get("page", 1) >= last:
        return ("full", 1) if job.new_only(rows1) else ("skip", last)
    return ("resume", max(1, int(pr.get("page", 1))))


def fetch_with_browser(job, url, label, on_rows, key, ad, ck):
    name = store_name(key, url)
    job.cur(name, f"відкриваю у браузері · {label}")
    seen, by_page, state = set(), {}, {"title": ""}
    job.add(name, pages_total=1)

    def on_batch(html, clicks):
        soup = mksoup(html)
        if not state["title"]:
            state["title"] = h1_text(soup)
        new = [r for r in ad["parser"](soup) if (r["url"] or r["name"]) not in seen]
        seen.update(r["url"] or r["name"] for r in new)
        if clicks:
            job.add(name, pages_total=1)
        job.add(name, pages_done=1, products_total=len(new))
        by_page[clicks + 1] = new
        on_rows(new, state["title"])
        job.logm(f"{label}: {'перша порція' if not clicks else f'«Завантажити ще» ×{clicks}'} — +{len(new)} товарів")

    try:
        browser_listing(job, url, label, name, ad, on_batch)
    except Exception as e:
        if not by_page:
            job.add(name, pages_total=-1)
            raise
        job.logm(f"⚠ {label}: браузер — помилка: {str(e)[:200]}")
    real = sum(len(v) for v in by_page.values())
    data = {"title": state["title"], "pages": len(by_page), "count": real, "by_page": by_page}
    if not job.cancel:
        _cache[ck] = (time.time(), data)
        _pstats[url] = {"pages": len(by_page), "products": real, "approx": False, "more": True}
    return data


def run_listing(job, key, url, title="", single=False, is_promo=True, fields=None, keep=None):
    name = store_name(key, url)
    label = f"«{title}»" if title else (urlparse(url).path or "/")

    def on_rows(rows, page_title):
        if keep:                                 # фільтр (напр. точна фраза в пошуку)
            rows = [r for r in rows if keep(r)]
        t = (title or page_title) if is_promo else None
        if fields:
            for r in rows:
                _cat_of[r["url"]] = fields
        if t:
            for r in rows:
                _promo_of.setdefault(r["url"], set()).add(t)
        return job.emit(rows, t)
    return fetch_listing(job, url, f"{name} {label}", on_rows, key, single)


def run_store_all(job, key):
    name = store_name(key)
    with job.lock:
        job.ps(name)["t_start"] = time.time()
    try:
        _run_store_all(job, key, name)
    finally:
        with job.lock:
            job.ps(name)["t_end"] = time.time()


def run_extra(job, key, name):
    """Додаткові сторінки магазину (бренди Brocard, категорії Ашану): лише товари зі знижкою, яких не було в акціях."""
    ad = ADAPTERS.get(key) or {}
    try:
        urls, fails = (ad["extra"]() if ad.get("extra") else []), 0
    except Exception as e:
        job.logm(f"⚠ {name}: не вдалося отримати додаткові сторінки — {e}")
        return
    keep = lambda r: r["old_price"] and r["new_price"] and r["old_price"] > r["new_price"] and r["url"] not in job.seen
    for url in urls:
        if job.halted(name) or fails >= 3:
            break
        pr = job.resume.get(url) or {}
        if pr.get("complete") and time.time() - pr.get("t", 0) < 7200:     # узяли в попередній частині цього оновлення
            continue
        try:
            run_listing(job, key, url, single=True, is_promo=False, keep=keep)      # це не акція, тож назви акції не ставимо
            fails = 0
        except Exception as e:
            fails += 1
            job.logm(f"⚠ {name}: {url} — помилка: {e}")
            continue
        job.progress[url] = {"page": 1, "pages": 1, "complete": True, "t": time.time()}
        time.sleep(0.5)


def _run_store_all(job, key, name):
    job.cur(name, "список акцій")
    try:
        promos = get_store_promos(key)
    except Exception as e:
        job.logm(f"⚠ {name}: не вдалося отримати список акцій — {e}")
        with job.lock:
            job.ps(name).update(status="err", current="")
        return
    job.add(name, promos_total=len(promos))
    job.logm(f"{name}: знайдено акцій: {len(promos)}")
    for i, p in enumerate(promos, 1):
        if job.halted(name):
            if job.full(name) and not job.cancel:
                job.logm(f"✋ {name}: досягнуто ліміту товарів — решту акцій пропускаю")
            break
        try:
            run_listing(job, key, p["url"], p["title"])
        except Exception as e:
            job.logm(f"⚠ {name} «{p['title']}» — помилка: {e}")
        job.add(name, promos_done=1)
        job.logm(f"{name}: «{p['title']}» завантажено ({i}/{len(promos)})")
    run_extra(job, key, name)
    with job.lock:
        job.ps(name).update(status="done", current="")


# ═════════════════════════ ЛІЧИЛЬНИКИ НА ГОЛОВНІЙ ═════════════════════════
_stats_started = {}
_stats_err = {}


def promo_quick_stats(key, p):
    """Відкриває лише першу сторінку акції: скільки сторінок і (приблизно) скільки товарів."""
    ad = ADAPTERS[key]
    if key == "kopiyochka":
        data, rows = kop_api_page(p["url"])
        return {"pages": data["pages"], "products": data["total"], "approx": False, "more": False}
    soup, rows = page_rows(ad, p["url"])
    last, _ = detect_pages(soup, ad["pager"], ad.get("param", "page"))
    count = parse_count(soup, len(rows), last)
    more = bool(ad.get("more")) and soup.select_one(ad["more"].split(",")[0].strip()) is not None
    if last == 1:
        return {"pages": 1, "products": len(rows), "approx": more, "more": more}
    return {"pages": last, "products": count or len(rows) * last, "approx": count is None, "more": False}


def ensure_stats(key):
    st = _stats_started.get(key)
    if st and time.time() - st < CACHE_TTL:
        return
    _stats_started[key] = time.time()

    def run():
        try:
            promos = get_store_promos(key)
            _stats_err.pop(key, None)
        except Exception as e:
            _stats_err[key] = str(e)[:200]
            _stats_started.pop(key, None)
            return
        todo = [p for p in promos if p["url"] not in _pstats]

        def one(p):
            while busy_jobs():                      # поки йде велике завантаження — не заважаємо
                time.sleep(2)
            if p["url"] in _pstats:                 # уже пораховано під час завантаження
                return
            try:
                _pstats[p["url"]] = promo_quick_stats(key, p)
            except Exception:
                _pstats[p["url"]] = {"error": True}
        with ThreadPoolExecutor(2) as ex:
            list(ex.map(one, todo))
    threading.Thread(target=run, daemon=True).start()


def overview():
    out = {}
    for s in STORES:
        if not s["ready"]:
            continue
        k = s["key"]
        ensure_stats(k)
        hit = _cache.get("promos:" + k)
        promos = ADAPTERS[k].get("promos_static") or (hit[1] if hit else None)
        if promos is None:
            out[k] = {"promos": None, "products": 0, "known": 0, "approx": True, "error": _stats_err.get(k)}
            continue
        known = [_pstats[p["url"]] for p in promos if p["url"] in _pstats and "error" not in _pstats[p["url"]]]
        done = sum(1 for p in promos if p["url"] in _pstats)
        out[k] = {"promos": len(promos), "products": sum(x["products"] for x in known), "known": done,
                  "errors": done - len(known),
                  "approx": done < len(promos) or any(x["approx"] for x in known)}
    return out


# ═════════════════════════ ЗАДАЧІ ═════════════════════════
_jobs = {}


def busy_jobs():
    return any(j.status == "running" for j in list(_jobs.values()))


def start_job(fn, on_done=None, keep=False, jid=None):
    jid = jid if jid and re.fullmatch(r"[a-f0-9]{10}", jid) and jid not in _jobs else uuid.uuid4().hex[:10]
    job = Job()
    job.id = jid
    job.on_done = on_done
    job.keep = keep
    _jobs[jid] = job

    def run():
        final = "done"
        try:
            fn(job)
            final = "cancelled" if job.cancel else "done"
        except Exception as e:
            job.error = f"{type(e).__name__}: {e}"
            final = "error"
            job.log.append({"t": time.strftime("%H:%M:%S"), "m": f"⚠ Помилка: {job.error}"})
            log_exc("Задача впала", job=jid, ctx={"title": job.title})
        if job.on_done:
            try:
                job.on_done(job)
            except Exception as e:
                job.log.append({"t": time.strftime("%H:%M:%S"), "m": f"⚠ Помилка під час збереження: {type(e).__name__}: {e}"})
                log_exc("Помилка під час збереження", job=jid, ctx={"title": job.title})
        if final != "error":
            job.logm("Зупинено" if job.cancel else "Готово ✓")
        job.status = final                   # статус міняємо в самому кінці — після збереження в базу
        with job.lock:
            for p in job.per.values():
                p["current"] = ""
                if p["status"] == "run":
                    p["status"] = "done"
        log_event("error" if final == "error" else "info", f"Задача завершилась: {final}", job=jid,
                  ctx={"title": job.title, "secs": int(time.time() - job.started), "products": job.stats.get("products")})
    log_event("info", "Задача запущена", job=jid, ctx={"fn": getattr(fn, "__name__", "")})
    threading.Thread(target=run, daemon=True).start()
    if supa_on() and (PUBLIC or getattr(_tl, "from_queue", False)):
        job_heartbeat(job)
    return jid


def _finish(job, name):
    with job.lock:
        job.ps(name).update(status="done", current="")


def job_promo(key, url, title):
    def fn(job):
        name = store_name(key)
        job.title = f"{name} — {title}"
        job.add(name, promos_total=1)
        job.logm(f"Старт: {job.title}")
        run_listing(job, key, url, title)
        job.add(name, promos_done=1)
        _finish(job, name)
    return fn


def job_stores(keys):
    def fn(job):
        names = ", ".join(store_name(k) for k in keys)
        if not job.title:
            job.title = f"Усі товари: {names}" if len(keys) > 1 else f"Усі акції {names}"
        for k in keys:
            job.ps(store_name(k))
        job.logm(f"Старт: {names} — паралельно" if len(keys) > 1 else f"Старт: {names}")
        threads = [threading.Thread(target=run_store_all, args=(job, k), daemon=True) for k in keys]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    return fn


def job_url(url):
    """Довільне посилання: магазин визначаємо за адресою.
    ?page=N / ?p=N (N≥2) — тільки ця сторінка; без номера або 1 — усі сторінки."""
    def fn(job):
        nonlocal url
        key = detect_store(url) or "web"
        name = store_name(key, url)
        ad = ADAPTERS.get(key, {})
        par = adapter(key, url).get("param", "page")
        single = (page_of(url, par) or 1) > 1
        if ad.get("normalize"):
            url, single = ad["normalize"](url)
        path = urlparse(url).path.rstrip("/").lower()
        if ad.get("promos_url") and not single and \
                path == urlparse(ad["promos_url"]).path.rstrip("/").lower():
            job.title = f"Усі акції {name}"
            job.logm(f"Старт: це сторінка зі списком акцій — вантажу всі акції {name}")
            run_store_all(job, key)
            return
        is_promo = any(w in path for w in ("promo", "akcz", "/news/", "categorys", "action")) or (key == "avrora" and path == "")
        title = "Суперпропозиція" if key == "avrora" and path == "" else ""
        job.title = url
        job.add(name, promos_total=1)
        job.logm(f"Старт: {name} · {'тільки ця одна сторінка' if single else 'усі сторінки'}")
        data = run_listing(job, key, url, title, single=single, is_promo=is_promo)
        job.add(name, promos_done=1)
        _finish(job, name)
        job.title = f"{name} — {title or data['title'] or url}" + (" (одна сторінка)" if single else "")
    return fn


_QUOTES = "\"'«»„“”"


def norm_text(s):
    """Для порівняння: малі літери, однакові апострофи, ё→е, усе, крім букв і цифр, — пробіл."""
    s = (s or "").lower().replace("ё", "е").replace("’", "'").replace("ʼ", "'").replace("`", "'")
    return " ".join(re.sub(r"[^\w']+", " ", s).split())


def parse_query(q):
    """Розумний пошук: «.old spice» або "old spice" — шукати саме фразу (слова поруч і в такому порядку)."""
    q = (q or "").strip()
    phrase = False
    if q.startswith("."):
        phrase, q = True, q[1:].strip()
    if len(q) >= 2 and q[0] in _QUOTES and q[-1] in _QUOTES:
        phrase, q = True, q[1:-1].strip()
    return q, phrase


def name_matches(name, q, phrase):
    n, t = f" {norm_text(name)} ", norm_text(q)
    if not t:
        return True
    if phrase:
        return f" {t}" in n
    return all(w in n for w in t.split())


def job_search(query, keys):
    """Пошук на сайтах магазинів — паралельно, з усіма сторінками результатів."""
    query, phrase = parse_query(query)

    def fn(job):
        names = ", ".join(store_name(k) for k in keys)
        job.title = f"Пошук «{query}» — {names}"
        for k in keys:
            job.add(store_name(k), promos_total=1)
        job.logm(f"Старт: пошук «{query}» на сайтах: {names}"
                 + (" · 🎯 точна фраза: лише товари, де ці слова стоять поруч" if phrase else ""))

        def one(k):
            name = store_name(k)
            with job.lock:
                job.ps(name)["t_start"] = time.time()
            try:
                run_listing(job, k, ADAPTERS[k]["search"](query), f"пошук «{query}»", is_promo=False,
                            keep=(lambda r: name_matches(r["name"], query, True)) if phrase else None)
            except Exception as e:
                job.logm(f"⚠ {name}: пошук — помилка: {e}")
                with job.lock:
                    job.ps(name)["status"] = "err"
            job.add(name, promos_done=1)
            with job.lock:
                p = job.ps(name)
                p["t_end"] = time.time()
                p["current"] = ""
                if p["status"] == "run":
                    p["status"] = "done"
        threads = [threading.Thread(target=one, args=(k,), daemon=True) for k in keys]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
    return fn


_s1_cache = {}                                   # (магазин, запит) -> (час, відповідь)
SEARCH1_LIMIT = 150                              # скільки товарів максимум з одного магазину на запит


def save_found(out):
    """Знайдене пошуком у магазині → у базу: нові товари додаються, акційні не змінюються (SQL found_add).
    out — лише відповідь, яку сервер сам отримав від магазину; з браузера сюди нічого не потрапляє."""
    if not supa_on() or out.get("via") == "db" or not out.get("rows"):
        return
    seen = datetime.now(ZoneInfo("Europe/Kyiv")).replace(tzinfo=None).isoformat(timespec="seconds")

    def run():
        try:
            rows = [supa_row(dict(r, seen=seen), None, "search") for r in out["rows"]]
            n = supa_req("POST", "rpc/found_add", data=json.dumps({"p_rows": rows}, ensure_ascii=False).encode()).json()
            if n:
                log_event("info", f"Пошук додав у базу: {out.get('name')}, нових товарів {n}")
        except Exception:
            log_exc("Знайдене пошуком → у базу")
    t = threading.Thread(target=run, daemon=True)
    t.start()
    t.join(6)                                    # база не відповідає — людина не чекає довше


def search_store(k, q):
    """Живий пошук в одному магазині; знайдене одразу потрапляє в базу."""
    out = search_via_mac(k, q) if PUBLIC and k in MAC_SEARCH and supa_on() else search_one(k, q)
    for r in out.get("rows") or []:
        r["key"] = pkey(r)
    save_found(out)
    return out


def api_search1():
    """Пошук в ОДНОМУ магазині — одразу у відповіді, без фонових завдань (так працює і на Vercel).
    Сторінка шле такі запити в усі магазини паралельно й показує результати по мірі приходу."""
    k = request.args.get("store", "")
    q = " ".join(request.args.get("q", "").split())[:80]
    if k not in ADAPTERS or not ADAPTERS[k].get("search") or len(q) < 2:
        return jsonify({"store": k, "rows": [], "error": "немає пошуку"}), 400
    ck = (k, q.lower())
    hit = _s1_cache.get(ck)
    if hit and time.time() - hit[0] < 600:
        return jsonify(hit[1])
    out = search_store(k, q)
    if out.get("rows") or not out.get("error"):
        if len(_s1_cache) > 300:
            _s1_cache.clear()
        _s1_cache[ck] = (time.time(), out)
    return jsonify(out)


# ═════════════════════════ ШІ-ПОМІЧНИК ПОКУПЦЯ (чат на сайті) ═════════════════════════
_ai_rate = {}
AI_COLS = "key,store,name,new_price,old_price,discount,image,url,volume,unit_price,unit_label,promo,category,subcategory,until,pop"
AI_SYSTEM = """Ти — ШІ-помічник сайту «Акції», який збирає акційні товари з магазинів України (АТБ, Сільпо, Varus, Фора, Ева, Аврора, аптеки тощо).
Твоя мета — знайти людині НАЙВИГІДНІШІ товари і пояснити, де і як їх купити.
Правила:
- Завжди шукай через інструменти, нічого не вигадуй: ціни, магазини й наявність — лише з результатів інструментів.
- Спершу search_db (база акцій сайту). Якщо там мало або нічого — search_live (живий пошук на сайтах магазинів, повільніше).
- Шукай коротко: 1–3 ключових слова (назва товару, бренд), без зайвого. Пробуй синоніми й інші форми слова, якщо порожньо.
- Для списку покупок / рецепта (напр. «на борщ») розбий на інгредієнти й шукай кожен окремо, далі склади кошик з найдешевших варіантів і порахуй суму.
- Порівнюй ціну за одиницю (за кг / л / шт — поле unit), а не лише ціну упаковки; зважай на знижку і до якої дати діє акція.
- Якщо бракує важливого (бюджет, бренд, скільки треба, в яких магазинах людина буває / яке місто) — постав ОДНЕ коротке уточнення, але одразу дай найкращі варіанти з того, що вже є.
- Якщо людина назвала магазини, бюджет чи бренд — передавай це в інструменти (stores, max_price, brand).
- Коли радиш товар — став його позначку в квадратних дужках, напр. [P3] (лише позначки з результатів).
- Наприкінці ЗАВЖДИ виклич show_products з УСІМА підхожими товарами, які знайшов (людина хоче бачити всі варіанти), і сам обери sort: для їжі, напоїв, побутової хімії — unit (ціна за л/кг), для решти — discount. У тексті назви 2–4 найвигідніші.
- Якщо людина просить різні товари чи бренди («пепсі чи колу») — шукай кожен окремо або через «|»: search_db(query="пепсі | кока-кола | кола"). Розмір (2л, 500 г) додавай у запит — він підніме товари такого об'єму.
- Коли варто показати людині всі результати пошуку на сайті — виклич show_search.
- Пиши українською, коротко й по-людськи: 2–6 речень або короткий список. Без markdown-заголовків."""
AI_TOOLS = [
    {"name": "search_db", "description": "Пошук акційних товарів у базі сайту (всі магазини). Повертає товари з позначками P1, P2…",
     "parameters": {"type": "OBJECT", "properties": {
         "query": {"type": "STRING", "description": "1–3 ключові слова: товар і/або бренд"},
         "max_price": {"type": "NUMBER", "description": "максимальна ціна, грн"},
         "min_price": {"type": "NUMBER", "description": "мінімальна ціна, грн"},
         "stores": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "назви магазинів, якщо людина їх назвала"},
         "sort": {"type": "STRING", "enum": ["price", "discount", "unit_price"], "description": "як сортувати (за замовчуванням ціна за одиницю)"},
         "limit": {"type": "INTEGER", "description": "скільки повернути, до 60"}}, "required": ["query"]}},
    {"name": "search_live", "description": "Живий пошук на сайтах магазинів (повільно, ~10–25 с). Коли в базі нічого не знайшлось.",
     "parameters": {"type": "OBJECT", "properties": {
         "query": {"type": "STRING"}, "stores": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "до 6 магазинів; порожньо — найбільші"}},
         "required": ["query"]}},
    {"name": "list_stores", "description": "Список магазинів на сайті і скільки в кожному акцій", "parameters": {"type": "OBJECT", "properties": {}}},
    {"name": "show_products", "description": "ОБОВ'ЯЗКОВО в кінці: показати людині картки ВСІХ знайдених підхожих товарів (не лише 2–3 — усі релевантні, до 60), без сторонніх (напр. для «кола» — без цукерок, косметики, алкоголю, якщо їх не просили). sort — як упорядкувати, щоб найвигідніше було першим.",
     "parameters": {"type": "OBJECT", "properties": {
         "ids": {"type": "ARRAY", "items": {"type": "STRING"}, "description": "позначки P1, P2… усіх підхожих товарів"},
         "sort": {"type": "STRING", "enum": ["unit", "discount", "price"], "description": "unit — за ціною за кг/л/шт (для продуктів, напоїв, побутової хімії); discount — за найбільшою знижкою (одяг, техніка, косметика); price — за ціною"}},
         "required": ["ids", "sort"]}},
    {"name": "show_search", "description": "Показати людині на сайті результати пошуку за цим запитом (з'явиться кнопка)",
     "parameters": {"type": "OBJECT", "properties": {"query": {"type": "STRING"}}, "required": ["query"]}},
]


def _ai_stem(w):
    w = re.sub(r"[^\w'’-]", "", w.lower())
    return w[:max(4, len(w) - 2)] if len(w) > 5 else w


def _store_keys(names):
    out = []
    for n in names or []:
        n = str(n).strip().lower()
        for st in STORES:
            if n and (n in st["name"].lower() or n == st["key"] or st["name"].lower() in n):
                out.append(st)
    return out


_TL = dict(zip("абвгґдезиіїйклмнопрстуфьхцчшщюяєж", ["a","b","v","h","g","d","e","z","y","i","i","y","k","l","m","n","o","p","r","s","t","u","f","","kh","ts","ch","sh","shch","yu","ya","ye","zh"]))
_LT = [("shch","щ"),("sch","щ"),("sh","ш"),("ch","ч"),("zh","ж"),("kh","х"),("ts","ц"),("yu","ю"),("ya","я"),("a","а"),("b","б"),("c","к"),("d","д"),("e","е"),("f","ф"),("g","г"),("h","х"),("i","і"),("j","й"),("k","к"),("l","л"),("m","м"),("n","н"),("o","о"),("p","п"),("q","к"),("r","р"),("s","с"),("t","т"),("u","у"),("v","в"),("w","в"),("x","кс"),("y","і"),("z","з")]
_SIZE_RE = re.compile(r"^(\d+(?:[.,]\d+)?)\s*(л|l|мл|ml|г|g|гр|кг|kg|шт)\.?$", re.I)


def _ai_variants(w):
    """Варіанти слова для пошуку в назвах: корінь з різними закінченнями + латиницею/кирилицею (пепсі → pepsi, cola → кола)."""
    w = re.sub(r"[^\w'’-]", "", w.lower())
    if len(w) < 2:
        return []
    out = set()
    cyr = bool(re.search(r"[а-яіїєґ]", w))
    if cyr:
        root = re.sub(r"(ами|ями|ою|ею|ів|ей|ам|ям|ах|ях|а|я|у|ю|и|і|ї|е|о|ь|й)$", "", w) if len(w) > 3 else w
        if len(root) >= 6:
            out.add(root)
        else:
            out.add(w)
            if root != w and len(root) >= 3:
                out.update(root + e for e in ("а", "у", "и", "і", "я", "ю"))
        lat = "".join(_TL.get(ch, ch) for ch in w)
        latr = "".join(_TL.get(ch, ch) for ch in root)
        for x in {lat, latr if len(latr) >= 5 else lat}:
            if len(x) >= 3:
                out.add(x)
                if "k" in x:
                    out.add(x.replace("k", "c"))
                if x.endswith("u") and len(x) >= 4:            # колу → cola
                    out.add(x[:-1].replace("k", "c") + "a")
    else:
        out.add(w)
        c = w
        for a_, b_ in _LT:
            c = c.replace(a_, b_)
        out.add(c)
    return [x for x in out if len(x) >= 3][:10]


def _ai_size(q):
    m = None
    for t in q.split():
        m = _SIZE_RE.match(t) or m
    if not m:
        m = re.search(r"(\d+(?:[.,]\d+)?)\s*(л|мл|кг|г)\b", q)
    if not m:
        return None
    v, u = float(m.group(1).replace(",", ".")), m.group(2).lower()
    return (v / 1000, "л") if u in ("мл", "ml") else (v / 1000, "кг") if u in ("г", "g", "гр") else (v, "кг" if u in ("кг", "kg") else "л" if u in ("л", "l") else u)


def ai_rank(rows):
    """Найвигідніше вгорі: якщо в більшості є ціна за кг/л — за нею, інакше за знижкою."""
    lab = Counter(r.get("unit_label") for r in rows if r.get("unit_price") and r.get("unit_label") not in (None, "за 1 шт"))
    if lab:
        main, n = lab.most_common(1)[0]
        if n >= max(2, len(rows) * 0.4):
            same = sorted([r for r in rows if r.get("unit_label") == main and r.get("unit_price")], key=lambda r: (float(r["unit_price"]), -(r.get("discount") or 0)))
            rest = sorted([r for r in rows if r not in same], key=lambda r: (-(r.get("discount") or 0), r.get("new_price") or 1e9))
            return same + rest, "unit"
    return sorted(rows, key=lambda r: (-(r.get("discount") or 0), r.get("new_price") or 1e9)), "discount"


def _ai_db_query(token_vars, a, limit):
    f = [("select", AI_COLS), ("limit", str(limit))]
    # кожне слово — окремий фільтр (PostgREST об'єднує їх через І); \m — початок слова, щоб «кола» не ловила «шоколад»,
    # а короткі слова ще й з \M (кінець слова), щоб «кола» не ловила «колаген»
    for vs in token_vars:
        vs = [re.sub(r"[^\w'’-]", "", v) for v in vs]
        short = [v for v in vs if v and len(v) < 6]
        long_ = [v for v in vs if len(v) >= 6]
        parts = ([f"\\m({'|'.join(short)})\\M"] if short else []) + ([f"\\m({'|'.join(long_)})"] if long_ else [])
        f.append(("name", "imatch." + ("|".join(f"({x})" for x in parts) if len(parts) > 1 else parts[0])))
    if a.get("max_price"):
        f.append(("new_price", f"lte.{float(a['max_price'])}"))
    if a.get("min_price"):
        f.append(("new_price", f"gte.{float(a['min_price'])}"))
    sts = _store_keys(a.get("stores"))
    if sts:
        f.append(("store", "in.(" + ",".join('"' + st["name"].replace('"', "") + '"' for st in sts) + ")"))
    f.append(("order", "discount.desc.nullslast"))
    try:
        r = supa_req("GET", "products?" + urlencode(f, safe="*(),.\""))
        return r.json() if r.status_code == 200 else []
    except Exception:
        return []


def ai_search_db(a):
    """Пошук у базі: кожне слово — з варіантами (закінчення, латиниця); «|» — альтернативи (пепсі | кока-кола).
    Розмір (2л, 500 г) не шукається в назві, а піднімає товари такого об'єму вгору."""
    raw = " ".join(str(a.get("query") or "").split())[:120]
    size = _ai_size(raw)
    limit = max(10, min(80, int(a.get("limit") or 60)))
    seen, rows = set(), []
    for alt in [x for x in re.split(r"\s*(?:\||;|/|\bабо\b|\bчи\b|\bor\b)\s*", raw) if x.strip()][:5]:
        toks = [t for t in re.split(r"[\s,]+", alt) if t and not _SIZE_RE.match(t) and not re.fullmatch(r"\d+([.,]\d+)?", t)]
        toks = [t for t in toks if t.lower() not in ("напій", "газований", "газ", "акція", "знижка", "дешево", "дешевий", "найдешевший")] or toks
        tv = [v for v in (_ai_variants(t) for t in toks[:4]) if v]
        if not tv:
            continue
        got = _ai_db_query(tv, a, limit)
        if len(got) < 5 and len(tv) > 1:                 # усі слова разом не знайшлись — шукаємо хоча б перше (бренд/товар)
            got += _ai_db_query(tv[:1], a, limit)
        for r in got:
            if r.get("key") not in seen:
                seen.add(r.get("key"))
                rows.append(r)
    srt = a.get("sort")
    if srt == "price":
        rows.sort(key=lambda r: r.get("new_price") or 1e9)
    elif srt == "discount":
        rows.sort(key=lambda r: -(r.get("discount") or 0))
    else:
        rows = ai_rank(rows)[0]
    if size:
        def near(r):
            m = re.search(r"(\d+(?:[.,]\d+)?)\s*(мл|л|кг|г)\b", f"{r.get('volume') or ''} {r.get('name') or ''}".lower())
            if not m:
                return 1
            v, u = float(m.group(1).replace(",", ".")), m.group(2)
            v = v / 1000 if u in ("мл", "г") else v
            return 0 if abs(v - size[0]) <= size[0] * 0.15 else 2
        rows.sort(key=near)
    return rows[:limit]


def ai_search_live(a):
    q = " ".join(str(a.get("query") or "").split())[:80]
    sts = [st["key"] for st in _store_keys(a.get("stores"))] or ["silpo", "atb", "varus", "fora", "auchan", "eva", "podorozhnyk", "anc"]
    sts = [k for k in sts if ADAPTERS.get(k, {}).get("search")][:6]
    out = []

    def one(k):
        try:
            return search_store(k, q).get("rows") or []
        except Exception:
            return []
    with ThreadPoolExecutor(6) as ex:
        for rows in ex.map(one, sts):
            out += sorted(rows, key=lambda r: (r.get("unit_price") or r.get("new_price") or 1e9))[:15]
    return out


AI_PLAN = """Ти — мозок ШІ-помічника покупця на сайті акцій магазинів України. Тобі дають розмову з людиною.
Зрозумій, ЩО саме людина хоче купити, і склади пошукові запити для пошуку на сайтах магазинів.
Поверни JSON:
{"goal": "коротко, що саме шукаємо і які вимоги (бренд, об'єм, бюджет)",
 "queries": ["4–8 коротких запитів, від найточніших до ширших (щоб знайти щонайменше 20 товарів): назва товару/бренду різними способами — українською, як пишуть на упаковці латиницею, розмовні назви. Напр. для «пепсі чи колу двушку»: \"кока кола\", \"coca-cola\", \"пепсі\", \"pepsi\". Без об'єму і зайвих слів."],
 "size": "бажаний об'єм/вага, якщо назвали (\"2 л\"), інакше null",
 "max_price": число або null,
 "sort": "discount — за замовчуванням (найбільша знижка першою); unit — лише якщо людина просить найвигідніше за літр/кг; price — якщо просить найдешевше",
 "skip_stores": ["ключі магазинів, де такого точно не продають (напр. для коли — аптеки, одяг, косметика); якщо сумніваєшся — не пропускай"],
 "say": "одне коротке речення людині, що зараз робитимеш",
 "question": "лише якщо без уточнення шукати неможливо — коротке питання; інакше null"}
Магазини (ключ — назва — тип): """

AI_PICK = """Ти — ШІ-помічник покупця. Людина хоче: {goal}
Остання репліка людини: {last}
Нижче всі товари, знайдені в пошуку по магазинах (рядок: id | магазин | назва | ціна ₴ | знижка | об'єм | ціна за одиницю).
Відбери ЛИШЕ те, що людина справді хоче. Прибери:
- цілі магазини, де такого не продають (знайдені там товари — сувеніри, одяг, косметика з назвою бренду тощо);
- сторонні товари: інший товар з тим самим брендом чи словом у назві (напр. для «пепсі» — чипси Doritos /Pepsico/, шкарпетки з принтом Pepsi, ароматизатор Pepsi, «пепсин» у добавках; для «коли» — цукерки зі смаком коли, алкоголь «ром-кола», якщо не просили).
Суворо дотримуйся вимог людини (напр. «без цукру» — лише Zero / без цукру / light; «2 л» — лише такий об'єм, якщо такі є). Залиш усе, що підходить (навіть дорожче). Відповідай стисло: у "drop" лише id, без повторів. Потім обери 5–10 найвигідніших з урахуванням бажаного об'єму, ціни за л/кг і знижки.
Поверни JSON:
{"drop_stores": [{"store": "назва магазину", "why": "дуже коротко"}],
 "drop": [{"why": "що це за зайве, 2–5 слів", "ids": [id, ...]}],
 "sort": "discount (за замовчуванням) | unit (якщо просили вигідно за л/кг) | price (якщо просили найдешевше)",
 "top": [id, ... від найвигіднішого, 5–10 штук],
 "similar": [id, ... 10–15 товарів ТОГО Ж ТИПУ, але не точно під запит (інший смак/вид/об'єм, напр. для «гавайська піца» — інші піци), з найбільшими знижками; вони покажуться після точних, якщо точних мало. Сюди НЕ став сторонні товари],
 "text": "відповідь людині українською, 2–5 речень: що найвигідніше, де і за скільки, чому (ціна за л/кг, знижка, до якої дати). Без markdown-заголовків. Можна одне коротке уточнення в кінці (напр. в яких магазинах буває)."}"""


_S = lambda t, **k: dict(type=t, **k)
PLAN_SCHEMA = _S("OBJECT", properties={"goal": _S("STRING"), "queries": _S("ARRAY", items=_S("STRING")), "size": _S("STRING", nullable=True),
                 "max_price": _S("NUMBER", nullable=True), "sort": _S("STRING", enum=["discount", "unit", "price"]),
                 "skip_stores": _S("ARRAY", items=_S("STRING")), "question": _S("STRING", nullable=True)}, required=["goal", "queries", "sort"])
PICK_SCHEMA = _S("OBJECT", properties={
    "drop_stores": _S("ARRAY", items=_S("OBJECT", properties={"store": _S("STRING"), "why": _S("STRING")}, required=["store"])),
    "drop": _S("ARRAY", items=_S("OBJECT", properties={"why": _S("STRING"), "ids": _S("ARRAY", items=_S("INTEGER"))}, required=["why", "ids"])),
    "sort": _S("STRING", enum=["discount", "unit", "price"]), "top": _S("ARRAY", items=_S("INTEGER")),
    "similar": _S("ARRAY", items=_S("INTEGER")), "text": _S("STRING")}, required=["drop", "top", "similar", "text"])
ASK_SCHEMA = _S("OBJECT", properties={"specific": _S("BOOLEAN"), "q": _S("STRING"), "options": _S("ARRAY", items=_S("STRING"))}, required=["specific"])
AI_ASK = """Ти — ШІ-помічник покупця в Україні. Людина написала, що хоче купити. Якщо товар загальний (напр. «спеції», «чипси», «сир», «щось до чаю», «подарунок»),
придумай уточнення: які різновиди/смаки/види цього товару бувають у супермаркетах України. Поверни JSON:
{"specific": false, "q": "коротке питання, напр. «Які саме спеції?»", "options": ["10–12 варіантів, кожен починається з РІЗНОГО емодзі, що асоціюється саме з цим варіантом (для піци: «🧀 4 сири», «🍍 Гавайська», «🍄 З грибами», «🌶 Пепероні» — не однакові 🍕), і 1–3 слова, напр. «🌿 Базилік», «🥩 Приправа до м'яса», «🌶 Червоний перець», «🧄 Часник сушений»"]}
ЗАВЖДИ пропонуй варіанти (напр. «каша» → «🌾 Гречка», «🍚 Рис», «🥣 Вівсянка», «🌽 Кукурудзяна», «🍯 Пшоно», «👶 Дитяча», «⚡ Швидкого приготування»…). Пропонуй варіанти для БУДЬ-ЯКОГО товару, навіть конкретного бренду: «Coca-Cola» → «🥤 Classic», «🚫 Zero», «🍒 Cherry», «🧴 0,5 л», «🧴 2 л», «🥫 Банка», «🍾 Скло»; «стрепсілс» → «🍯 Мед-лимон», «🍊 Апельсин з вітаміном C», «🌿 Ментол-евкаліпт», «💪 Інтенсив», «➕ Плюс», «👶 Для дітей», «🚫 Без цукру», «🧴 Спрей»; «молоко Галичина» → жирність і об'єм. Не повертай {"specific": true} — завжди {"specific": false, ...} з 8–12 варіантами.""" 


AI_CFG_DEF = {"enabled": True, "min_found": 20, "min_show": 10, "max_queries": 8, "ask_prompt": "", "plan_prompt": "", "pick_prompt": "",
              "key": "own", "day_all": 200, "day_one": 10}      # key: own — кожен зі своїм ключем, site — усі на ключі сайту
_ai_cfg_c = {"t": 0, "v": None}


def ai_cfg():
    """Налаштування ШІ-помічника з адмінки (Supabase meta k=ai): промти й кількості. Порожній промт — вбудований."""
    if _ai_cfg_c["v"] is not None and time.time() - _ai_cfg_c["t"] < 60:
        return _ai_cfg_c["v"]
    v = dict(AI_CFG_DEF)
    try:
        if supa_on():
            v.update(((supa_req("GET", "meta?k=eq.ai&select=v").json() or [{}])[0].get("v")) or {})
    except Exception:
        pass
    _ai_cfg_c.update(t=time.time(), v=v)
    return v


def ai_enabled():
    """Чи ввімкнена вкладка ШІ на сайті (перемикач в адмінці). Зберігається в Supabase; без бази — в admin.json."""
    if supa_on():
        return ai_cfg().get("enabled") is not False
    return load_admin()["site"].get("ai_tab") is not False


def ai_save(**ch):
    """Змінює частину налаштувань ШІ поверх свіжих із бази (кеш іншого екземпляра міг застаріти)."""
    row = (supa_req("GET", "meta?k=eq.ai&select=v").json() or [{}])[0].get("v") or {}
    v = {**AI_CFG_DEF, **row, **ch}
    supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "ai", "v": v}], ensure_ascii=False).encode(),
             headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    _ai_cfg_c.update(t=time.time(), v=v)


def ai_set(on):
    """Вмикає/вимикає вкладку ШІ (з адмінки сайту або з Telegram)."""
    if supa_on():
        ai_save(enabled=on)
    else:
        with _admin_lock:
            ad = load_admin()
            ad["site"]["ai_tab"] = on
            save_admin(ad)


# ── звуки сайту й фарбування сторінки магазину (адмінка → Supabase meta k=ui; без бази — admin.json) ──
UI_FILES = {"smiley1.mp3": "Смайлик 1", "smiley2.mp3": "Смайлик 2", "smiley3.mp3": "Смайлик 3", "smiley4.mp3": "Смайлик 4",
            "click.wav": "Клац", "tick.wav": "Тік", "longclick.mp3": "Довгий клац", "hover.wav": "Легкий дотик", "switch.mp3": "Перемикач",
            "close.mp3": "Закриття", "homelink.mp3": "Перехід додому", "aboutlink.mp3": "Перехід на вкладку", "list.mp3": "Список", "spiral.mp3": "Спіраль",
            # звуки Вані для реклами (/admin/studio); їх так само можна поставити на кнопки сайту
            "ad-pop.wav": "Поп", "ad-dotyk.wav": "Дотик", "ad-klats.wav": "Клац 2", "ad-tik.wav": "Тік 2", "ad-zmakh.wav": "Змах", "ad-hup.mp3": "Гуп", "ad-udar.mp3": "Удар",
            "ad-svyst1.mp3": "Свист 1", "ad-svyst2.mp3": "Свист 2", "ad-svyst3.mp3": "Свист 3", "ad-nablyzhennia.mp3": "Наближення", "ad-viddalennia.mp3": "Віддалення",
            "ad-rozhin.mp3": "Розгін", "ad-blysk.mp3": "Блиск", "ad-kasa.mp3": "Каса", "ad-hotovo.mp3": "Готово", "ad-spovishchennia.mp3": "Сповіщення", "ad-radar.mp3": "Радар",
            "ad-klavisha1.wav": "Клавіша 1", "ad-klavisha2.wav": "Клавіша 2", "ad-klavisha3.wav": "Клавіша 3", "ad-klavisha4.wav": "Клавіша 4"}
UI_ACTS = {"add": ("Додати в кошик", "smiley1.mp3"), "dec": ("Зменшити або прибрати з кошика", "tick.wav"), "fav": ("Додати в обране", "smiley2.mp3"),
           "open": ("Відкрити товар або магазин", "longclick.mp3"), "close": ("Закрити вікно", "close.mp3"), "home": ("Кнопка «Головна»", "homelink.mp3"),
           "tab": ("Інші кнопки нижнього меню", "aboutlink.mp3"), "view": ("Кнопка виду карток", "alt"), "radar": ("Відкрити радар", "switch.mp3"),
           "click": ("Усі інші кнопки", "click.wav"), "hover": ("Наведення мишкою (комп'ютер)", "hover.wav"), "bg": ("Музика в радарі", "ambient.mp3")}
_ui_c = {"t": 0, "v": None}


def ui_opts(act):
    """Які звуки можна поставити на дію; порожній рядок — без звуку."""
    if act == "bg":
        return {"ambient.mp3": "Музика радара", "": "Без звуку"}
    return {**({"alt": "По черзі: Список і Спіраль"} if act == "view" else {}), **UI_FILES, "": "Без звуку"}


def clean_ui(v):
    v = v if isinstance(v, dict) else {}
    snd = v.get("snd") if isinstance(v.get("snd"), dict) else {}
    mq = v.get("mq")
    return {"paint": v.get("paint") is not False, "light": v.get("light") is True,      # light: заборонити браузерам затемнювати сайт
            "mq": max(0, min(200, mq)) if isinstance(mq, (int, float)) and not isinstance(mq, bool) else None,    # швидкість рядка категорій
            "snd": {a: snd[a] if isinstance(snd.get(a), str) and snd[a] in ui_opts(a) else d for a, (_, d) in UI_ACTS.items()}}


def _ui_read():
    if supa_on():
        return clean_ui((supa_req("GET", "meta?k=eq.ui&select=v").json() or [{}])[0].get("v"))
    return clean_ui(load_admin()["site"].get("ui"))


def ui_cfg():
    if _ui_c["v"] is None or time.time() - _ui_c["t"] > 60:
        try:
            _ui_c["v"] = _ui_read()
        except Exception:
            _ui_c["v"] = _ui_c["v"] or clean_ui(None)
        _ui_c["t"] = time.time()
    return _ui_c["v"]


def api_admin_ui():
    """Зберігає лише те, що змінили: {"paint": bool} або {"snd": {"add": "tick.wav"}}."""
    b = request.get_json(silent=True)
    b = b if isinstance(b, dict) else {}
    snd = b.get("snd") if isinstance(b.get("snd"), dict) else {}
    if any(a not in UI_ACTS or not isinstance(f, str) or f not in ui_opts(a) for a, f in snd.items()):
        return jsonify({"error": "Немає такого звуку"}), 400
    if PUBLIC and not supa_on():
        return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
    try:
        v = _ui_read()
        v["snd"].update(snd)
        if "paint" in b:
            v["paint"] = bool(b["paint"])
        if "light" in b:
            v["light"] = b["light"] is True
        if "mq" in b:
            v["mq"] = clean_ui(b)["mq"]
        if supa_on():
            supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "ui", "v": v}], ensure_ascii=False).encode(),
                     headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        else:
            with _admin_lock:
                ad = load_admin()
                ad["site"]["ui"] = v
                save_admin(ad)
        _ui_c.update(t=time.time(), v=v)
    except Exception as e:
        return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "ui": v})


# ── нижній док сайту (адмінка → Supabase meta k=dock; без бази — admin.json) ──
# Самі кнопки (іконка, назва, дія) лежать у mobile.html, <nav class="tabs">: id = "t" + ключ. Тут — порядок, видимість і «Бета».
DOCK = ("home", "promo", "ai", "cmp", "cats", "cart", "radar", "fav", "shops", "stats", "receipt")
DOCK_ON = ("home", "promo", "ai", "cmp", "cats", "cart", "stats", "receipt")
DOCK_NEW = ("stats", "receipt")                   # з'явилися після того, як док зберегли: поки їх немає в збереженому порядку, показуємо останніми
DOCK_MAX = len(DOCK)                     # на екрані 4 кнопки з половиною, решта гортається
DOCK_NUM = {"size": (80, 130, 100), "h": (80, 170, 100), "icon": (70, 160, 100), "gap": (80, 150, 100), "up": (0, 10, 2), "dark": (0, 80, 35), "blur": (0, 20, 2)}   # від, до, типово; up — % екрана над краєм; dark — темність скла, %; blur — розмиття, px
DOCK_POS, DOCK_COL = ("tr", "tl", "b"), ("violet", "red", "orange", "green", "blue", "black")
_dock_c = {"t": 0, "v": None}


def clean_dock(v):
    v = v if isinstance(v, dict) else {}
    order = [k for k in dict.fromkeys(x for x in (v.get("order") if isinstance(v.get("order"), list) else []) if isinstance(x, str)) if k in DOCK]
    if isinstance(v.get("on"), list):
        v = {**v, "on": v["on"] + [k for k in DOCK_NEW if k not in order]}
    pick = lambda name, d: [k for k in DOCK if k in (v[name] if isinstance(v.get(name), list) else d)]
    return {"order": order + [k for k in DOCK if k not in order], "on": list(dict.fromkeys(["home"] + pick("on", DOCK_ON))),
            "beta": pick("beta", ("ai", "cmp")), "pos": v.get("pos") if v.get("pos") in DOCK_POS else "tr",
            "color": v.get("color") if v.get("color") in DOCK_COL else "violet", **clean_num(v, DOCK_NUM)}


def _dock_read():
    if supa_on():
        return clean_dock((supa_req("GET", "meta?k=eq.dock&select=v").json() or [{}])[0].get("v"))
    return clean_dock(load_admin()["site"].get("dock"))


def dock_cfg():
    """Док із налаштувань. ШІ й «Порівняння» мають власні вимикачі (їх чіпає й Telegram-бот), тому видимість цих двох беремо звідти."""
    if _dock_c["v"] is None or time.time() - _dock_c["t"] > 60:
        try:
            _dock_c["v"] = _dock_read()
        except Exception:
            _dock_c["v"] = _dock_c["v"] or clean_dock(None)
        _dock_c["t"] = time.time()
    v = _dock_c["v"]
    real = {"ai": ai_enabled(), "cmp": compare.enabled()}
    return {**v, "on": [k for k in v["order"] if real.get(k, k in v["on"])]}


# ── верхня шапка сайту: порядок кружечків, іконка сортування, розміри для телефона (%, а відступи — px при ширині 390) ──
HEAD_NUM = {"sw": (55, 100, 100), "sh": (70, 150, 100), "btn": (60, 160, 100), "ic": (60, 160, 100), "gap": (0, 40, 8), "side": (0, 40, 14),
            "top": (0, 60, 20), "down": (5, 70, 31), "st": (60, 140, 100), "sgap": (0, 40, 13)}
_head_c = {"t": 0, "v": None}


def head_icons():
    """Варіанти іконки сортування прямо з mobile.html (рядок SORTI)."""
    return json.loads(re.search(r"^const SORTI=(\{.*\});$", WEB["mobile.html"].read_text(encoding="utf-8"), re.M).group(1))


def clean_num(v, spec):
    out = {}
    for k, (lo, hi, d) in spec.items():
        try:
            out[k] = min(hi, max(lo, round(float(v.get(k, d)))))
        except (TypeError, ValueError, OverflowError):
            out[k] = d
    return out


def clean_head(v):
    v = v if isinstance(v, dict) else {}
    keys = lambda f, rx: [k for k in dict.fromkeys(x for x in (v.get(f) if isinstance(v.get(f), list) else []) if isinstance(x, str)) if re.fullmatch(rx, k)][:200]
    names = v.get("names") if isinstance(v.get("names"), dict) else {}
    ic, chip = v.get("icon"), r"shops|alerts|recs|g:[a-z0-9_]{0,30}"
    return {"order": keys("order", r"[\w-]{1,60}"), "chips": keys("chips", chip), "chipsOff": [k for k in keys("chipsOff", chip) if k != "g:"],
            "names": {k: " ".join(n.split())[:30] for k, n in list(names.items())[:60] if re.fullmatch(chip, k) and isinstance(n, str) and n.strip()},
            "icon": ic if isinstance(ic, str) and re.fullmatch(r"[a-z]{1,20}", ic) else "arrows", **clean_num(v, HEAD_NUM)}


def _head_read():
    if supa_on():
        return clean_head((supa_req("GET", "meta?k=eq.head&select=v").json() or [{}])[0].get("v"))
    return clean_head(load_admin()["site"].get("head"))


def head_cfg():
    if _head_c["v"] is None or time.time() - _head_c["t"] > 60:
        try:
            _head_c["v"] = _head_read()
        except Exception:
            _head_c["v"] = _head_c["v"] or clean_head(None)
        _head_c["t"] = time.time()
    return _head_c["v"]


def api_admin_head():
    if request.method == "POST":
        v = clean_head(request.get_json(silent=True))
        if v["icon"] not in head_icons():
            return jsonify({"error": "Немає такої іконки"}), 400
        if PUBLIC and not supa_on():
            return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
        try:
            if supa_on():
                supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "head", "v": v}], ensure_ascii=False).encode(),
                         headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
            else:
                with _admin_lock:
                    ad = load_admin()
                    ad["site"]["head"] = v
                    save_admin(ad)
            _head_c.update(t=time.time(), v=v)
        except Exception as e:
            return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "head": head_cfg(), "icons": head_icons(), "def": clean_head(None)})


# ── стрічка товарів: як сайт показує щоразу інше (правила виконує mobile.html, блок «щоразу інше») ──
FEED_BY = ("disc", "save", "cheap")
FEED_NUM = {"views": (1, 5, 1), "days": (1, 30, 7), "mix": (0, 90, 50)}
_feed_c = {"t": 0, "v": None}


def clean_feed(v):
    v = v if isinstance(v, dict) else {}
    by = [k for k in FEED_BY if k in v["by"]] if isinstance(v.get("by"), list) else []
    flag = lambda k: v[k] if isinstance(v.get(k), bool) else True
    return {"mode": v.get("mode") if v.get("mode") in ("new", "rot", "disc") else "new", "by": by or list(FEED_BY),
            "seen": flag("seen"), "eye": flag("eye"), **clean_num(v, FEED_NUM)}


def feed_cfg():
    if _feed_c["v"] is None or time.time() - _feed_c["t"] > 60:
        try:
            _feed_c["v"] = clean_feed((supa_req("GET", "meta?k=eq.feed&select=v").json() or [{}])[0].get("v") if supa_on() else load_admin()["site"].get("feed"))
        except Exception:
            _feed_c["v"] = _feed_c["v"] or clean_feed(None)
        _feed_c["t"] = time.time()
    return _feed_c["v"]


def api_admin_feed():
    if request.method == "POST":
        v = clean_feed(request.get_json(silent=True))
        if PUBLIC and not supa_on():
            return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
        try:
            if supa_on():
                supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "feed", "v": v}], ensure_ascii=False).encode(),
                         headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
            else:
                with _admin_lock:
                    ad = load_admin()
                    ad["site"]["feed"] = v
                    save_admin(ad)
            _feed_c.update(t=time.time(), v=v)
        except Exception as e:
            return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "feed": feed_cfg(), "def": clean_feed(None)})


# ── застосунок: за яким словом у пошуку пропонувати поставити сайт на головний екран ──
APP_DEF = {"on": True, "words": ["мівіна"], "title": "Постав «На радарі» на екран", "text": "Відкривай знижки одним дотиком, як звичайний застосунок. Без магазину застосунків і без реєстрації."}
_app_c = {"t": 0, "v": None}


def clean_app(v):
    v = v if isinstance(v, dict) else {}
    line = lambda x, n: " ".join(x.split())[:n] if isinstance(x, str) else ""
    words = v["words"] if isinstance(v.get("words"), list) else APP_DEF["words"]
    return {"on": v["on"] if isinstance(v.get("on"), bool) else APP_DEF["on"],
            "words": [w for w in dict.fromkeys(line(x, 40).lower() for x in words) if len(w) > 1][:20],
            "title": line(v.get("title"), 60) or APP_DEF["title"], "text": line(v.get("text"), 200) or APP_DEF["text"]}


def app_cfg():
    if _app_c["v"] is None or time.time() - _app_c["t"] > 60:
        try:
            _app_c["v"] = clean_app((supa_req("GET", "meta?k=eq.app&select=v").json() or [{}])[0].get("v") if supa_on() else load_admin()["site"].get("app"))
        except Exception:
            _app_c["v"] = _app_c["v"] or clean_app(None)
        _app_c["t"] = time.time()
    return _app_c["v"]


def api_admin_app():
    if request.method == "POST":
        v = clean_app(request.get_json(silent=True))
        if v["on"] and not v["words"]:
            return jsonify({"error": "Впиши хоча б одне слово або вимкни підказку"}), 400
        if PUBLIC and not supa_on():
            return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
        try:
            if supa_on():
                supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "app", "v": v}], ensure_ascii=False).encode(),
                         headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
            else:
                with _admin_lock:
                    ad = load_admin()
                    ad["site"]["app"] = v
                    save_admin(ad)
            _app_c.update(t=time.time(), v=v)
        except Exception as e:
            return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "app": app_cfg(), "def": clean_app(None)})


def dock_buttons():
    """Іконки й назви кнопок прямо з mobile.html, щоб копія дока в адмінці завжди збігалася із сайтом."""
    nav = re.search(r'<nav class="tabs".*?</nav>', WEB["mobile.html"].read_text(encoding="utf-8"), re.S).group(0)
    out = {}
    for i, body in re.findall(r'<button[^>]*\bid="t(\w+)"[^>]*>(.*?)</button>', nav, re.S):
        out[i.lower()] = {"svg": re.search(r"<svg.*?</svg>", body, re.S).group(0),
                          "n": re.sub(r'<span class="(?:beta|badge)".*?</span>|<svg.*?</svg>|<[^>]+>', "", body, flags=re.S).strip()}
    return out


def api_admin_dock():
    if request.method == "POST":
        b = request.get_json(silent=True)
        b = b if isinstance(b, dict) else {}
        v = clean_dock(b)
        if not 2 <= len(v["on"]) <= DOCK_MAX:
            return jsonify({"error": f"У доці може бути від 2 до {DOCK_MAX} кнопок"}), 400
        if PUBLIC and not supa_on():
            return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
        try:
            if ("ai" in v["on"]) != ai_enabled():
                ai_set("ai" in v["on"])
            if supa_on():
                if ("cmp" in v["on"]) != compare.enabled():
                    compare.set_enabled("cmp" in v["on"])
                supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "dock", "v": v}], ensure_ascii=False).encode(),
                         headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
            else:
                with _admin_lock:
                    ad = load_admin()
                    ad["site"]["dock"] = v
                    save_admin(ad)
            _dock_c.update(t=time.time(), v=v)
        except Exception as e:
            return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "dock": dock_cfg(), "buttons": dock_buttons(), "max": DOCK_MAX, "def": clean_dock(None)})


def api_admin_ai_tab():
    on = bool((request.get_json(silent=True) or {}).get("on"))
    if PUBLIC and not supa_on():
        return jsonify({"error": "Немає SUPABASE_SERVICE_KEY — зберегти ніде"}), 503
    try:
        ai_set(on)
    except Exception as e:
        return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    return jsonify({"ok": True, "on": on})


def api_ai_ask():
    """Крок 0: різновиди товару кнопками (смаки, види) — для того, чого немає в готовому списку на сторінці."""
    if not ai_chat_key_ok():
        return jsonify({"specific": True})
    if _ai_ratelimit():
        return jsonify({"specific": True})
    b = request.get_json(silent=True) or {}
    t = " ".join(str(b.get("text") or "").split())[:300]
    if not t or ai_quota():
        return jsonify({"specific": True})
    try:
        out = _ai_call_json(ai_cfg().get("ask_prompt") or AI_ASK, t, temp=0.4, schema=ASK_SCHEMA)
    except Exception:
        return jsonify({"specific": True})
    opts = [" ".join(str(x).split())[:40] for x in (out.get("options") or []) if str(x).strip()][:12]
    if len(opts) < 3:
        return jsonify({"specific": True})
    return jsonify({"specific": False, "q": str(out.get("q") or "Що саме?")[:80], "options": opts})


def _ai_conv(msgs):
    return "\n".join(("Людина: " if m.get("role") != "ai" else "Помічник: ") + str(m.get("text") or "")[:800] for m in msgs[-10:])


def _ai_ratelimit():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    hits = [t for t in _ai_rate.get(ip, []) if now - t < 600]
    if len(hits) >= 60 and not is_admin() and not user_ai_key():
        return True
    _ai_rate[ip] = hits + [now]
    return False


def _json_loose(txt):
    """JSON від ШІ буває обрізаний або з зайвою комою — пробуємо полагодити."""
    txt = re.sub(r"^```(?:json)?|```$", "", txt.strip()).strip()
    try:
        return json.loads(txt)
    except Exception:
        pass
    t = re.sub(r",\s*([}\]])", r"\1", txt)
    for cut in range(len(t), max(0, len(t) - 4000), -1):    # відрізаємо хвіст до останнього цілого елемента і закриваємо дужки
        if t[cut - 1] not in "}]\"0123456789el":
            continue
        frag = t[:cut]
        st, ins, esc_ = [], False, False
        for ch in frag:
            if ins:
                esc_ = (ch == "\\" and not esc_)
                if ch == '"' and not esc_:
                    ins = False
            elif ch == '"':
                ins = True
            elif ch in "{[":
                st.append("}" if ch == "{" else "]")
            elif ch in "}]" and st:
                st.pop()
        if ins:
            continue
        try:
            return json.loads(re.sub(r",\s*$", "", frag) + "".join(reversed(st)))
        except Exception:
            continue
    raise ValueError("ШІ відповів незрозуміло")


def _ai_call_json(system, user, temp=0.2, schema=None):
    cfg = {"temperature": temp, "responseMimeType": "application/json", "maxOutputTokens": 8192}
    if schema:
        cfg["responseSchema"] = schema
    last = None
    for _ in range(2):
        d = ai_generate({"systemInstruction": {"parts": [{"text": system}]},
                         "contents": [{"role": "user", "parts": [{"text": user}]}], "generationConfig": cfg}, timeout=55)
        parts = (((d.get("candidates") or [{}])[0].get("content") or {}).get("parts")) or []
        try:
            return _json_loose("".join(p_.get("text", "") for p_ in parts))
        except Exception as e:
            last = e
    raise last


def api_ai_plan():
    """Крок 1: ШІ розуміє запит і складає пошукові запити (пошук робить сторінка — по всіх магазинах, як звичайний пошук)."""
    if not ai_chat_key_ok():
        return jsonify({"error": "Потрібен твій ключ Gemini — встав його в налаштуваннях ШІ (🔑)", "need_key": True}), 401
    if _ai_ratelimit():
        return jsonify({"error": "Забагато запитів до ШІ — спробуй за кілька хвилин"}), 429
    no = ai_quota()
    if no:
        return jsonify({"error": no, "need_key": True}), 429
    b = request.get_json(silent=True) or {}
    msgs = [m for m in (b.get("messages") or []) if isinstance(m, dict) and m.get("text")][-10:]
    if not msgs:
        return jsonify({"error": "порожньо"}), 400
    stores = "; ".join(f"{x.get('k')} — {x.get('n')} — {x.get('g') or ''}" for x in (b.get("stores") or [])[:40] if isinstance(x, dict))
    try:
        plan = _ai_call_json((ai_cfg().get("plan_prompt") or AI_PLAN) + stores, _ai_conv(msgs), schema=PLAN_SCHEMA)
    except Exception as e:
        log_exc("ШІ план")
        return jsonify({"error": "ШІ зараз не відповідає: " + str(e)[:200]}), 502
    q = [" ".join(str(x).split())[:60] for x in (plan.get("queries") or []) if str(x).strip()]
    cfg = ai_cfg()
    plan["queries"] = list(dict.fromkeys(q))[:max(2, min(12, int(cfg.get("max_queries") or 8)))]
    plan["cfg"] = {"min_found": int(cfg.get("min_found") or 20), "min_show": int(cfg.get("min_show") or 10)}
    return jsonify(plan)


def api_ai_pick():
    """Крок 2: ШІ переглядає всі знайдені товари, прибирає зайві магазини й товари, сортує і радить."""
    if not ai_chat_key_ok():
        return jsonify({"error": "Потрібен твій ключ Gemini — встав його в налаштуваннях ШІ (🔑)", "need_key": True}), 401
    if _ai_ratelimit():
        return jsonify({"error": "Забагато запитів до ШІ — спробуй за кілька хвилин"}), 429
    no = ai_quota()
    if no:
        return jsonify({"error": no, "need_key": True}), 429
    b = request.get_json(silent=True) or {}
    items = [x for x in (b.get("items") or []) if isinstance(x, dict)][:450]
    if not items:
        return jsonify({"drop_stores": [], "drop": [], "top": [], "sort": "unit", "text": "Нічого не знайшов — спробуй назвати товар інакше."})
    lines = []
    for x in items:
        lines.append(" | ".join(str(v) for v in (x.get("i"), x.get("s"), str(x.get("n") or "")[:100], x.get("p"),
                                                   f"-{x['d']}%" if x.get("d") else "", x.get("v") or "", x.get("u") or "")))
    msgs = [m for m in (b.get("messages") or []) if isinstance(m, dict)]
    last = next((str(m.get("text")) for m in reversed(msgs) if m.get("role") != "ai"), "")
    try:
        out = _ai_call_json((ai_cfg().get("pick_prompt") or AI_PICK).replace("{goal}", str(b.get("goal") or last)[:300]).replace("{last}", last[:500]),
                            "Розмова:\n" + _ai_conv(msgs) + "\n\nТовари:\n" + "\n".join(lines), schema=PICK_SCHEMA)
    except Exception as e:
        log_exc("ШІ відбір")
        return jsonify({"error": "ШІ зараз не відповідає: " + str(e)[:200]}), 502
    ok = {x.get("i") for x in items}
    norm = lambda L: [i for i in (int(v) if str(v).lstrip("-").isdigit() else None for v in (L or [])) if i in ok]
    out["drop"] = [{"why": str(g.get("why") or "зайве")[:60], "ids": norm(g.get("ids"))} for g in (out.get("drop") or []) if isinstance(g, dict)]
    out["drop"] = [g for g in out["drop"] if g["ids"]]
    out["drop_stores"] = [{"store": str(g.get("store")), "why": str(g.get("why") or "")[:60]} for g in (out.get("drop_stores") or []) if isinstance(g, dict) and g.get("store")]
    out["top"] = norm(out.get("top"))[:12]
    out["text"] = str(out.get("text") or "")
    return jsonify(out)


def api_ai_chat():
    """ШІ-помічник: людина пише, що хоче купити — ШІ шукає в базі й на сайтах і радить найвигідніше."""
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    hits = [t for t in _ai_rate.get(ip, []) if now - t < 600]
    if len(hits) >= 30 and not is_admin():
        return jsonify({"error": "Забагато запитів до ШІ — спробуй за кілька хвилин"}), 429
    _ai_rate[ip] = hits + [now]
    if not ai_chat_key_ok():
        return jsonify({"error": "Потрібен твій ключ Gemini — встав його в налаштуваннях ШІ (🔑)", "need_key": True}), 401
    no = ai_quota()
    if no:
        return jsonify({"error": no, "need_key": True}), 429
    d = request.get_json(silent=True) or {}
    msgs = [m for m in (d.get("messages") or []) if isinstance(m, dict) and str(m.get("text") or "").strip()][-14:]
    if not msgs:
        return jsonify({"error": "Порожнє повідомлення"}), 400
    ctx = d.get("ctx") or {}
    sys = AI_SYSTEM + f"\nСьогодні {datetime.now().strftime('%d.%m.%Y')}."
    if ctx.get("hidden"):
        sys += "\nЛюдина вимкнула магазини (не радь їх): " + ", ".join(map(str, ctx["hidden"][:20]))
    contents = [{"role": "model" if m.get("role") == "ai" else "user", "parts": [{"text": str(m["text"])[:1500]}]} for m in msgs]
    if contents[0]["role"] != "user":
        contents = contents[1:]
    found, order, actions, steps = {}, [], [], []
    shown, shown_sort = None, None

    def remember(rows):
        out = []
        for r in rows:
            k = r.get("key")
            if not k:
                continue
            pid = next((p for p, x in found.items() if x.get("key") == k), None)
            if not pid:
                pid = f"P{len(found) + 1}"
                found[pid] = r
                order.append(pid)
            out.append({"id": pid, "store": r.get("store"), "name": r.get("name"), "price": r.get("new_price"), "old": r.get("old_price"),
                        "disc": r.get("discount"), "unit": f"{r['unit_price']} грн/{r.get('unit_label') or 'од.'}" if r.get("unit_price") else None,
                        "volume": r.get("volume"), "until": r.get("until"), "promo": r.get("promo")})
        return out
    text = ""
    try:
        for _ in range(6):
            resp = ai_generate({"systemInstruction": {"parts": [{"text": sys}]}, "contents": contents,
                                "tools": [{"functionDeclarations": AI_TOOLS}], "generationConfig": {"temperature": 0.3}}, timeout=60)
            cand = (resp.get("candidates") or [{}])[0]
            parts = ((cand.get("content") or {}).get("parts")) or []
            calls = [p_["functionCall"] for p_ in parts if "functionCall" in p_]
            text = "".join(p_.get("text", "") for p_ in parts if "text" in p_).strip()
            if not calls:
                break
            contents.append({"role": "model", "parts": parts})
            res_parts = []
            for c in calls:
                name, args = c.get("name"), c.get("args") or {}
                if name == "search_db":
                    r = {"items": remember(ai_search_db(args))}
                    steps.append({"t": "db", "q": args.get("query"), "n": len(r["items"])})
                elif name == "search_live":
                    r = {"items": remember(ai_search_live(args))}
                    steps.append({"t": "live", "q": args.get("query"), "n": len(r["items"])})
                elif name == "list_stores":
                    try:
                        cnt = {x["store"]: x for x in (supa_req("GET", "stores_summary?select=*").json() or [])}
                    except Exception:
                        cnt = {}
                    r = {"stores": [{"name": st["name"], "group": st.get("group"), "items": (cnt.get(st["name"]) or {}).get("n")} for st in STORES]}
                elif name == "show_products":
                    shown = [str(x).strip("[] ") for x in (args.get("ids") or []) if str(x).strip("[] ") in found]
                    shown_sort = args.get("sort") or "unit"
                    r = {"ok": True, "shown": len(shown)}
                elif name == "show_search":
                    actions.append({"type": "search", "q": str(args.get("query") or "")[:80]})
                    r = {"ok": True}
                else:
                    r = {"error": "немає такого інструмента"}
                res_parts.append({"functionResponse": {"name": name, "response": r}})
            contents.append({"role": "user", "parts": res_parts})
    except Exception as e:
        log_exc("ШІ-помічник")
        return jsonify({"error": "ШІ зараз не відповідає: " + str(e)[:200]}), 502
    named = []
    for m in re.finditer(r"\[(P\d+)\]", text):
        if m.group(1) in found and m.group(1) not in named:
            named.append(m.group(1))
    ids = list(dict.fromkeys((shown or []) + named)) or order
    rows = [dict(found[i], pid=i) for i in ids]
    if shown_sort == "discount":
        rows.sort(key=lambda r: (-(r.get("discount") or 0), r.get("new_price") or 1e9)); how = "discount"
    elif shown_sort == "price":
        rows.sort(key=lambda r: r.get("new_price") or 1e9); how = "price"
    else:
        rows, how = ai_rank(rows)
    return jsonify({"text": text or "Не вдалось сформулювати відповідь — спробуй інакше.", "products": rows[:60], "sort": how,
                    "actions": actions, "steps": steps})


# АТБ видає результати пошуку лише українським адресам, Ева/Аврора/JYSK не пускають сервери Vercel —
# тож на сайті пошук у цих магазинах іде через програму на Mac (якщо вона увімкнена)
MAC_SEARCH = {"atb", "eva", "avrora", "jysk"}


# АТБ і Ева шукають через сервіс multisearch.io (його ключі — публічні, вбудовані в їхні сайти).
# Він, на відміну від самих сайтів, відповідає й серверам за кордоном (Vercel), тож домашній комп'ютер не потрібен.
MS_SHOPS = {
    "atb": {"id": "11280", "key": "8a3d26adf4277edad53bff5b966f445c", "location": "1154", "ref": "https://www.atbmarket.com/"},
    "eva": {"id": "10779", "uid": "f17b96b1", "ref": "https://eva.ua/"},
}


def ms_search(k, q, limit=60):
    c = MS_SHOPS[k]
    params = {"id": c["id"], "query": q, "uid": c.get("uid", "guest"), "lang": "uk", "limit": limit, "offset": 0,
              "categories": 0, "sort": "relevance", "fields": "name,price,oldprice,picture,url"}
    if c.get("key"):
        params["key"] = c["key"]
    if c.get("location"):
        params["location"] = c["location"]
    d = requests.get("https://api.multisearch.io/", params=params, timeout=15,
                     headers={**HEADERS, "Accept": "application/json", "Referer": c["ref"], "Origin": c["ref"].rstrip("/")}).json()
    name = store_name(k)
    rows = []
    for it in ((d.get("results") or {}).get("items") or []):
        new, old = to_float(it.get("price")), to_float(it.get("oldprice"))
        if not it.get("name") or not new:
            continue
        old = old if old and old > new else None
        disc = round((1 - new / old) * 100) if old else None
        rows.append(make_row(name, " ".join(str(it["name"]).split()), it.get("url") or c["ref"], it.get("picture") or "", old, new, disc))
    return rows


def search_db_store(k, q, note):
    """Запасний пошук у нашій базі (Supabase), коли сайт магазину недоступний з Vercel, а домашній комп'ютер вимкнений."""
    name = store_name(k)
    words = [w for w in re.split(r"\s+", re.sub(r"[^\w'’ -]", " ", q.lower())) if len(w) >= 2][:4]
    if not words:
        return {"store": k, "name": name, "rows": [], "error": note}
    f = [("select", AI_COLS), ("store", f"eq.{name}"), ("limit", "60"), ("order", "discount.desc.nullslast")]
    for w in words:
        stem = w if len(w) <= 4 else w[:max(4, len(w) - 2)]
        f.append(("name", f"ilike.*{stem}*"))
    try:
        rows = supa_req("GET", "products?" + urlencode(f, safe="*(),.")).json()
    except Exception:
        rows = []
    return {"store": k, "name": name, "rows": rows, "via": "db",
            "error": None if rows else note, "note": "з бази (сайт магазину зараз недоступний)"}


# АТБ не показує товари серверам у Франкфурті (fra1), а з Вашингтона (iad1) — показує.
# Тому пошук АТБ іде через окремий маленький проєкт atb-search на Vercel (регіон iad1).
ATB_PROXY = os.environ.get("ATB_PROXY", "https://atb-search.vercel.app/api/fast")


def atb_proxy_search(q):
    d = requests.get(ATB_PROXY, params={"q": q}, timeout=20).json()
    rows = []
    for it in d.get("rows") or []:
        new, old = to_float(it.get("price")), to_float(it.get("old"))
        if not it.get("name") or not new:
            continue
        old = old if old and old > new else None
        rows.append(make_row("АТБ", " ".join(str(it["name"]).split()), it.get("url") or ATB, it.get("img") or "", old, new,
                             round((1 - new / old) * 100) if old else None))
    return rows


def jysk_api_search(q):
    """JYSK віддає пошук через свій API — він працює й з Vercel (сторінка пошуку малює товари JavaScript-ом)."""
    r = requests.post(JYSK + "/service/search/search", timeout=15, json={"locale": "uk-UA", "type": "products", "q": q},
                      headers={**HEADERS, "Accept": "application/json", "Origin": JYSK, "Referer": f"{JYSK}/search?query={quote(q)}"})
    rows = []
    for h in ((r.json().get("products") or {}).get("hits") or []) if r.status_code == 200 else []:
        pr = (h.get("price") or {}).get("unformatted") or {}
        new, old = to_float(pr.get("minSingle")), to_float(pr.get("gross"))
        imgs = (h.get("media") or {}).get("images") or []
        if not h.get("title") or not new:
            continue
        old = old if old and old > new else None
        disc = ((h.get("price") or {}).get("discount") or {}).get("percentage") or (round((1 - new / old) * 100) if old else None)
        rows.append(make_row("JYSK", " ".join(str(h["title"]).split()), JYSK + (h.get("url") or ""), imgs[0]["url"] if imgs else "", old, new, disc or None))
    return rows


def search_via_mac(k, q):
    name = store_name(k)
    if k == "jysk":
        try:
            t0 = time.time()
            rows = jysk_api_search(q)
            if rows:
                return {"store": k, "name": name, "rows": rows, "via": "jysk-api", "s": round(time.time() - t0, 1)}
        except Exception:
            pass
    if k == "atb" and ATB_PROXY:
        try:
            t0 = time.time()
            rows = atb_proxy_search(q)
            if rows:
                return {"store": k, "name": name, "rows": rows, "via": "atb-search", "s": round(time.time() - t0, 1)}
        except Exception:
            pass
    if k in MS_SHOPS:
        try:
            t0 = time.time()
            rows = ms_search(k, q)
            if rows:
                return {"store": k, "name": name, "rows": rows, "via": "multisearch", "s": round(time.time() - t0, 1)}
        except Exception:
            pass
    ws = worker_status()
    if not ws.get("online"):
        return search_db_store(k, q, "цей магазин шукається через домашній комп'ютер — зараз він вимкнений, а в базі нічого не знайшлось")
    qid = uuid.uuid4().hex[:10]
    supa_req("POST", "queue", data=json.dumps([{"id": qid, "kind": "search", "params": {"store": k, "q": q}}],
                                               ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
    t0 = time.time()
    while time.time() - t0 < 24:
        time.sleep(0.6)
        try:
            r = supa_req("GET", f"queue?id=eq.{qid}&select=status,result").json()
        except Exception:
            continue
        if r and r[0]["status"] in ("done", "error") and r[0].get("result"):
            out = r[0]["result"]
            out["via"] = "mac"
            return out
    try:
        supa_req("PATCH", f"queue?id=eq.{qid}&status=eq.queued", data=json.dumps({"status": "expired"}).encode(),
                 headers={"Prefer": "return=minimal"})
    except Exception:
        pass
    return search_db_store(k, q, "домашній комп'ютер не встиг відповісти, а в базі нічого не знайшлось")


def search_one(k, q):
    """Пошук в одному магазині тут і зараз (не довше ~22 с)."""
    query, phrase = parse_query(q)
    job = Job()
    name = store_name(k)
    job.limits = {name: SEARCH1_LIMIT}
    t0 = time.time()
    err = None
    stop = threading.Timer(22, lambda: setattr(job, "cancel", True))   # довше не чекаємо — віддаємо, що встигли
    stop.daemon = True
    stop.start()
    try:
        run_listing(job, k, ADAPTERS[k]["search"](query), f"пошук «{query}»", is_promo=False,
                    keep=(lambda r: name_matches(r["name"], query, True)) if phrase else None)
    except Exception as e:
        err = str(e)[:200]
    stop.cancel()
    rows = [e for e in job.events if e.get("name")]
    if not rows and not err:
        err = next((x["m"] for x in job.log if x["m"].startswith("⚠")), None)
    return {"store": k, "name": name, "rows": rows, "s": round(time.time() - t0, 1), "error": err if not rows else None}


def job_atb_listing(url, title, label, catalog=False):
    def fn(job):
        job.title = title
        job.logm(f"Старт: {label}")
        fields = None
        if catalog:
            try:
                get_atb_categories()
            except Exception:
                pass
            fields = atb_category_fields(url, title)
        data = run_listing(job, "atb", url, title, is_promo=False, fields=fields)
        _finish(job, "АТБ")
        job.title = job.title or data["title"]
    return fn


# ═════════════════════════ ВЕБ-ІНТЕРФЕЙС ═════════════════════════
app = Flask(__name__)
app.add_url_rule("/api/search1", view_func=api_search1)
app.add_url_rule("/api/ai/chat", view_func=api_ai_chat, methods=["POST"])
app.add_url_rule("/api/ai/plan", view_func=api_ai_plan, methods=["POST"])
app.add_url_rule("/api/ai/ask", view_func=api_ai_ask, methods=["POST"])


def api_ai_check():
    """Перевірка ключа відвідувача: чи пускає Google."""
    k = user_ai_key()
    if not k:
        return jsonify({"ok": False, "error": "Це не схоже на ключ Gemini (має починатися з AIza… або AQ.…)"})
    try:
        r = requests.get(f"{_GL}/models", headers={"x-goog-api-key": k}, params={"pageSize": 5}, timeout=15)
    except Exception:
        return jsonify({"ok": False, "error": "Не вдалося перевірити — немає зв'язку з Google"})
    if r.status_code == 200:
        return jsonify({"ok": True})
    return jsonify({"ok": False, "error": "Google не прийняв цей ключ" + (" (вичерпано ліміт)" if r.status_code == 429 else "")})


app.add_url_rule("/api/ai/check", view_func=api_ai_check, methods=["POST"])


_VID_RE = re.compile(r"^[a-z0-9]{6,40}$")


def api_ai_log():
    """Зберігаємо переписку з ШІ-помічником (для історії відвідувача й статистики в адмінці)."""
    b = request.get_json(silent=True) or {}
    cid, vid = str(b.get("id") or ""), str(b.get("vid") or "")
    if not _VID_RE.match(cid) or not _VID_RE.match(vid) or not supa_on():
        return jsonify({"ok": False})
    data = b.get("data") if isinstance(b.get("data"), list) else []
    raw = json.dumps(data, ensure_ascii=False)
    if len(raw) > 400000:
        return jsonify({"ok": False, "error": "завелика переписка"})
    try:
        old = supa_req("GET", f"ai_chats?id=eq.{cid}&select=vid").json()
        if old and old[0].get("vid") != vid:
            return jsonify({"ok": False})
        row = {"id": cid, "vid": vid, "updated": datetime.now(timezone.utc).isoformat(), "q": str(b.get("q") or "")[:300],
               "turns": int(b.get("turns") or 0), "n_found": int(b.get("n_found") or 0), "n_kept": int(b.get("n_kept") or 0),
               "ms": int(b.get("ms") or 0), "own_key": bool(user_ai_key()), "data": data}
        supa_req("POST", "ai_chats?on_conflict=id", data=json.dumps([row], ensure_ascii=False).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    except Exception:
        log_exc("ШІ лог")
        return jsonify({"ok": False})
    return jsonify({"ok": True})


def api_ai_history():
    """Історія переписок відвідувача (лише його — за vid)."""
    vid, cid = request.args.get("vid", ""), request.args.get("id", "")
    if not _VID_RE.match(vid) or not supa_on():
        return jsonify({"items": []})
    try:
        if cid and _VID_RE.match(cid):
            r = supa_req("GET", f"ai_chats?id=eq.{cid}&vid=eq.{vid}&select=*").json()
            return jsonify({"item": r[0] if r else None})
        r = supa_req("GET", f"ai_chats?vid=eq.{vid}&select=id,q,updated,turns,n_kept&order=updated.desc&limit=60").json()
        return jsonify({"items": r})
    except Exception:
        return jsonify({"items": []})


def api_admin_ai_chats():
    cid = request.args.get("id", "")
    try:
        if cid:
            r = supa_req("GET", f"ai_chats?id=eq.{quote(cid)}&select=*").json()
            return jsonify({"item": r[0] if r else None})
        days = min(400, _an_days(30))
        since = (datetime.now(timezone.utc) - timedelta(days=days) if days else datetime.now(ZoneInfo("Europe/Kyiv")).replace(hour=0, minute=0, second=0, microsecond=0)).isoformat()
        f = f"ai_chats?updated=gte.{quote(since)}&select=id,vid,q,created,updated,turns,n_found,n_kept,ms,own_key&order=updated.desc&limit=300"
        q = (request.args.get("q") or "").strip()
        if q:
            f += "&q=ilike." + quote("*" + q.replace("*", "") + "*")
        return jsonify({"items": supa_req("GET", f).json()})
    except Exception as e:
        return jsonify({"error": str(e)[:200]}), 500


def api_admin_ai_cfg():
    if request.method == "POST":
        b = request.get_json(silent=True) or {}
        v = {}
        for k in ("min_found", "min_show", "max_queries", "day_all", "day_one"):
            if k in b:
                v[k] = max(1, min(5000 if k == "day_all" else 500, int(b[k] or AI_CFG_DEF[k])))
        if b.get("key") in ("own", "site"):
            if b["key"] == "site" and not ai_key():
                return jsonify({"error": "На сервері немає ключа Gemini. Додай GEMINI_API_KEY у Vercel → Settings → Environment Variables і зроби Redeploy"}), 400
            v["key"] = b["key"]
        for k in ("ask_prompt", "plan_prompt", "pick_prompt"):
            if k in b:
                v[k] = str(b[k] or "").strip()[:20000]
        try:
            ai_save(**v)
        except Exception as e:
            return jsonify({"error": "База не відповіла, не збережено: " + str(e)[:150]}), 502
    v, used = ai_cfg(), {}
    if supa_on() and request.args.get("used"):                    # скільки запитань сьогодні на ключі сайту
        try:
            day = datetime.now(ZoneInfo("Europe/Kyiv")).date()
            L = supa_req("GET", f"ai_quota?day=gte.{day - timedelta(days=13)}&who=eq.*&select=day,n&order=day").json()
            used = {x["day"]: -(-x["n"] // AI_CALLS) for x in L}
        except Exception:
            used = None
    return jsonify({"cfg": v, "site_key": bool(ai_key()), "used": used, "defaults": {"ask_prompt": AI_ASK, "plan_prompt": AI_PLAN, "pick_prompt": AI_PICK}})


app.add_url_rule("/api/ai/log", view_func=api_ai_log, methods=["POST"])
app.add_url_rule("/api/ai/history", view_func=api_ai_history, methods=["GET"])
app.add_url_rule("/api/admin/ai_chats", view_func=api_admin_ai_chats, methods=["GET"])
app.add_url_rule("/api/admin/ai_tab", view_func=api_admin_ai_tab, methods=["POST"])
app.add_url_rule("/api/admin/dock", view_func=api_admin_dock, methods=["GET", "POST"])
app.add_url_rule("/api/admin/head", view_func=api_admin_head, methods=["GET", "POST"])
app.add_url_rule("/api/admin/feed", view_func=api_admin_feed, methods=["GET", "POST"])
app.add_url_rule("/api/admin/app", view_func=api_admin_app, methods=["GET", "POST"])
app.add_url_rule("/api/admin/ui", view_func=api_admin_ui, methods=["POST"])
app.add_url_rule("/api/admin/ai_cfg", view_func=api_admin_ai_cfg, methods=["GET", "POST"])
app.add_url_rule("/api/ai/pick", view_func=api_ai_pick, methods=["POST"])


@app.route("/api/stores")
def api_stores():
    return jsonify(STORES)


# ─────────── викладання бази на GitHub (звідти Vercel оновлює сайт) ───────────
GH_REPO = os.environ.get("GITHUB_REPO") or "SergoRishala/atb-loot-parser"


def gh_token():
    return (os.environ.get("GITHUB_TOKEN") or (load_admin().get("site") or {}).get("gh_token") or "").strip()


def github_publish(msg):
    """Кладе в репозиторій public/tovars.json (+ stores.json, promos.json) одним комітом через Git Data API."""
    files = {"public/tovars.json": DB_FILE.read_bytes()}
    for name in ("stores.json", "promos.json"):
        if (DATA / name).exists():
            files["data/" + name] = (DATA / name).read_bytes()
    gh_commit(files, msg)
    n = json.loads(DB_FILE.read_text(encoding="utf-8")).get("count")
    return f"Викладено на GitHub ({n} товарів) — Vercel оновить сайт за 1–2 хвилини"


def gh_commit(files, msg):
    """Один коміт у main через Git Data API: files = {шлях у репозиторії: байти}."""
    import base64
    tok = gh_token()
    if not tok:
        raise RuntimeError("немає GitHub-токена (GITHUB_TOKEN у Vercel або в адмінці на Mac)")
    H = {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"}
    api = f"https://api.github.com/repos/{GH_REPO}"

    def call(method, url, **kw):
        r = requests.request(method, api + url, headers=H, timeout=120, **kw)
        if r.status_code >= 300:
            raise RuntimeError(f"GitHub {r.status_code}: {r.text[:160]}")
        return r.json()
    head = call("GET", "/git/ref/heads/main")["object"]["sha"]
    base_tree = call("GET", f"/git/commits/{head}")["tree"]["sha"]
    tree = []
    for path, data in files.items():
        blob = call("POST", "/git/blobs", json={"content": base64.b64encode(data).decode(), "encoding": "base64"})
        tree.append({"path": path, "mode": "100644", "type": "blob", "sha": blob["sha"]})
    t = call("POST", "/git/trees", json={"base_tree": base_tree, "tree": tree})["sha"]
    c = call("POST", "/git/commits", json={"message": f"{msg}: {datetime.now():%d.%m.%Y %H:%M}", "tree": t, "parents": [head]})["sha"]
    call("PATCH", "/git/refs/heads/main", json={"sha": c})


# ─────────── заставка (інтро) на головній ───────────
INTRO_FILE = CONF / "site.json"            # лежить у репозиторії — так налаштування переживає перезапуск Vercel
INTRO_KEY = "akcii_intro"
INTRO_CFG_DEFAULT = {"cs": 0.64, "rs": 0.86, "rad": 159, "ov": 1.08, "sp": 1.1, "dur": 5, "popd": 0.2, "cnt": 1.6, "cst": 0.35,
                     "ld": 0.8, "lst": 0.065, "uid": 0.7, "ease": "cubic-bezier(.65,0,.25,1)", "ord": "3"}
_EASES = {"cubic-bezier(.65,0,.25,1)", "cubic-bezier(.34,1.56,.64,1)", "cubic-bezier(.2,1.9,.4,.8)", "cubic-bezier(.9,0,.1,1)",
          "cubic-bezier(0,0,.2,1)", "linear"}
_intro_cache = [0, None]


def clean_intro_cfg(c):
    c = c if isinstance(c, dict) else {}
    out = dict(INTRO_CFG_DEFAULT)
    lim = {"cs": (0.3, 1.6), "rs": (0.4, 1.3), "rad": (60, 220), "ov": (0.6, 1.6), "sp": (-3, 3), "dur": (1, 12), "popd": (0, 0.5),
           "cnt": (0.2, 6), "cst": (0, 3), "ld": (0.1, 3), "lst": (0, 0.4), "uid": (0, 3)}
    for k, (a, b) in lim.items():
        try:
            out[k] = max(a, min(b, float(c.get(k, out[k]))))
        except (TypeError, ValueError):
            pass
    if c.get("ease") in _EASES:
        out["ease"] = c["ease"]
    if str(c.get("ord", "")) in ("0", "1", "2", "3"):
        out["ord"] = str(c["ord"])
    return out


def get_intro():
    """Чи показувати заставку + її налаштування. Порядок: KV (якщо є) → admin.json → site.json з репозиторію."""
    if _kv():
        if time.time() - _intro_cache[0] < 20 and _intro_cache[1]:
            return _intro_cache[1]
        try:
            v = _kv_cmd("GET", INTRO_KEY)
            if v:
                d = json.loads(v)
                r = {"on": bool(d.get("on", True)), "cfg": clean_intro_cfg(d.get("cfg"))}
                _intro_cache[:] = [time.time(), r]
                return r
        except Exception:
            pass
    site = load_admin()["site"]
    if "intro" in site:
        return {"on": bool(site["intro"]), "cfg": clean_intro_cfg(site.get("intro_cfg"))}
    try:
        d = json.loads(INTRO_FILE.read_text(encoding="utf-8"))
        return {"on": bool(d.get("intro", True)), "cfg": clean_intro_cfg(d.get("intro_cfg"))}
    except Exception:
        return {"on": True, "cfg": dict(INTRO_CFG_DEFAULT)}


@app.route("/api/admin/intro", methods=["POST"])
def api_admin_intro():
    d = request.get_json(force=True) or {}
    cur = get_intro()
    on = bool(d["on"]) if "on" in d else cur["on"]
    cfg = clean_intro_cfg(d["cfg"]) if isinstance(d.get("cfg"), dict) else cur["cfg"]
    with _admin_lock:
        ad = load_admin()
        ad["site"]["intro"], ad["site"]["intro_cfg"] = on, cfg
        save_admin(ad)
    try:
        sj = json.loads(INTRO_FILE.read_text(encoding="utf-8"))
    except Exception:
        sj = {}
    sj.update(intro=on, intro_cfg=cfg)                  # адресу Supabase й інше в site.json не чіпаємо
    body = json.dumps(sj, ensure_ascii=False, indent=1) + "\n"
    try:
        INTRO_FILE.write_text(body, encoding="utf-8")
    except Exception:
        pass                                              # на Vercel папка проєкту тільки для читання
    saved = []
    if _kv():
        try:
            _kv_cmd("SET", INTRO_KEY, json.dumps({"on": on, "cfg": cfg}))
            _intro_cache[:] = [0, None]
            saved.append("одразу для всіх")
        except Exception:
            pass
    if gh_token():
        try:
            gh_commit({"data/site.json": body.encode()}, "Заставка " + ("увімкнена" if on else "вимкнена"))
            saved.append("на GitHub (сайт оновиться за 1–2 хв)")
        except Exception as e:
            saved.append("⚠ GitHub: " + str(e)[:120])
    if not saved:
        saved.append("тільки на цьому сервері" + (" — щоб назавжди, додай GITHUB_TOKEN у Vercel" if PUBLIC else ""))
    return jsonify({"ok": True, "on": on, "cfg": cfg, "msg": "Збережено " + ", ".join(saved)})


@app.route("/api/admin/supabase", methods=["POST"])
def api_admin_supabase():
    """Зберегти адресу й ключі Supabase (на Mac — в admin.json, який не йде на GitHub)."""
    d = request.get_json(force=True) or {}
    with _admin_lock:
        ad = load_admin()
        for f, k in (("url", "supabase_url"), ("key", "supabase_key")):
            v = str(d.get(f) or "").strip()
            if v:
                if f == "url" and not re.match(r"^https://[a-z0-9-]+\.supabase\.co/?$", v):
                    return jsonify({"error": "адреса має бути як https://xxxx.supabase.co"}), 400
                ad["site"][k] = v.rstrip("/")
        save_admin(ad)
    sc = supa_cfg()
    if sc["url"]:                                 # адреса (без ключа) — у site.json, щоб сервер на Vercel її знав
        try:
            sj = json.loads(INTRO_FILE.read_text(encoding="utf-8")) if INTRO_FILE.exists() else {}
            sj.update(supabase_url=sc["url"])
            sj.pop("supabase_anon", None)
            INTRO_FILE.write_text(json.dumps(sj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        except Exception:
            pass
    try:
        ok = supa_req("GET", "products?select=key&limit=1") and True
        return jsonify({"ok": True, "msg": "З'єднання з Supabase є ✓"})
    except Exception as e:
        return jsonify({"ok": True, "msg": "Збережено, але перевірка не пройшла: " + str(e)[:200]})


@app.route("/api/admin/supabase/test")
def api_admin_supabase_test():
    """Перевірка зв'язку з Supabase: читання й запис секретним ключем."""
    c = supa_cfg()
    checks = []

    def step(name, fn):
        t = time.time()
        try:
            msg = fn()
            checks.append({"name": name, "ok": True, "ms": int((time.time() - t) * 1000), "msg": msg})
        except Exception as e:
            checks.append({"name": name, "ok": False, "ms": int((time.time() - t) * 1000), "msg": str(e)[:200]})

    def read_products():
        if not c["key"]:
            raise RuntimeError("немає секретного ключа (SUPABASE_SERVICE_KEY)")
        r = supa_req("GET", "products?select=key", headers={"Prefer": "count=exact", "Range": "0-0"})
        return f"товарів у базі: {int(r.headers.get('Content-Range', '*/0').split('/')[-1] or 0):,}".replace(",", " ")

    def write_secret():
        if not c["key"]:
            raise RuntimeError("немає секретного ключа (SUPABASE_SERVICE_KEY) — запис не працюватиме")
        stamp = datetime.now().isoformat(timespec="seconds")
        src = "Vercel" if PUBLIC else "Mac"
        supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "ping", "v": {"t": stamp, "from": src}}]).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        back = supa_req("GET", "meta?k=eq.ping&select=v").json()
        if not back or back[0]["v"].get("t") != stamp:
            raise RuntimeError("записали, але прочитати назад не вдалося")
        return f"записано й прочитано назад ({src}, {stamp[11:]})"

    def read_meta():
        head = supa_req("GET", "meta?k=eq.db&select=v").json()
        v = (head or [{}])[0].get("v") or {}
        return f"остання повна база: {v.get('updated') or '—'}, {v.get('count') or 0} товарів"

    if not c["url"]:
        checks.append({"name": "Налаштування", "ok": False, "ms": 0, "msg": "адреса Supabase не задана"})
    else:
        step("Читання товарів", read_products)
        step("Відомості про базу", read_meta)
        step("Запис (як парсер)", write_secret)
    return jsonify({"ok": all(x["ok"] for x in checks), "checks": checks, "url": c["url"],
                    "dashboard": "https://supabase.com/dashboard/project/" + c["url"].split("//")[-1].split(".")[0] + "/editor" if c["url"] else None})


@app.errorhandler(Exception)
def _on_error(e):
    from werkzeug.exceptions import HTTPException
    if isinstance(e, HTTPException):
        if e.code >= 500:
            log_event("error", f"HTTP {e.code} {request.method} {request.path}", ctx={"desc": e.description})
        return e
    log_event("error", f"Збій на сервері: {type(e).__name__}: {e}", ctx={"path": request.path, "method": request.method,
              "args": dict(request.args)}, tb=traceback.format_exc())
    if request.path.startswith("/api/"):
        return jsonify({"error": f"Збій на сервері: {type(e).__name__}: {str(e)[:300]} (деталі — в адмінці, «Журнал»)"}), 500
    return Response("Збій на сервері — деталі в адмінці, у розділі «Журнал»", status=500)


@app.route("/api/admin/logs")
def api_admin_logs():
    """Журнал: з Supabase (усі екземпляри сервера + Mac), а якщо нема ключа — з пам'яті цього екземпляра."""
    level = request.args.get("level", "")
    q = (request.args.get("q") or "").strip()
    job = re.sub(r"[^a-f0-9]", "", request.args.get("job", ""))
    limit = max(10, min(1000, int(request.args.get("limit", 300) or 300)))
    _log_flush()
    if supa_on():
        try:
            f = ["select=t,level,src,inst,job,msg,ctx,tb", "order=t.desc", f"limit={limit}"]
            if level == "error":
                f.append("level=eq.error")
            elif level == "warn":
                f.append("level=in.(warn,error)")
            if job:
                f.append(f"job=eq.{job}")
            if q:
                f.append("msg=ilike." + requests.utils.quote(f"*{q.replace('*', '')}*"))
            rows = supa_req("GET", "logs?" + "&".join(f)).json()
            return jsonify({"items": rows, "from": "Supabase", "inst": INSTANCE, "src": SRC})
        except Exception as e:
            log_event("warn", f"Журнал із Supabase не прочитався: {e}")
    rows = list(LOG_RING)[::-1]
    if level == "error":
        rows = [r for r in rows if r["level"] == "error"]
    elif level == "warn":
        rows = [r for r in rows if r["level"] in ("warn", "error")]
    if job:
        rows = [r for r in rows if r.get("job") == job]
    if q:
        rows = [r for r in rows if q.lower() in r["msg"].lower()]
    return jsonify({"items": rows[:limit], "from": "пам'ять цього екземпляра", "inst": INSTANCE, "src": SRC})


@app.route("/api/admin/logs/clear", methods=["POST"])
def api_admin_logs_clear():
    LOG_RING.clear()
    if supa_on():
        try:
            supa_req("DELETE", "logs?id=gt.0", headers={"Prefer": "return=minimal"})
        except Exception as e:
            return jsonify({"error": str(e)[:200]}), 502
    return jsonify({"ok": True})


@app.route("/api/admin/db/clear", methods=["POST"])
def api_admin_db_clear():
    """Очистити базу: усю, один магазин або «сміття» (без ціни). Перед цим — резервна копія файлом."""
    d = request.get_json(force=True) or {}
    if d.get("confirm") != "ОЧИСТИТИ":
        return jsonify({"error": "Потрібне підтвердження: напиши ОЧИСТИТИ"}), 400
    scope, store = d.get("scope") or "all", (d.get("store") or "").strip()
    with _db_lock:
        data = read_db()
        items = data.get("products") or []
        if scope == "store":
            if not store:
                return jsonify({"error": "Не вибрано магазин"}), 400
            keep = [p for p in items if p.get("store") != store]
        elif scope == "junk":
            keep = [p for p in items if (_num(p.get("new_price")) or 0) > 0 and (p.get("name") or "").strip()]
        else:
            keep = []
        removed = len(items) - len(keep)
        backup = DATA / f"tovars_backup_{datetime.now():%Y-%m-%d_%H-%M-%S}_{uuid.uuid4().hex[:4]}.json"
        try:
            if DB_FILE.exists():
                shutil.copyfile(DB_FILE, backup)
        except Exception:
            backup = None
        data["merged"] = datetime.now().isoformat(timespec="seconds")
        write_db(DB_FILE, data, keep, sync=False)
    if scope in ("all", "store"):
        with _admin_lock:                     # «продовжити з місця зупинки» після очищення починає спочатку
            ad = load_admin()
            ad["progress"] = {}
            save_admin(ad)
    msg = f"Видалено {removed} товарів, лишилось {len(keep)}"
    if backup:
        msg += f". Резервна копія: {backup.name}" + (" (на Vercel вона тимчасова)" if PUBLIC else "")
    if supa_on():
        try:
            if scope != "junk":                   # знайдене пошуком база береже від видалення, тут прибираємо й його
                supa_req("PATCH", "products?found_at=not.is.null" + (f"&store=eq.{quote(store, safe='')}" if scope == "store" else ""),
                         data=b'{"found_at":null}', headers={"Prefer": "return=minimal"})
            if keep:
                supa_push(log=lambda m: None)
            else:
                supa_req("DELETE", "products?key=not.is.null", headers={"Prefer": "return=minimal"})
                head = {k: v for k, v in read_db().items() if k != "products"}
                supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "db", "v": head}], ensure_ascii=False).encode(),
                         headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
                _supa_state["info"] = None
            msg += " — і в Supabase теж"
        except Exception as e:
            log_exc("Очищення бази в Supabase")
            msg += f" ⚠ але в Supabase не вдалося: {str(e)[:150]}"
    elif supa_read_on():
        msg += " ⚠ у Supabase зміни не потрапили — немає секретного ключа"
    log_event("warn", f"Очищення бази ({scope}{' ' + store if store else ''}): {msg}")
    return jsonify({"ok": True, "msg": msg, "removed": removed, "left": len(keep)})


@app.route("/api/admin/supabase/push", methods=["POST"])
def api_admin_supabase_push():
    try:
        return jsonify({"ok": True, "msg": supa_push(log=lambda m: None)})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/publish", methods=["POST"])
def api_admin_publish():
    try:
        return jsonify({"ok": True, "msg": github_publish("Оновлення бази з адмінки")})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/gh_token", methods=["POST"])
def api_admin_gh_token():
    tok = str((request.get_json(silent=True) or {}).get("token") or "").strip()
    with _admin_lock:
        ad = load_admin()
        ad.setdefault("site", {})["gh_token"] = tok
        save_admin(ad)
    return jsonify({"ok": True})


# ─────────── пропозиції магазинів від відвідувачів ───────────
SUGGEST_FILE = DATA / "suggestions.json"
SUGGEST_KEY = "akcii_store_suggestions"
_suggest_tries = {}


def _kv():
    """Сховище Vercel KV / Upstash (якщо підключене в проєкті Vercel) — там пропозиції не зникають."""
    url = (os.environ.get("KV_REST_API_URL") or os.environ.get("UPSTASH_REDIS_REST_URL") or "").strip()
    tok = (os.environ.get("KV_REST_API_TOKEN") or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or "").strip()
    return (url, tok) if url and tok else None


def _kv_cmd(*cmd):
    url, tok = _kv()
    r = requests.post(url, json=list(cmd), headers={"Authorization": f"Bearer {tok}"}, timeout=10)
    r.raise_for_status()
    return r.json().get("result")


@app.route("/api/suggest", methods=["POST"])
def api_suggest():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    tries = [t for t in _suggest_tries.get(ip, []) if now - t < 3600]
    if len(tries) >= 10:
        return jsonify({"error": "Забагато пропозицій за годину — спробуй пізніше"}), 429
    d = request.get_json(silent=True) or {}
    name = " ".join(str(d.get("name") or "").split())[:80]
    text = str(d.get("text") or "").strip()[:2000]
    if len(name) < 2:
        return jsonify({"error": "Впиши назву магазину"}), 400
    item = {"name": name, "text": text, "at": datetime.now().isoformat(timespec="seconds")}
    _suggest_tries[ip] = tries + [now]
    saved = False
    if _kv():
        try:
            _kv_cmd("LPUSH", SUGGEST_KEY, json.dumps(item, ensure_ascii=False))
            _kv_cmd("LTRIM", SUGGEST_KEY, 0, 499)
            saved = True
        except Exception:
            pass
    try:
        old = json.loads(SUGGEST_FILE.read_text(encoding="utf-8")) if SUGGEST_FILE.exists() else []
        SUGGEST_FILE.write_text(json.dumps([item] + old[:499], ensure_ascii=False, indent=1), encoding="utf-8")
        saved = True
    except Exception:
        pass
    if supa_on():
        try:
            supa_req("POST", "store_ideas", data=json.dumps({"name": name, "text": text, "vid": guest._vid(d.get("vid")) or None}, ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
            saved = True
        except Exception:
            log_exc("Пропозиція магазину")
    if notify.on_idea(name, text):
        saved = True
    return jsonify({"ok": saved})


@app.route("/api/admin/suggestions")
def api_admin_suggestions():
    if supa_on():
        try:
            return jsonify({"items": supa_req("GET", "store_ideas?select=id,at,name,text&order=at.desc&limit=300").json(), "persistent": True})
        except Exception as e:
            return jsonify({"error": "База не відповіла: " + str(e)[:150]}), 502
    out, seen = [], set()
    if _kv():
        try:
            out += [json.loads(x) for x in (_kv_cmd("LRANGE", SUGGEST_KEY, 0, 499) or [])]
        except Exception:
            pass
    try:
        out += json.loads(SUGGEST_FILE.read_text(encoding="utf-8")) if SUGGEST_FILE.exists() else []
    except Exception:
        pass
    uniq = []
    for x in sorted(out, key=lambda x: x.get("at", ""), reverse=True):
        k = (x.get("name"), x.get("at"))
        if k not in seen:
            seen.add(k)
            uniq.append(x)
    return jsonify({"items": uniq, "persistent": bool(_kv()) or not PUBLIC})


PROMOS_FILE = DATA / "promos.json"                 # останні банери акцій, які вдалося завантажити


def _promos_snapshot():
    snap = {}
    for f in (CONF / "promos.json", PROMOS_FILE):    # спершу знімок із репозиторію, поверх — свіжіший локальний
        try:
            snap.update(json.loads(f.read_text(encoding="utf-8")))
        except Exception:
            pass
    return snap


@app.route("/api/promos")
def api_promos():
    """Банери акцій магазину. Якщо сайт не пустив (напр. Cloudflare на Vercel) — останній збережений знімок."""
    key = request.args.get("store", "atb")
    err = None
    try:
        got = get_store_promos(key)
        ad = ADAPTERS.get(key) or {}
        if ad.get("banners"):                      # банери з фото, хоч товари й беруться одним списком
            try:
                got = list(got or []) + cached("banners:" + key, ad["banners"])
            except Exception:
                pass
        if got and any(p.get("image") for p in got):
            try:
                snap = {}
                if PROMOS_FILE.exists():
                    snap = json.loads(PROMOS_FILE.read_text(encoding="utf-8"))
                snap[key] = got
                PROMOS_FILE.write_text(json.dumps(snap, ensure_ascii=False), encoding="utf-8")
            except Exception:
                pass
        if got:
            return jsonify(got)
    except Exception as e:
        err = str(e)
    old = _promos_snapshot().get(key)
    if old:
        return jsonify(old)
    return jsonify({"error": err or "акцій не знайдено"}), 502


@app.route("/api/overview")
def api_overview():
    key = request.args.get("store", "")
    data = {"stores": overview()}
    if key in ADAPTERS:
        hit = _cache.get("promos:" + key)
        promos = ADAPTERS[key].get("promos_static") or (hit[1] if hit else [])
        data["promo_stats"] = {p["url"]: _pstats.get(p["url"]) for p in promos}
    return jsonify(data)


@app.route("/api/categories")
def api_categories():
    try:
        return jsonify(get_atb_categories())
    except Exception as e:
        return jsonify({"error": str(e)}), 502


@app.route("/api/job", methods=["POST"])
def api_job():
    d = request.get_json(force=True) or {}
    kind = d.get("type")
    if kind == "promo":
        key = d.get("store")
        if key not in ADAPTERS or not d.get("url"):
            return jsonify({"error": "Невідома акція"}), 400
        fn = job_promo(key, d["url"], d.get("title", ""))
        after = after_job("promo")
    elif kind == "queue":
        return api_queue()
    elif kind == "update":
        target = d.get("target", "main")
        jid = start_update(target if target in ("new", "append") else "main", auto=False,
                           settings=d.get("settings"), save_default=bool(d.get("save_default")), jid=d.get("jid"))
        return hold_job(jid) if d.get("hold") and jid == d.get("jid") else jsonify({"id": jid})
    elif kind == "stores":
        keys = [k for k in (d.get("stores") or []) if k in ADAPTERS]
        if not keys:
            return jsonify({"error": "Не вибрано магазин"}), 400
        fn = job_stores(keys)
        after = after_job("stores")
    elif kind == "url":
        url = (d.get("url") or "").strip()
        if not url.startswith("http"):
            url = "https://" + url
        if not urlparse(url).netloc:
            return jsonify({"error": "Некоректне посилання"}), 400
        fn = job_url(url)
        after = after_job("url", url, [], {"type": "url", "url": url})
    elif kind == "search":
        q = (d.get("query") or "").strip()
        keys = [k for k in (d.get("stores") or []) if k in ADAPTERS and ADAPTERS[k].get("search")]
        if not q or not keys:
            return jsonify({"error": "Порожній запит або не вибрано магазин"}), 400
        fn = job_search(q, keys)
        after = after_job("search", q, keys, {"type": "search", "query": q, "stores": keys})
    elif kind == "discover":
        if not (d.get("url") or "").strip():
            return jsonify({"error": "Вкажи адресу сайту"}), 400
        return jsonify({"id": start_job(job_discover(d["url"], d.get("name", ""), d.get("group", ""), d.get("color", ""),
                                                     d.get("limit")))})
    elif kind == "catalog":
        url = urljoin(ATB, d.get("url", ""))
        if "/catalog/" not in url:
            return jsonify({"error": "Це не посилання на категорію"}), 400
        t = d.get("title", "")
        fn = job_atb_listing(url, t, f"категорія АТБ «{t}»", catalog=True)
        after = after_job("catalog", f"Категорія АТБ: {t}", ["atb"], {"type": "catalog", "url": d.get("url", ""), "title": t})
    else:
        return jsonify({"error": "Невідомий тип"}), 400
    jid = start_job(fn, on_done=after, jid=d.get("jid"))
    return hold_job(jid) if d.get("hold") else jsonify({"id": jid})


HOLD_MAX = int(os.environ.get("JOB_HOLD_SECONDS") or 270)


def hold_job(jid):
    """На Vercel екземпляр живе, поки відкритий запит. Тому запит, що запустив задачу, тримаємо відкритим,
    доки вона не закінчиться (або майже до ліміту Vercel — тоді зупиняємо зі збереженням зібраного)."""
    job = _jobs.get(jid)
    if not PUBLIC or not job:
        return jsonify({"id": jid})
    t0 = time.time()
    while job.status == "running" and time.time() - t0 < HOLD_MAX:
        time.sleep(0.5)
    if job.status == "running":
        job.logm(f"⏱ Минуло {HOLD_MAX} с — це межа сервера Vercel. Зупиняю й зберігаю зібране "
                 "(повне оновлення всіх магазинів краще запускати на Mac)")
        job.save_partial, job.cancel = True, True
        t1 = time.time()
        while job.status == "running" and time.time() - t1 < 25:
            time.sleep(0.5)
    return jsonify({"id": jid, "status": job.status})


# ─────────── черга задач для Mac: сайт ставить задачу, програма на Mac її виконує ───────────
MAC_ONLY = {"eva", "avrora", "jysk"}          # ці сайти не пускають сервери Vercel


@app.route("/api/queue", methods=["POST"])
def api_queue():
    """Поставити оновлення в чергу для Mac (naradari.command). Стан видно так само, як у звичайної задачі."""
    if not supa_on():
        return jsonify({"error": "Черга працює через Supabase — потрібен секретний ключ"}), 400
    d = request.get_json(force=True) or {}
    jid = d.get("jid") if re.fullmatch(r"[a-f0-9]{10}", str(d.get("jid") or "")) else uuid.uuid4().hex[:10]
    params = {"target": d.get("target") if d.get("target") in ("main", "append") else "main",
              "settings": clean_settings(d.get("settings")), "save_default": False}
    now = datetime.now().astimezone().isoformat()
    names = ", ".join(store_name(k) for k in params["settings"]["stores"])
    supa_req("POST", "queue", data=json.dumps([{"id": jid, "params": params}], ensure_ascii=False).encode(),
             headers={"Prefer": "return=minimal"})
    supa_req("POST", "jobs?on_conflict=id", data=json.dumps([{
        "id": jid, "status": "queued", "title": f"Оновлення на Mac: {names}", "updated_at": now, "src": "черга", "inst": "",
        "snap": {"stats": {}, "per": [], "current": [], "elapsed": 0, "is_update": True, "limits": {}},
        "log": [{"t": datetime.now().strftime("%H:%M:%S"), "m": f"⏳ Задача в черзі для Mac: {names}. Чекаю, поки її візьме програма на Mac (naradari.command)…"}],
        "log_from": 0}], ensure_ascii=False).encode(), headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    log_event("info", f"Задача поставлена в чергу для Mac: {names}", job=jid)
    return jsonify({"id": jid, "queued": True})


def worker_status():
    try:
        v = (supa_req("GET", "meta?k=eq.worker&select=v").json() or [{}])[0].get("v") or {}
        age = (datetime.now().astimezone() - datetime.fromisoformat(v["t"])).total_seconds() if v.get("t") else None
        return {"online": age is not None and age < 45, "age": int(age) if age is not None else None, "busy": v.get("busy")}
    except Exception:
        return {"online": False, "age": None}


def queue_worker():
    """На Mac: кожні 4 с перевіряє чергу в Supabase і виконує задачі; раз на 15 с каже «я онлайн».
    Береться лише свіже (до 15 хв): стара задача з минулого разу сама оновлення не запускає."""
    last_ping = 0
    try:                                          # задачі, які обірвались, коли програму закрили, — більше не «йдуть»
        if supa_on():
            old = quote((datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat(timespec="seconds"), safe="")
            for f in (f"status=eq.taken&worker=neq.{INSTANCE}", f"status=eq.queued&created_at=lt.{old}"):
                supa_req("PATCH", f"queue?kind=eq.update&{f}", data=json.dumps({
                    "status": "cancelled", "finished_at": datetime.now().astimezone().isoformat()}).encode(), headers={"Prefer": "return=minimal"})
    except Exception:
        log_exc("Черга задач (Mac)")
    while True:
        try:
            if supa_on():
                busy = bool(_update["job"] and _update["job"] in _jobs and _jobs[_update["job"]].status == "running")
                if time.time() - last_ping > 15:
                    supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "worker", "v": {
                        "t": datetime.now().astimezone().isoformat(), "inst": INSTANCE, "busy": busy}}]).encode(),
                        headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
                    last_ping = time.time()
                if not busy:
                    fresh = quote((datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat(timespec="seconds"), safe="")
                    rows = supa_req("GET", f"queue?kind=eq.update&status=eq.queued&created_at=gt.{fresh}&order=created_at.asc&limit=1&select=id,params").json()
                    if rows:
                        q = rows[0]
                        got = supa_req("PATCH", f"queue?id=eq.{q['id']}&status=eq.queued", data=json.dumps({
                            "status": "taken", "worker": INSTANCE, "taken_at": datetime.now().astimezone().isoformat()}).encode(),
                            headers={"Prefer": "return=representation"}).json()
                        if got:                           # задачу взяв саме цей Mac
                            pr = q.get("params") or {}
                            log_event("info", "Mac узяв задачу з черги", job=q["id"])
                            _tl.from_queue = True
                            try:
                                jid = start_update(pr.get("target", "main"), auto=False, settings=pr.get("settings"), jid=q["id"])
                            finally:
                                _tl.from_queue = False
                            job = _jobs.get(jid)
                            if pr.get("cmp"):             # галочка «Ще дознайти товари для порівняння»
                                threading.Thread(target=compare.nightly, args=(job,), daemon=True).start()
                            while job and job.status == "running":
                                time.sleep(2)
                            supa_req("PATCH", f"queue?id=eq.{q['id']}", data=json.dumps({
                                "status": job.status if job else "error", "finished_at": datetime.now().astimezone().isoformat()}).encode(),
                                headers={"Prefer": "return=minimal"})
                            continue
        except Exception:
            log_exc("Черга задач (Mac)")
            time.sleep(20)
        time.sleep(4)


# ─────────── статистика відвідувачів ───────────
_trk_rate = {}
_TRK_SALT = os.environ.get("TRACK_SALT") or "akcii-" + (os.environ.get("VERCEL_PROJECT_ID") or "local")
TRK_TYPES = {"visit", "page", "leave", "search", "search_done", "store_open", "story_open", "product_open", "cart_add", "cart_remove",
             "cart_open", "tab", "category", "promo_open", "suggest_open", "contacts_open", "sort_open", "page_next", "store_menu", "out_click", "alert_add", "tg_link", "a2h", "radar_store", "receipt"}


def ua_info(ua):
    u = ua or ""
    dev = "планшет" if re.search(r"iPad|Tablet", u) else "телефон" if re.search(r"Mobi|iPhone|Android", u) else "комп'ютер"
    os_ = ("iOS" if re.search(r"iPhone|iPad|iPod", u) else "Android" if "Android" in u else "Windows" if "Windows" in u
           else "macOS" if "Mac OS X" in u else "Linux" if "Linux" in u else "?")
    br = ("Edge" if "Edg/" in u else "Opera" if "OPR/" in u else "Samsung" if "SamsungBrowser" in u else "Chrome" if re.search(r"Chrome|CriOS", u)
          else "Firefox" if re.search(r"Firefox|FxiOS", u) else "Safari" if "Safari" in u else "?")
    if re.search(r"Instagram|FBAN|FBAV|Telegram|TikTok|Viber", u):
        br = re.search(r"Instagram|FBAN|FBAV|Telegram|TikTok|Viber", u).group(0).replace("FBAN", "Facebook").replace("FBAV", "Facebook")
    if re.search(r"bot|crawl|spider|Lighthouse|HeadlessChrome", u, re.I):
        dev = "бот"
    return dev, os_, br


@app.route("/api/track", methods=["POST"])
def api_track():
    """Події з сайту (що шукали, що відкривали, куди переходили) → таблиця events у Supabase."""
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    hits = [t for t in _trk_rate.get(ip, []) if now - t < 60]
    if len(hits) > 60:
        return "", 204
    _trk_rate[ip] = hits + [now]
    if len(_trk_rate) > 5000:
        _trk_rate.clear()
    try:
        d = json.loads(request.get_data(as_text=True) or "{}")
    except Exception:
        return "", 204
    vid = re.sub(r"[^a-z0-9]", "", str(d.get("vid") or ""))[:24]
    sid = re.sub(r"[^a-z0-9]", "", str(d.get("sid") or ""))[:24]
    if not vid or not supa_on():
        return "", 204
    meta = d.get("meta") or {}
    ua = request.headers.get("User-Agent", "")[:300]
    dev, os_, br = ua_info(ua)
    ref = str(meta.get("ref") or "")[:300]
    ref_host = urlparse(ref).netloc.replace("www.", "") if ref else ""
    if ref_host and ref_host == request.host:
        ref_host = ""
    from urllib.parse import unquote
    city = unquote(request.headers.get("X-Vercel-IP-City", "")) or None
    country = request.headers.get("X-Vercel-IP-Country") or None
    base = {"vid": vid, "sid": sid, "path": str(meta.get("path") or "")[:200], "ref": ref or None, "ref_host": ref_host or None,
            "device": dev, "os": os_, "browser": br, "ua": ua, "country": country, "city": city,
            "lang": str(meta.get("lang") or "")[:20], "screen": str(meta.get("screen") or "")[:20], "tz": str(meta.get("tz") or "")[:40],
            "utm": meta.get("utm") if isinstance(meta.get("utm"), dict) and meta.get("utm") else None,
            "ip_hash": hashlib.sha256((_TRK_SALT + ip).encode()).hexdigest()[:16] if ip else None,
            "visits": int(d.get("visits") or 0) or None, "standalone": bool(meta.get("standalone")),
            "fp": re.sub(r"[^a-z0-9]", "", str(meta.get("fp") or ""))[:24] or None, "is_admin": is_admin()}
    rows, taps = [], []
    for ev in (d.get("events") or [])[:50]:
        if isinstance(ev, dict) and ev.get("type") == "tap":
            row = _tap_row(ev, base)
            if row:
                taps.append(row)
            continue
        if not isinstance(ev, dict) or ev.get("type") not in TRK_TYPES:
            continue
        data = ev.get("data") if isinstance(ev.get("data"), dict) else {}
        data = json.loads(json.dumps(data, ensure_ascii=False, default=str)[:3000]) if len(json.dumps(data, default=str)) <= 3000 else {"cut": True}
        try:
            t = datetime.fromisoformat(str(ev.get("ts")).replace("Z", "+00:00"))
            if abs((datetime.now(t.tzinfo) - t).total_seconds()) > 86400:
                t = None
        except Exception:
            t = None
        rows.append(dict(base, type=ev["type"], data=data, **({"t": t.isoformat()} if t else {})))
    env = _env_clean(meta.get("env"))
    if env:
        try:
            _rpc("guest_env_put", p_vid=vid, p_sid=sid, p_batt=env.pop("batt", None), p_chg=env.pop("chg", None), p_data=env)
        except Exception:
            log_exc("Запис стану пристрою")
    _net_put(vid, sid, ip, city, country, env.get("net"))
    if rows:
        def send():
            try:
                supa_req("POST", "events", data=json.dumps(rows, ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
            except Exception:
                log_exc("Запис статистики відвідувачів")
        send()
    if taps:
        try:
            supa_req("POST", "taps", data=json.dumps(taps, ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
        except Exception:
            log_exc("Запис натискань для теплової карти")
    mv = _moves_row(d.get("mv"), base)
    if mv:
        try:
            supa_req("POST", "moves", data=json.dumps(mv, ensure_ascii=False).encode(), headers={"Prefer": "return=minimal"})
        except Exception:
            log_exc("Запис гортання для відтворення візиту")
    return "", 204


_KEYS = re.compile(r"(AIza|AQ\.)[\w.-]*")            # ключ ШІ, якщо гість вставив його не в те поле


def _mv_ok(r):
    return isinstance(r, list) and len(r) > 1 and type(r[0]) is int and 0 <= r[0] < 864e5 and r[1] in _MV_KINDS


_MV_KINDS = ("s", "v", "o", "c", "h", "r", "f", "i", "p", "g", "a", "x")


def _moves_row(mv, base):
    """Гортання, рух пальця, набір у пошуку, розмова з ШІ, товари на екрані, вибране в «Статистиці» й перемикання вікон для відтворення візиту: [[мс, вид, …], …], лише прості значення відомих видів."""
    L = mv.get("d") if isinstance(mv, dict) else None
    if not isinstance(L, list) or not L or not base["sid"]:
        return None

    def val(v, deep=0, lim=300):
        if v is None or isinstance(v, (bool, int)) or (isinstance(v, float) and v == v and abs(v) < 1e12):
            return v
        if isinstance(v, str):
            return _KEYS.sub("•••", v.replace("\x00", ""))[:lim]
        if isinstance(v, list) and deep < 2:
            return [val(x, deep + 1) for x in v[:24]]
        return None
    out = [[val(x) for x in r[:12]] for r in L[:600] if _mv_ok(r)]
    for r, src in zip(out, (r for r in L[:600] if _mv_ok(r))):
        if r[1] == "a" and len(r) > 4 and isinstance(src[4], str):      # повідомлення в розмові з ШІ довші за інші рядки
            r[4] = val(src[4], lim=4000)
    if not out or len(json.dumps(out)) > 200000:
        return None
    now = datetime.now(timezone.utc)
    try:
        t = datetime.fromisoformat(str(mv.get("t")).replace("Z", "+00:00"))
        if abs((now - t).total_seconds()) > 86400:
            t = now
    except Exception:
        t = now
    return {"t": t.isoformat(), "vid": base["vid"], "sid": base["sid"], "d": out}


_ENV_SET = {"theme": {"dark", "light"}, "net": {"wifi", "cellular", "ethernet", "bluetooth", "wimax", "none", "other"}, "eff": {"slow-2g", "2g", "3g", "4g"},
            "push": {"granted", "default", "denied"}}


_net_seen = {}


def _net_put(vid, sid, ip, city, country, net):
    """IP і тип з'єднання візиту → guest_net; ту саму мережу пишемо не частіше ніж раз на 5 хвилин."""
    net = net if net in ("wifi", "cellular", "ethernet") else None
    key, now = (vid, sid, ip, net), time.time()
    if not ip or now - _net_seen.get(key, 0) < 300:
        return
    if len(_net_seen) > 5000:
        _net_seen.clear()
    try:
        _rpc("guest_net_put", p_vid=vid, p_sid=sid, p_ip=ip[:45], p_city=city, p_country=country, p_net=net)
        _net_seen[key] = now
    except Exception:
        log_exc("Запис мережі гостя")


def _env_clean(d):
    """Стан пристрою під час візиту (заряд, тема, з'єднання): лише відомі поля правильного вигляду."""
    out = {}
    for k, v in (d.items() if isinstance(d, dict) else ()):
        if k in _ENV_SET and isinstance(v, str) and v in _ENV_SET[k]:
            out[k] = v
        elif k in ("chg", "save") and isinstance(v, bool):
            out[k] = v
        elif k == "batt" and type(v) is int and 0 <= v <= 100:
            out[k] = v
        elif k == "load" and type(v) is int and 0 < v < 300000:
            out[k] = v
        elif k == "dpr" and isinstance(v, (int, float)) and not isinstance(v, bool) and 0.5 <= v <= 6:
            out[k] = round(v, 2)
        elif k in ("model", "osv") and isinstance(v, str):
            v = re.sub(r"[^\w .()+/-]", "", v).strip()[:40]
            if v:
                out[k] = v
    return out


def _tap_row(ev, base):
    """Одне натискання для теплової карти: кнопка, місце на сторінці, підпис і точка всередині кнопки."""
    d = ev.get("data")
    if not isinstance(d, dict) or not isinstance(d.get("k"), str) or not d["k"]:
        return None

    def num(v, lo, hi):
        return max(lo, min(hi, v)) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v else None
    now = datetime.now(timezone.utc)
    try:
        t = datetime.fromisoformat(str(ev.get("ts")).replace("Z", "+00:00"))
        if abs((now - t).total_seconds()) > 86400:
            t = now
    except Exception:
        t = now
    w = num(d.get("w"), 0, 20000)
    return {"t": t.isoformat(), "k": d["k"].replace("\x00", "")[:300], "z": str(d.get("z") or "").replace("\x00", "")[:60] or None,
            "l": str(d.get("l") or "").replace("\x00", "")[:80] or None, "x": num(d.get("x"), 0, 1), "y": num(d.get("y"), 0, 1), "w": int(w) if w is not None else None,
            **{f: base[f] for f in ("vid", "sid", "device", "os", "browser", "city", "country", "is_admin")}}


@app.route("/api/admin/analytics")
def api_admin_analytics():
    days = max(1, min(3650, int(request.args.get("days", 7) or 7)))
    try:
        r = supa_req("POST", "rpc/analytics_summary", data=json.dumps({"p_days": days}).encode()).json()
        return jsonify(r or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


def _rpc(fn, **args):
    return supa_req("POST", "rpc/" + fn, data=json.dumps(args, ensure_ascii=False).encode()).json()


def _an_days(default=7):
    """Період аналітики в днях; 0 — «сьогодні», від 00:00 за Києвом (рахує an_t0 у базі)."""
    d = request.args.get("days", default, type=int)
    return max(0, min(3650, default if d is None else d))


@app.route("/api/admin/an/report")
def api_an_report():
    days = _an_days(7)
    try:
        return jsonify(_rpc("an_report", p_days=days, p_excl=request.args.get("excl", "1") != "0") or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/more")
def api_an_more():
    """Товари, рекомендації (за кількістю людей), магазини й радар."""
    days = _an_days(7)
    try:
        return jsonify(_rpc("an_more", p_days=days, p_excl=request.args.get("excl", "1") != "0") or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/screens")
def api_an_screens():
    """Розміри екранів і видима частина сторінки на кожному."""
    days = _an_days(7)
    try:
        return jsonify({"items": _rpc("an_screens", p_days=days, p_excl=request.args.get("excl", "1") != "0") or []})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/devices")
def api_an_devices():
    """Моделі, версії систем, заряд, мови й теми: один рядок на гостя за період."""
    days = _an_days(7)
    try:
        rows = _rpc("an_devices", p_days=days, p_excl=request.args.get("excl", "1") != "0") or []
        try:        # без мереж сторінка має працювати далі
            net = {r["vid"]: {**nets.describe(r), "nets": r.get("nets")} for r in _rpc("guest_nets") or []}
        except Exception:
            log_exc("Мережі гостей")
            net = {}
        for r in rows:
            said = (r.get("env") or {}).get("net")
            if r["vid"] not in net and said in ("wifi", "cellular", "ethernet"):
                net[r["vid"]] = {"kind": said, "how": "exact"}
        return jsonify({"items": [{**{k: r.get(k) for k in ("vid", "name", "city", "country", "device", "browser", "lang", "first", "last", "visits", "pwa", "src", "admin", "batt", "chg", "cart", "qs", "shops")},
                                   "theme": (r.get("env") or {}).get("theme"), "net": net.get(r["vid"]), **devices.describe(r)} for r in rows]})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


_WHO_INT = {"mins": (1, 1440), "dow": (1, 7), "h": (0, 23), "vmin": (0, 10 ** 6), "vmax": (0, 10 ** 6)}
_WHO_FLAG = {"radar", "exact", "zero", "clicked", "first", "new", "bounce"}
_WHO_TEXT = {"key", "store", "v", "q", "w", "src", "utm", "camp", "device", "os", "browser", "screen", "lang", "city", "country"}


def _who_filter(raw):
    """Фільтр «хто за цією цифрою» з браузера: пропускаємо лише відомі поля правильного типу."""
    try:
        d = json.loads(raw or "{}")
    except ValueError:
        d = {}
    out = {}
    for k, v in (d.items() if isinstance(d, dict) else ()):
        if k == "types" and isinstance(v, list):
            out[k] = [t for t in v if t in TRK_TYPES]
        elif k == "cities" and isinstance(v, list):      # «місто|країна», кілька міст одразу з карти
            out[k] = [str(c)[:120] for c in v[:300]]
        elif k in _WHO_INT:
            try:
                out[k] = max(_WHO_INT[k][0], min(_WHO_INT[k][1], int(v)))
            except (TypeError, ValueError):
                pass
        elif k in _WHO_FLAG and v:
            out[k] = 1
        elif k == "pwa":
            out[k] = bool(v)
        elif k == "day" and re.fullmatch(r"\d{4}-\d\d-\d\d", str(v)):
            out[k] = v
        elif k in _WHO_TEXT:
            out[k] = None if v is None else str(v)[:600]
    if "vmin" in out or "vmax" in out:
        out = {"vmin": 0, "vmax": 10 ** 6, **out}
    return out


@app.route("/api/admin/an/who")
def api_an_who():
    """Хто саме стоїть за цифрою в аналітиці: люди та їхні дії."""
    days = _an_days(7)
    try:
        return jsonify(_rpc("an_who", p_days=days, p_excl=request.args.get("excl", "1") != "0", p_f=_who_filter(request.args.get("f"))) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


def _heat_args():
    a = request.args
    return {"p_days": _an_days(30), "p_excl": a.get("excl", "1") != "0",
            "p_dev": a.get("dev") if a.get("dev") in ("pc", "ph") else ""}


@app.route("/api/admin/an/heat")
def api_an_heat():
    """Теплова карта: скільки разів натиснули кожну кнопку і кожну частину сторінки."""
    try:
        return jsonify(_rpc("heat_sum", **_heat_args()) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/heat/who")
def api_an_heat_who():
    """Хто натискав цю кнопку (k) або цю частину сторінки (z)."""
    try:
        return jsonify(_rpc("heat_who", p_k=(request.args.get("k") or "")[:300], p_z=(request.args.get("z") or "")[:60], **_heat_args()) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/product")
def api_an_product():
    try:
        return jsonify(_rpc("an_product", p_key=(request.args.get("key") or "")[:600]) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/logs")
def api_an_logs():
    """Усі випадки однієї помилки, дня або задачі."""
    a, day = request.args, request.args.get("day") or ""
    try:
        return jsonify({"items": _rpc("an_logs", p_level=a.get("level") if a.get("level") in ("error", "warn") else None, p_msg=(a.get("msg") or "")[:140] or None,
                                      p_day=day if re.fullmatch(r"\d{4}-\d\d-\d\d", day) else None, p_job=(a.get("job") or "")[:60] or None) or []})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


_ITEM_F = {"noimg": "or=(image.is.null,image.eq.)", "noold": "old_price=is.null", "nocat": "or=(category.is.null,category.eq.)", "big": "discount=gte.50"}


@app.route("/api/admin/an/items")
def api_an_items():
    """Товари бази за цифрою на вкладці адмінки «База й сервер» (магазин + без фото, без категорії тощо)."""
    f = ["select=key,name,store,new_price,old_price,discount,image,url,updated_at", "order=discount.desc,key.asc", "limit=300"]
    if request.args.get("store"):
        f.append("store=eq." + requests.utils.quote(request.args["store"][:80], safe=""))
    if request.args.get("f") in _ITEM_F:
        f.append(_ITEM_F[request.args["f"]])
    try:
        return jsonify({"items": supa_req("GET", "products?" + "&".join(f)).json()})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/visitors")
def api_an_visitors():
    days = _an_days(30)
    try:
        return jsonify({"items": _rpc("an_visitors", p_days=days, p_q=(request.args.get("q") or "").strip()[:80], p_lim=500) or []})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/visitor")
def api_an_visitor():
    vid = re.sub(r"[^a-z0-9]", "", request.args.get("vid", ""))[:24]
    try:
        return jsonify(_rpc("an_visitor", p_vid=vid) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/visitor_more")
def api_an_visitor_more():
    """Інфографіка в профілі гостя: міста, пристрої, години, дні, запити, магазини, товари."""
    vid = re.sub(r"[^a-z0-9]", "", request.args.get("vid", ""))[:24]
    try:
        d = _rpc("an_visitor_more", p_vid=vid) or {}
        d["dev"] = next((devices.describe(r) for r in _rpc("an_devices", p_days=0, p_excl=False, p_vid=vid) or []), None)
        try:
            d["nets"] = [nets.describe(r) for r in _rpc("guest_nets", p_vid=vid) or []]
        except Exception:
            log_exc("Мережі гостя")
        return jsonify(d)
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/replay")
def api_an_replay():
    """Усі записані дії гостя по порядку: з них replay.html відтворює візити на справжньому сайті."""
    vid = re.sub(r"[^a-z0-9]", "", request.args.get("vid", ""))[:24]
    try:
        return history.packed(history.replay(vid))
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/pin", methods=["POST"])
def api_an_pin():
    """Закріпити цікавого гостя (решта мітки — ім'я, нотатка — не змінюється)."""
    d = request.get_json(silent=True) or {}
    vid = re.sub(r"[^a-z0-9]", "", str(d.get("vid") or ""))[:24]
    if not vid:
        return jsonify({"error": "Немає відвідувача"}), 400
    try:
        supa_req("POST", "visitor_labels?on_conflict=vid", data=json.dumps([{"vid": vid, "pinned": bool(d.get("on"))}]).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        return jsonify({"ok": True})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/label", methods=["POST"])
def api_an_label():
    """Ім'я / нотатка / мітки для відвідувача, «ігнорувати» (напр. це я або тестер) — не рахується в статистиці."""
    d = request.get_json(silent=True) or {}
    vids = [re.sub(r"[^a-z0-9]", "", str(v))[:24] for v in (d.get("vids") or [d.get("vid")]) if v]
    if not vids:
        return jsonify({"error": "Немає відвідувача"}), 400
    tags = [str(t).strip()[:30] for t in (d.get("tags") or []) if str(t).strip()][:10]
    rows = [{"vid": v, "name": str(d.get("name") or "").strip()[:60] or None, "note": str(d.get("note") or "").strip()[:500] or None,
             "tags": tags or None, "ignore": bool(d.get("ignore")), "updated_at": datetime.now(timezone.utc).isoformat()} for v in vids if v]
    try:
        supa_req("POST", "visitor_labels?on_conflict=vid", data=json.dumps(rows, ensure_ascii=False).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        return jsonify({"ok": True, "n": len(rows)})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/db")
def api_an_db():
    try:
        return jsonify(_rpc("an_db") or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/an/admin")
def api_an_admin():
    days = _an_days(30)
    try:
        return jsonify(_rpc("an_admin", p_days=days) or {})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


# ─────────── журнал дій адміністратора ───────────
_ADMIN_ACTIONS = [("/api/admin/login", "Вхід в адмінку"), ("/admin/logout", "Вихід з адмінки"), ("/api/admin/db/clear", "Очищення бази"),
                  ("/api/admin/shops", "Зміна магазинів і категорій"), ("/api/admin/supabase/push", "Вивантаження бази в Supabase"),
                  ("/api/admin/supabase/test", "Перевірка звʼязку з Supabase"), ("/api/admin/supabase", "Ключі Supabase"),
                  ("/api/admin/intro", "Налаштування заставки"), ("/api/admin/ui", "Звуки й кольори сайту"), ("/api/admin/dock", "Нижній док"), ("/api/admin/head", "Верхня шапка"), ("/api/admin/feedback", "Відгуки гостей"), ("/api/admin/feed", "Стрічка товарів"), ("/api/admin/contacts", "Контакти на сайті"), ("/api/admin/app", "Підказка «На головний екран»"), ("/api/admin/ai_", "Налаштування ШІ"), ("/api/admin/compare", "Вкладка «Порівняння»"), ("/api/admin/an/pin", "Закріплення гостя"), ("/api/admin/an/label", "Мітка відвідувача"), ("/api/admin/guest", "Повідомлення гостю"), ("/api/admin/cast", "Розсилка гостям"), ("/api/admin/logs", "Журнал"),
                  ("/api/admin", "Дія в адмінці"), ("/api/job", "Запуск задачі"), ("/api/update", "Оновлення бази"),
                  ("/api/custom", "Магазин користувача"), ("/api/site", "Налаштування сайту"), ("/api/github", "Публікація на GitHub")]
_SECRET_KEYS = re.compile(r"pass|key|token|secret|pw", re.I)


def _admin_action(path):
    for pre, name in _ADMIN_ACTIONS:
        if path.startswith(pre):
            return name
    return path


@app.after_request
def _log_admin(resp):
    try:
        p, m = request.path, request.method
        if not ((m in ("POST", "PUT", "DELETE", "PATCH") and p.startswith("/api/") and p not in ("/api/track", "/api/suggest", "/api/feedback", "/api/guest", "/api/push"))
                or p == "/admin/logout"):
            return resp
        if p != "/api/admin/login" and not is_admin():
            return resp
        if not supa_on():
            return resp
        body = request.get_json(silent=True) if request.is_json else None
        if p == "/api/admin/cast" and isinstance(body, dict) and body.get("act") in ("who", "push", "read"):   # підрахунок людей і службові кроки — не дії
            return resp
        detail = {}
        if isinstance(body, dict):
            for k, v in list(body.items())[:15]:
                if _SECRET_KEYS.search(str(k)):
                    v = "•••"
                elif isinstance(v, (dict, list)):
                    v = json.dumps(v, ensure_ascii=False)[:200]
                detail[str(k)[:40]] = v if isinstance(v, (int, float, bool)) or v is None else str(v)[:200]
        if p == "/api/job" and resp.is_json:
            j = resp.get_json(silent=True) or {}
            detail["job"] = j.get("id")
        ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
        dev, os_, br = ua_info(request.headers.get("User-Agent", ""))
        from urllib.parse import unquote
        row = {"action": _admin_action(p), "method": m, "path": p[:200], "status": resp.status_code, "ok": resp.status_code < 400,
               "detail": detail or None, "ip_hash": hashlib.sha256((_TRK_SALT + ip).encode()).hexdigest()[:16] if ip else None,
               "device": dev, "os": os_, "browser": br, "city": unquote(request.headers.get("X-Vercel-IP-City", "")) or None}
        supa_req("POST", "admin_log", data=json.dumps([row], ensure_ascii=False, default=str).encode(), headers={"Prefer": "return=minimal"})
        notify.on_admin(row)                  # невірний пароль, новий вхід, небезпечна дія → адміну в Telegram
    except Exception:
        pass
    return resp


@app.route("/api/admin/analytics/visitor")
def api_admin_visitor():
    vid = re.sub(r"[^a-z0-9]", "", request.args.get("vid", ""))[:24]
    try:
        rows = supa_req("GET", f"events?vid=eq.{vid}&select=t,sid,type,data,device,os,browser,city,country,ref_host,path&order=t.desc&limit=500").json()
        return jsonify({"items": rows})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


@app.route("/api/admin/analytics/events")
def api_admin_events():
    """Сирі події (фільтр за типом / текстом), напр. усі пошукові запити."""
    ty = re.sub(r"[^a-z_]", "", request.args.get("type", ""))
    q = (request.args.get("q") or "").strip()
    f = ["select=t,vid,sid,type,data,device,os,city", "order=t.desc", "limit=500"]
    if ty:
        f.append(f"type=eq.{ty}")
    if q:
        f.append("data->>q=ilike." + requests.utils.quote(f"*{q.replace('*', '')}*"))
    try:
        return jsonify({"items": supa_req("GET", "events?" + "&".join(f)).json()})
    except Exception as e:
        return jsonify({"error": str(e)[:300]}), 502


# ─────────── сторінка «Магазини»: категорії й магазини (у т.ч. «скоро»), редагує лише адмін ───────────
SHOPS_FILE = DATA / "shops.json"


def clean_shops(d):
    cats, stores = [], []
    for c in (d.get("cats") or [])[:30]:
        k = re.sub(r"[^a-z0-9_]", "", str(c.get("k") or ""))[:30]
        if k:
            cats.append({"k": k, "n": str(c.get("n") or "")[:40], "e": str(c.get("e") or "")[:8]})
    for x in (d.get("stores") or [])[:120]:
        k = re.sub(r"[^a-z0-9_]", "", str(x.get("k") or ""))[:30]
        if not k:
            continue
        img = str(x.get("img") or "")
        if img and (not img.startswith("data:image/") or len(img) > 200_000):
            img = ""
        col = lambda v, dflt: v if re.fullmatch(r"#[0-9a-fA-F]{3,8}", str(v or "")) else dflt
        stores.append({"k": k, "name": str(x.get("name") or "")[:40], "g": re.sub(r"[^a-z0-9_]", "", str(x.get("g") or ""))[:30],
                       "rc": col(x.get("rc"), "#D9D9DB"), "c": col(x.get("c"), "#EFF1F3"), "bc": col(x.get("bc"), None), "img": img or None,
                       "url": str(x.get("url") or "")[:300], "soon": bool(x.get("soon")), "hidden": bool(x.get("hidden")),
                       "new": bool(x.get("new"))})
    return {"cats": cats, "stores": stores, "updated": datetime.now().isoformat(timespec="seconds")}


@app.route("/api/shops")
def api_shops():
    if supa_read_on():
        try:
            r = supa_req("GET", "meta?k=eq.shops&select=v").json()
            return jsonify((r or [{}])[0].get("v") or {})
        except Exception:
            pass
    try:
        return jsonify(json.loads(SHOPS_FILE.read_text(encoding="utf-8")))
    except Exception:
        return jsonify({})


@app.route("/api/admin/shops", methods=["GET", "POST"])
def api_admin_shops():
    if request.method == "GET":                       # для редактора: якщо база не відповіла — чесна помилка, а не порожньо
        if supa_on():
            try:
                return jsonify({"cfg": (supa_req("GET", "meta?k=eq.shops&select=v").json() or [{}])[0].get("v") or {}})
            except Exception as e:
                return jsonify({"error": "База не відповіла: " + str(e)[:150]}), 502
        try:
            return jsonify({"cfg": json.loads(SHOPS_FILE.read_text(encoding="utf-8")) if SHOPS_FILE.exists() else {}})
        except Exception as e:
            return jsonify({"error": str(e)[:150]}), 500
    cfg = clean_shops(request.get_json(force=True) or {})
    saved = []
    if supa_on():
        try:
            supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "shops", "v": cfg}], ensure_ascii=False).encode(),
                     headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
            saved.append("Supabase")
        except Exception as e:
            log_exc("Збереження сторінки «Магазини»")
            return jsonify({"error": "Supabase: " + str(e)[:200]}), 502
    try:
        SHOPS_FILE.write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
        saved.append("файл")
    except Exception:
        pass
    log_event("info", f"Сторінку «Магазини» змінено: {len(cfg['cats'])} категорій, {len(cfg['stores'])} магазинів")
    return jsonify({"ok": True, "saved": saved, "cfg": cfg})


_probe_t = deque(maxlen=30)


@app.route("/api/probe")
def api_probe():
    """Діагностика: як сайт магазину відповідає ЦЬОМУ серверу (кожним способом завантаження окремо)."""
    now = time.time()
    if len([t for t in _probe_t if now - t < 60]) >= 20:
        return jsonify({"error": "забагато перевірок, зачекай хвилину"}), 429
    _probe_t.append(now)
    key = request.args.get("store", "")
    ad = ADAPTERS.get(key)
    if not ad:
        return jsonify({"error": "невідомий магазин"}), 400
    q = (request.args.get("q") or "").strip()[:80]
    if q and ad.get("search"):
        url = ad["search"](q)
    else:
        url = ad.get("promos_url") or ((ad.get("promos_static") or [{}])[0].get("url")) or ad["base"]
    u = urlparse(url)
    out = []
    for bi, (name, make) in enumerate(BACKENDS):
        t = time.time()
        try:
            sess = make()
            if name.startswith("curl_cffi"):
                sess.headers.update({"Accept-Language": HEADERS["Accept-Language"]})
            else:
                sess.headers.update(HEADERS)
            r = sess.get(url, timeout=20, headers={"Referer": f"{u.scheme}://{u.netloc}/"}, allow_redirects=True)
            html = r.text or ""
            n = None
            if r.status_code == 200 and ad.get("parser"):
                try:
                    n = len(ad["parser"](mksoup(html)) or [])
                except Exception as e:
                    n = f"parser: {type(e).__name__}"
            title = re.search(r"<title[^>]*>(.*?)</title>", html, re.S | re.I)
            out.append({"backend": name, "status": r.status_code, "len": len(html), "products": n,
                        "title": (title.group(1).strip()[:80] if title else ""), "ms": int((time.time() - t) * 1000),
                        "cf": "cf-mitigated" in r.headers or "Just a moment" in html[:3000],
                        "hints": {"catalog_item": html.count("catalog-item"), "price": html.count("product-price"),
                                  "empty": bool(re.search(r"нічого не знайдено|не знайдено|no results", html, re.I)),
                                  "h": re.sub(r"<[^>]+>|\s+", " ", (re.search(r"<h1[^>]*>.*?</h1>", html, re.S) or re.search(r"$^", "")).group(0) if re.search(r"<h1[^>]*>.*?</h1>", html, re.S) else "")[:120],
                                  "loc": (re.search(r"(?:Ваш магазин|location|city)[^<]{0,80}", html, re.I) or re.search(r"$^", "x") or [None])[0] if re.search(r"(?:Ваш магазин|location|city)[^<]{0,80}", html, re.I) else None}})
        except Exception as e:
            out.append({"backend": name, "error": str(e)[:160], "ms": int((time.time() - t) * 1000)})
    ms = None
    if key in MS_SHOPS and q:
        try:
            c = MS_SHOPS[key]
            r = requests.get("https://api.multisearch.io/", timeout=15, params={"id": c["id"], "query": q, "uid": c.get("uid", "guest"), "lang": "uk",
                             "limit": 3, "offset": 0, "categories": 0, "fields": "name,price", **({"key": c["key"]} if c.get("key") else {}),
                             **({"location": c["location"]} if c.get("location") else {})},
                             headers={**HEADERS, "Accept": "application/json", "Referer": c["ref"], "Origin": c["ref"].rstrip("/")})
            ms = {"status": r.status_code, "body": r.text[:300]}
        except Exception as e:
            ms = {"error": str(e)[:200]}
    return jsonify({"url": url, "src": SRC, "region": os.environ.get("VERCEL_REGION"), "results": out, "multisearch": ms})


def search_worker():
    """На Mac: кожну ~секунду бере з черги пошукові запити з сайту і виконує їх (до 4 паралельно)."""
    pool = ThreadPoolExecutor(4)

    def run(q):
        pr = q.get("params") or {}
        try:
            out = search_one(pr.get("store"), pr.get("q") or "")
            st = "done"
        except Exception as e:
            out, st = {"store": pr.get("store"), "rows": [], "error": str(e)[:200]}, "error"
        out["mac_s"] = out.get("s")
        try:
            supa_req("PATCH", f"queue?id=eq.{q['id']}", data=json.dumps({"status": st, "result": out, "finished_at":
                     datetime.now().astimezone().isoformat()}, ensure_ascii=False, default=str).encode(), headers={"Prefer": "return=minimal"})
        except Exception:
            log_exc("Відповідь на пошук із сайту")
    while True:
        try:
            if supa_on():
                old = (datetime.now().astimezone() - timedelta(seconds=30)).isoformat()
                rows = supa_req("GET", "queue?kind=eq.search&status=eq.queued&created_at=gt." + requests.utils.quote(old)
                                + "&order=created_at.asc&limit=8&select=id,params").json()
                for q in rows:
                    got = supa_req("PATCH", f"queue?id=eq.{q['id']}&status=eq.queued", data=json.dumps({
                        "status": "taken", "worker": INSTANCE, "taken_at": datetime.now().astimezone().isoformat()}).encode(),
                        headers={"Prefer": "return=representation"}).json()
                    if got:
                        pool.submit(run, q)
        except Exception:
            log_exc("Черга пошуку (Mac)")
            time.sleep(10)
        time.sleep(1.2)


@app.route("/api/worker")
def api_worker():
    return jsonify(worker_status() if supa_on() else {"online": False, "age": None, "nokey": True})


@app.route("/api/job/<jid>")
def api_job_status(jid):
    job = _jobs.get(jid)
    if not job and supa_on():
        r = remote_job(jid)                     # задача працює на іншому екземплярі — беремо її стан із Supabase
        if r:
            l = int(request.args.get("l", 0))
            lf = r.get("log_from") or 0
            log = (r.get("log") or [])[max(0, l - lf):] if l >= lf else (r.get("log") or [])
            snap = dict(r.get("snap") or {})
            age = (datetime.now().astimezone() - datetime.fromisoformat(r["updated_at"])).total_seconds()
            status, err = r.get("status") or "running", r.get("error")
            if status == "queued":
                status = "running"
                if age > 60:
                    status, err = "error", ("Mac не взяв задачу за хвилину — схоже, програма на Mac не запущена "
                                            "або в ній немає ключа Supabase. Запусти naradari.command і спробуй ще раз.")
                    try:
                        supa_req("PATCH", f"queue?id=eq.{jid}&status=eq.queued", data=json.dumps({"status": "expired"}).encode(),
                                 headers={"Prefer": "return=minimal"})
                    except Exception:
                        pass
            elif status == "running" and age > 40:
                status, err = "error", (f"Екземпляр сервера, де йшла задача ({r.get('inst')}), мовчить уже {int(age)} с — "
                                        "Vercel його приспав. Те, що встигли зібрати, вже в Supabase.")
            snap.update(status=status, error=err, title=r.get("title"), events=[], log=log, remote=True,
                        result=None, next_l=lf + len(r.get("log") or []))
            return jsonify(snap)
    if not job:
        return jsonify({"error": job_lost_msg(jid), "lost": True}), 404
    e = int(request.args.get("e", 0))
    l = int(request.args.get("l", 0))
    with job.lock:
        return jsonify(dict(job.snapshot(), status=job.status, error=job.error, title=job.title,
                            events=job.events[e:], log=job.log[l:], result=getattr(job, "result", None)))


def job_lost_msg(jid):
    """Чому задачі нема: на Vercel кожен запит може потрапити на інший екземпляр сервера, а заморожений
    екземпляр фонову задачу не продовжує. Підказку беремо з журналу в Supabase."""
    base = f"Задачу {jid} не знайдено на цьому екземплярі сервера ({SRC}, {INSTANCE})."
    last = None
    try:
        if supa_on():
            rows = supa_req("GET", f"logs?job=eq.{re.sub(r'[^a-f0-9]', '', jid)}&select=t,msg,inst,level&order=t.desc&limit=1").json()
            last = rows[0] if rows else None
    except Exception:
        pass
    if last:
        base += f" Вона працювала на екземплярі {last['inst']}; останній запис о {last['t'][11:19]}: «{last['msg'][:120]}»."
    if PUBLIC:
        base += (" Vercel не тримає довгі фонові задачі: коли сторінка перестає опитувати сервер, екземпляр засинає"
                 " або перезапускається, і задача зникає. Довгі оновлення запускай на Mac — база звідти сама піде в Supabase.")
    else:
        base += " Схоже, сервер перезапускали — задача була в пам'яті і зникла."
    log_event("warn", "Задачу не знайдено", job=jid)
    return base


@app.route("/api/job/<jid>/cancel", methods=["POST"])
def api_job_cancel(jid):
    job = _jobs.get(jid)
    if job and not getattr(job, "keep", False):      # оновлення бази не зупиняється, коли йдеш з таблиці
        job.cancel = True
    return jsonify({"ok": True})


@app.route("/api/job/<jid>/stop", methods=["POST"])
def api_job_stop(jid):
    """Кнопка «Зупинити»: зупиняє будь-яку задачу, включно з оновленням бази."""
    job = _jobs.get(jid)
    if not job and supa_on() and remote_job(jid):
        save = bool((request.get_json(silent=True) or {}).get("save"))
        supa_req("PATCH", f"jobs?id=eq.{jid}", data=json.dumps({"cancel": True, "save": save}).encode(),
                 headers={"Prefer": "return=minimal"})
        return jsonify({"ok": True, "remote": True})
    if not job:
        return jsonify({"error": job_lost_msg(jid)}), 404
    if job.status == "running" and not job.cancel:
        job.save_partial = bool((request.get_json(silent=True) or {}).get("save"))
        job.cancel = True
        job.logm("⏹ Зупиняю… (дочекаюсь сторінок, які вже вантажаться)"
                 + (" — зібране буде збережено" if job.save_partial else ""))
    return jsonify({"ok": True})


@app.route("/api/refresh", methods=["POST"])
def api_refresh():
    _cache.clear()
    _pstats.clear()
    _stats_started.clear()
    _stats_err.clear()
    return jsonify({"ok": True})


WEB = {p.name: p for p in (_ROOT / "frontend").rglob("*") if p.is_file()}     # ім'я файлу → шлях у frontend/site, admin чи studio
STATIC = {"admin.js": "application/javascript; charset=utf-8", "admin-db.js": "application/javascript; charset=utf-8", "index.html": "text/html", "style.css": "text/css", "app.js": "application/javascript", "mobile.html": "text/html",
          "analytics.html": "text/html", "replay.html": "text/html", "studio.html": "text/html", "studio.js": "application/javascript; charset=utf-8", "studio-draw.js": "application/javascript; charset=utf-8", "studio-ai.js": "application/javascript; charset=utf-8", "mp4-muxer.js": "application/javascript; charset=utf-8", "replay-in.js": "application/javascript; charset=utf-8", "heat.js": "application/javascript", "shopedit.js": "application/javascript; charset=utf-8",
          "cast.js": "application/javascript; charset=utf-8", "shopstats.js": "application/javascript; charset=utf-8", "receipt.js": "application/javascript; charset=utf-8", "sw.js": "application/javascript; charset=utf-8",
          "guest.js": "application/javascript; charset=utf-8", "ios.js": "application/javascript; charset=utf-8", "glass.js": "application/javascript; charset=utf-8", "guest-admin.js": "application/javascript; charset=utf-8"}


# Адмінка на комп'ютері на 15% більша без зміни масштабу браузера. У style.css пишемо звичайні px:
# тут вони стають rem, а правило html{font-size} у style.css задає збільшення.
# Не чіпаємо лінії тонші за 3px і справжній телефон (.phone, .dk), у нього свій масштаб --k.
UI_SCALE = 1.15


def _ui_rem(css):
    def rule(m):
        sel, body = m.groups()
        if re.search(r"\.(phone|dk|mb)\b", sel):      # у .mb (підписи на карті аналітики) ширину рахує JS у px
            return m.group(0)
        return sel + "{" + re.sub(r"(?<![\w.#-])(-?\d*\.?\d+)px\b", lambda n: n.group(0) if abs(float(n[1])) < 3 else f"{float(n[1]) / 16:.5g}rem", body) + "}"
    css = re.sub(r"([^{}]*)\{([^{}]*)\}", rule, css)
    # пороги широких екранів зсуваємо разом із розміром, як це робить масштаб браузера
    return re.sub(r"max-width:(1\d{3})px\)", lambda m: f"max-width:{round(int(m[1]) * UI_SCALE)}px)", css)


def _light_on():
    """Чи ввімкнено «Світлу тему в усіх». Сторінка не чекає на базу довше 0,7 с: якщо не встигли, її ввімкне /api/site."""
    if _ui_c["v"] is None or time.time() - _ui_c["t"] > 60:
        t = threading.Thread(target=ui_cfg, daemon=True)
        t.start()
        t.join(.7)
    return bool((_ui_c["v"] or {}).get("light"))


def _static(name):
    # файли читаються щоразу — можна правити html/css/js і просто оновити сторінку (F5)
    try:
        text = WEB[name].read_text(encoding="utf-8")
        if name == "style.css":
            text = _ui_rem(text)
        elif name == "mobile.html" and _light_on():
            text = text.replace("/*LIGHT*/", "lightSet(true)", 1)
        elif name == "analytics.html":                   # той самий розмір, що й у решти адмінки
            a, b = text.index("<style>") + 7, text.index("</style>")
            text = text[:a] + "@media(min-width:1200px){html{font-size:115%}}" + _ui_rem(text[a:b]) + text[b:]
        r = Response(text, mimetype=STATIC[name])
        r.headers["Cache-Control"] = "no-cache"
        return r
    except (OSError, KeyError):
        return Response(f"<h2>Не знайдено файл {name}</h2><p>Він має лежати в папці frontend</p>",
                        status=500, mimetype="text/html; charset=utf-8")


@app.route("/")
def index():
    """Сайт для покупців (мобільна + десктопна версія): mobile.html з товарами з tovars.json."""
    return _static("mobile.html")


@app.route("/parser")
@app.route("/admin")
def parser_page():
    """Парсер: пошуки, оновлення бази, адмін-панель."""
    return _static("index.html")


@app.route("/admin/analytics")
def analytics_page():
    """Велика сторінка аналітики (відвідувачі, пошук, магазини, база, дії адміна) — лише для адміна."""
    return _static("analytics.html")


@app.route("/admin/heatmap")
def heatmap_page():
    """Теплова карта натискань: справжня головна сторінка, поверх якої heat.js малює цифри й зони."""
    return redirect("/?heat=1&notrack=1")


@app.route("/admin/replay")
def replay_page():
    """Відтворення візитів гостя як відео: справжній сайт у рамці його пристрою."""
    return _static("replay.html")


@app.route("/admin/studio")
def studio_page():
    """Редактор реклами: банери й відео з товарами з бази (studio.js, малювання в studio-draw.js)."""
    return _static("studio.html")


@app.route("/admin/<any('studio.js', 'studio-draw.js', 'studio-ai.js', 'mp4-muxer.js'):fn>")
def studio_js(fn):
    return _static(fn)


@app.route("/admin/replay-in.js")
def replay_in_js():
    """Частина відтворення всередині сайту: глушить записи й запити, виконує дії гостя."""
    return _static("replay-in.js")


@app.route("/admin/shopedit.js")
def shopedit_js():
    """Редактор магазинів і категорій (розділ «Магазини» в адмінці)."""
    return _static("shopedit.js")


@app.route("/admin/heat.js")
def heat_js():
    return _static("heat.js")


@app.route("/guest.js")
def guest_js():
    """Сайт: повідомлення від адміна, блокування, спільний кошик (guest.py)."""
    return _static("guest.js")


@app.route("/ios.js")
def ios_js():
    """Перемикачі й повзунок цін як на айфоні, для сайту й адмінки."""
    return _static("ios.js")


@app.route("/glass.js")
def glass_js():
    """Скло нижнього дока. Файл великий, тому лежить у кеші браузера: після змін підняти ?v= у mobile.html."""
    r = _static("glass.js")
    if r.status_code == 200:
        r.headers["Cache-Control"] = "public, max-age=2592000"
    return r


@app.route("/shopstats.js")
def shopstats_js():
    """Сайт: сторінка «Статистика» (порівняння магазинів)."""
    return _static("shopstats.js")


@app.route("/receipt.js")
def receipt_js():
    """Сайт: сторінка «Чек» (аналіз чека)."""
    return _static("receipt.js")


@app.route("/admin/guest.js")
def guest_admin_js():
    """Картка гостя в аналітиці: написати, заблокувати, запитати про другий акаунт."""
    return _static("guest-admin.js")


@app.route("/admin/db.js")
def admin_db_js():
    """Статистика бази на вкладці «База й сервер»."""
    return _static("admin-db.js")


@app.route("/admin/cast.js")
def cast_js():
    """Вкладка «Розсилка» в адмінці (cast.py)."""
    return _static("cast.js")


@app.route("/sw.js")
def sw_js():
    """Сповіщення застосунку: приймає їх, коли сайт закритий."""
    return _static("sw.js")


@app.route("/style.css")
def style_css():
    return _static("style.css")


@app.route("/app.js")
def app_js():
    return _static("app.js")


@app.route("/admin.js")
def admin_js():
    return _static("admin.js")


@app.route("/m")
def mobile_page():
    """Мобільна версія (тестова): mobile.html — сторіс магазинів, картки, кошик."""
    return _static("mobile.html")


# ═════════════════════════ БАЗА ТОВАРІВ tovars.json ═════════════════════════
DB_FILE = DATA / "tovars.json"
_PUBLIC_OK = ("/", "/m", "/api/stores", "/api/db", "/api/db/info", "/api/db/showcase", "/api/db/parts", "/api/db/page", "/api/recs", "/api/shopstats", "/api/shopstats/goods", "/api/shopstats/types", "/shopstats.js", "/receipt.js", "/api/compare", "/api/site", "/favicon.ico", "/api/search1", "/api/promos", "/api/suggest", "/api/probe", "/api/shops", "/guest.js", "/ios.js", "/glass.js", "/sw.js", "/api/push", "/api/ai/history", "/manifest.webmanifest")

# ─────────── пароль адміністратора ───────────
# У коді пароля немає (навіть хеша: репозиторій відкритий). Він береться лише зі змінної середовища ADMIN_PASSWORD:
#   Vercel — Settings → Environment Variables; Mac — файл .env у корені проєкту, поруч із naradari.command (naradari.command сам спитає його один раз).
# Поки змінної немає, вхід в адмінку закритий.
_COOKIE = "akcii_admin"
_login_tries = {}                        # ip -> [час спроб] (захист від перебору)


def admin_pw():
    """Пароль адмінки: змінна середовища ADMIN_PASSWORD, на комп'ютері — ще й рядок ADMIN_PASSWORD=… у файлі .env."""
    v = (os.environ.get("ADMIN_PASSWORD") or "").strip()
    if v or PUBLIC:
        return v
    try:
        for ln in (_ROOT / ".env").read_text(encoding="utf-8").splitlines():
            k, _, x = ln.partition("=")
            if k.strip() == "ADMIN_PASSWORD":
                return x.strip()
    except OSError:
        pass
    return ""


_SESS_DAYS = 30
_OLD_SESS_END = datetime(2027, 1, 28, tzinfo=timezone.utc).timestamp()     # до 25.46 вхід був один на всіх; такі cookie до цієї дати вже закінчаться
_sess_cache = {}


def _sign(text):
    return hmac.new(admin_pw().encode(), text.encode(), "sha256").hexdigest()


def _new_session(kind="s"):
    """Вхід для одного браузера: «вид + час + випадкове . підпис». Зміна пароля скасовує всі."""
    sid = f"{kind}{int(time.time())}x{uuid.uuid4().hex[:16]}"
    return sid + "." + _sign("akcii-session-v2:" + sid)


def _session_token():
    """Для запитів сервера до самого себе (бот, radar.py): діє дві хвилини."""
    return _new_session("i")


def _old_sid(vid):
    return "l" + _sign("old:" + vid)[:24]


def _req_vid():
    return re.sub(r"[^a-z0-9]", "", request.cookies.get("akv") or "")[:24]


def _check_session(tok, vid):
    """(чи діє вхід, sid старого входу, який треба замінити на окремий)"""
    old, now = None, time.time()
    if hmac.compare_digest(tok.encode(), _sign("akcii-session-v1").encode()):
        if now > _OLD_SESS_END:
            return False, None
        sid = old = _old_sid(vid) if vid else ""
    else:
        sid, _, sig = tok.partition(".")
        if not hmac.compare_digest(sig.encode(), _sign("akcii-session-v2:" + sid).encode()):
            return False, None
        if sid[0] == "l":
            if now > _OLD_SESS_END:
                return False, None
        else:
            m = re.fullmatch(r"([si])(\d+)x\w+", sid)
            if not m or now - int(m[2]) > (120 if m[1] == "i" else _SESS_DAYS * 86400):
                return False, None
            if m[1] == "i":
                return True, None
    if not supa_on():
        return True, None
    k = (sid, vid)
    c = _sess_cache.get(k)
    if not c or now - c[0] > 10:
        try:
            c = (now, supa_req("POST", "rpc/admin_check", data=json.dumps({"p_sid": sid, "p_vid": vid}).encode()).json() is True)
        except Exception:
            c = (now, c[1] if c else True)            # база не відповідає: підпис правильний, а без адмінки базу не полагодити
        if len(_sess_cache) > 500:
            _sess_cache.clear()
        _sess_cache[k] = c
    return c[1], old


def _pw_ok(pw):
    env = admin_pw()
    return bool(env) and hmac.compare_digest(pw.strip().encode(), env.encode())


def is_admin():
    if "is_admin" not in g:
        t = request.cookies.get(_COOKIE) or ""
        g.is_admin, g.old_sess = _check_session(t, _req_vid()) if t and admin_pw() else (False, None)
    return g.is_admin


def _set_session(resp, tok, age=_SESS_DAYS * 86400):
    resp.set_cookie(_COOKIE, tok, max_age=age, httponly=True, samesite="Lax", secure=request.is_secure or request.headers.get("X-Forwarded-Proto") == "https")
    return resp


@app.after_request
def _split_old_session(resp):
    """Старий спільний вхід тихо міняємо на окремий для цього браузера, без повторного пароля."""
    old = g.get("old_sess")
    if old and g.is_admin and request.path.startswith(("/admin", "/api/admin", "/api/track", "/api/site")) and "public" not in (resp.headers.get("Cache-Control") or "") \
            and request.path != "/admin/logout" and not resp.headers.getlist("Set-Cookie"):
        _set_session(resp, old + "." + _sign("akcii-session-v2:" + old), max(60, int(_OLD_SESS_END - time.time())))
    return resp


def revoke_admin(vid):
    supa_req("POST", "rpc/admin_revoke", data=json.dumps({"p_vid": vid, "p_old": _old_sid(vid)}).encode())
    _sess_cache.clear()


_LOGIN_HTML = """<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Адмін-панель</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#EFF1F3;font-family:Inter,-apple-system,system-ui,sans-serif}
form{background:#fff;border-radius:24px;padding:28px 24px;width:min(320px,86vw);box-shadow:0 10px 40px rgba(0,0,0,.08);text-align:center}
h1{font-size:20px;margin:6px 0 4px}p{color:#8a8d93;font-size:13px;margin:0 0 18px}
input{width:100%;box-sizing:border-box;font-size:26px;letter-spacing:10px;text-align:center;padding:12px;border:2px solid #e3e5e8;border-radius:14px;outline:none}
input:focus{border-color:#111}button{margin-top:14px;width:100%;padding:14px;border:0;border-radius:14px;background:#111;color:#fff;font-size:16px;font-weight:700;cursor:pointer}
.e{color:#d62828;font-size:13px;min-height:18px;margin-top:10px}a{display:block;margin-top:14px;color:#8a8d93;font-size:13px}
</style></head><body><form id="f"><div style="font-size:34px">🔒</div><h1>Адмін-панель</h1><p>Введи пароль</p>
<input id="pw" type="password" autocomplete="current-password" autofocus>
<button>Увійти</button><div class="e" id="e"></div><a href="/">← на сайт</a></form>
<script>f.onsubmit=async ev=>{ev.preventDefault();e.textContent="";
const r=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:pw.value})});
const d=await r.json().catch(()=>({}));if(r.ok)location.reload();else{e.textContent=d.error||"Невірний пароль";pw.value="";pw.focus()}}</script></body></html>"""


@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    ip = (request.headers.get("X-Forwarded-For") or request.remote_addr or "").split(",")[0].strip()
    now = time.time()
    tries = [t for t in _login_tries.get(ip, []) if now - t < 600]
    if len(tries) >= 8:
        return jsonify({"error": "Забагато спроб — зачекай 10 хвилин"}), 429
    if not admin_pw():
        return jsonify({"error": "Пароль ще не заданий. Vercel: Settings → Environment Variables → ADMIN_PASSWORD, потім Redeploy. Mac: перезапусти naradari.command."}), 503
    pw = str((request.get_json(silent=True) or {}).get("password") or "")[:100]
    if not _pw_ok(pw):
        tries.append(now)
        _login_tries[ip] = tries
        time.sleep(0.5)
        return jsonify({"error": "Невірний пароль"}), 401
    _login_tries.pop(ip, None)
    r = jsonify({"ok": True})
    return _set_session(r, _new_session())


@app.route("/admin/logout")
def admin_logout():
    r = redirect("/")
    r.delete_cookie(_COOKIE)
    return r


@app.before_request
def _guard():
    p = request.path
    if p.startswith("/api/ai/") and p != "/api/ai/history" and not ai_enabled():
        return jsonify({"error": "ШІ-помічник вимкнено"}), 403
    if p in ("/api/admin/login", "/admin/logout") or is_admin():
        return None
    if p in ("/parser", "/admin", "/admin/analytics", "/admin/heatmap", "/admin/replay", "/admin/studio"):  # парсер, адмінка й аналітика — лише після пароля
        return Response(_LOGIN_HTML, mimetype="text/html; charset=utf-8")
    if p.startswith("/api/admin"):
        return jsonify({"error": "Потрібен пароль адміністратора"}), 401
    if not PUBLIC or p in ("/api/tg", "/api/watch", "/api/widget", "/api/cron/alerts", "/api/cron/admin", "/api/cron/compare", "/api/cron/update", "/api/cron/history"):   # бот, сповіщення відвідувачів і перевірка за розкладом
        return None
    if request.method in ("GET", "HEAD") and (p in _PUBLIC_OK or p.startswith(("/logos/", "/static/", "/icons/", "/sounds/"))):
        return None
    if request.method == "POST" and p in ("/api/suggest", "/api/feedback", "/api/track", "/api/guest", "/api/push", "/api/ai/chat", "/api/ai/plan", "/api/ai/pick", "/api/ai/ask", "/api/ai/check", "/api/ai/log", "/api/receipt/read", "/api/receipt/find"):   # пропозиція магазину і статистика — від будь-кого
        return None
    return jsonify({"error": "Це дія для адміністратора — увійди на /admin"}), 403
AUTO_UPDATE_AT = (0, 5)                 # щодня о 00:05
_db_lock = threading.Lock()
_db_gz = {}                             # стиснута копія файлу для швидкої віддачі: (mtime, bytes)
_update = {"job": None, "next": None, "last_file": None}


def db_info(path=DB_FILE):
    if path == DB_FILE and supa_read_on():
        try:
            return dict(supa_info(), file="Supabase", exists=True, supabase=True)
        except Exception:
            pass
    if not path.exists():
        return {"file": path.name, "exists": False, "count": 0, "updated": None}
    try:
        with open(path, encoding="utf-8") as f:
            head = f.read(3000)              # мета-дані записані на початку файлу — не читаємо всі мегабайти
        m = {k: re.search(r'"%s":\s*("[^"]*"|\d+|null)' % k, head) for k in ("updated", "count", "duration_s")}
        meta = {k: json.loads(v.group(1)) if v else None for k, v in m.items()}
        st = re.search(r'"settings":(\{[^{}]*\})', head)
        meta["settings"] = json.loads(st.group(1)) if st else {}
    except Exception:
        meta = {"updated": None, "count": None}
    st_ = path.stat()
    return dict(meta, file=path.name, exists=True, size=st_.st_size, mtime=st_.st_mtime)


def collect_products(job):
    """Усі товари задачі (з урахуванням того, що один товар буває в кількох акціях)."""
    prods = {}
    with job.lock:
        for ev in job.events:
            if "add_promo" in ev:
                p = prods.get(ev["url"])
                if p and f", {ev['add_promo']}, " not in f", {p['promo']}, ":      # у назві акції теж бувають коми
                    p["promo"] = (p["promo"] + ", " if p["promo"] else "") + ev["add_promo"]
            else:
                prods[ev["key"]] = dict(ev)
    return list(prods.values())


def pkey(p):
    return p.get("key") or p.get("url") or (p.get("store", "") + p.get("name", ""))


def read_db(path=DB_FILE):
    if path == DB_FILE:
        supa_ensure()
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def write_db(path, meta, products, sync=True):
    per_store = {}
    for p in products:
        per_store[p["store"]] = per_store.get(p["store"], 0) + 1
    data = {"updated": meta.get("updated"), "count": len(products), "duration_s": meta.get("duration_s"),
            "settings": meta.get("settings") or {}, "stores": per_store,
            "merged": meta.get("merged"), "products": products}      # мета-дані на початку, товари — в кінці
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)                    # файл замінюється цілим — сайт ніколи не побачить «половину»
    if path == DB_FILE:
        _supa_state["pulled_t"] = time.time()   # локальна копія щойно стала найсвіжішою
    if sync and path == DB_FILE and not _supa_state.get("in_job"):
        supa_push_bg()                       # і одразу в Supabase (у фоні)


def save_db(path, products, started, settings=None, stores=None):
    """Повне оновлення. Товари, які ти знаходив пошуком (поле q) і яких нема в новому списку, лишаються в базі."""
    now = datetime.now().isoformat(timespec="seconds")
    for p in products:
        p.setdefault("seen", now)
    with _db_lock:
        old = read_db(path) if path.exists() else {}
        keys = {pkey(p) for p in products}
        oldq = {pkey(p): p["q"] for p in old.get("products") or [] if p.get("q")}
        for p in products:                   # позначки «знайдено пошуком» не губимо
            if pkey(p) in oldq:
                p["q"] = oldq[pkey(p)]
        kept = [p for p in old.get("products") or [] if p.get("q") and pkey(p) not in keys]
        if stores is not None:                # оновлювали не всі магазини — товари інших не чіпаємо
            st = set(stores)
            kk = keys | {pkey(p) for p in kept}
            kept += [p for p in old.get("products") or [] if p.get("store") not in st and pkey(p) not in kk]
        write_db(path, {"updated": now, "duration_s": int(time.time() - started), "settings": settings,
                        "merged": old.get("merged")}, products + kept)
    return len(kept)


def merge_db(products, tag=None):
    """Товари з пошуку / перегляду акцій → у tovars.json: нові додаються, наявні оновлюються (ціни, акції)."""
    now = datetime.now().isoformat(timespec="seconds")
    added = updated = 0
    with _db_lock:
        data = read_db()
        items = data.get("products") or []
        idx = {pkey(p): i for i, p in enumerate(items)}
        for p in products:
            p = {k: v for k, v in p.items() if v != ""}     # порожній текст не затирає старі дані
            p["seen"] = now
            k = pkey(p)
            if k in idx:
                old = items[idx[k]]
                promos = [x for x in (old.get("promo") or "").split(", ") if x]
                for x in (p.get("promo") or "").split(", "):
                    if x and x not in promos:
                        promos.append(x)
                q = list(old.get("q") or [])
                new = dict(old, **p)
                new["promo"] = ", ".join(promos)
                if tag and tag not in q:
                    q = (q + [tag])[-20:]
                if q:
                    new["q"] = q
                items[idx[k]] = new
                updated += 1
            else:
                for f in ("promo", "category", "subcategory", "volume", "image", "url"):
                    p.setdefault(f, "")
                if tag:
                    p["q"] = [tag]
                idx[k] = len(items)
                items.append(p)
                added += 1
        data["merged"] = now
        write_db(DB_FILE, data, items)
    return added, updated



# ─────────── Supabase: постійна база в хмарі (замість файлу tovars.json) ───────────
# SUPABASE_URL і SUPABASE_SERVICE_KEY (секретний, лише на сервері) — у Vercel → Environment Variables
# або в адмінці на Mac. Браузер до Supabase не звертається й не знає ні адреси, ні ключа: товари він бере
# з /api/db/showcase і /api/db/page, а публічному ключу в самій базі заборонено все (supabase.sql, кінець файлу).
SUPA_COLS = ("key", "store", "name", "new_price", "old_price", "discount", "image", "url", "volume", "unit_price",
             "unit_label", "promo", "category", "subcategory", "category_url", "subcategory_url", "q", "until", "seen")
_supa_state = {"pulled": False, "info": None, "info_t": 0, "last": None}
_supa_lock = threading.RLock()
_tl = threading.local()


def supa_cfg():
    site = (load_admin().get("site") or {}) if ADMIN_FILE.exists() else {}
    try:
        sj = json.loads((CONF / "site.json").read_text(encoding="utf-8"))
    except Exception:
        sj = {}
    url = (os.environ.get("SUPABASE_URL") or site.get("supabase_url") or sj.get("supabase_url") or "").strip().rstrip("/")
    key = (os.environ.get("SUPABASE_SERVICE_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or site.get("supabase_key") or "").strip()
    return {"url": url, "key": key}


def supa_on():
    c = supa_cfg()
    return bool(c["url"] and c["key"])


supa_read_on = supa_on           # читати теж можна лише секретним ключем


def supa_req(method, path, headers=None, **kw):
    c = supa_cfg()
    k = c["key"]
    h = {"apikey": k, "Content-Type": "application/json"}
    if not k.startswith("sb_"):
        h["Authorization"] = f"Bearer {k}"
    h.update(headers or {})
    r = requests.request(method, c["url"] + "/rest/v1/" + path, headers=h, timeout=60, **kw)
    if r.status_code >= 300:
        raise RuntimeError(f"Supabase {r.status_code}: {r.text[:200]}")
    return r


def _num(v, cast=float):
    try:
        return None if v in (None, "") else cast(v)
    except (TypeError, ValueError):
        return None


def supa_row(p, i, run):
    r = {c: p.get(c) for c in SUPA_COLS}
    r["key"] = pkey(p)
    for c in ("new_price", "old_price", "unit_price"):
        r[c] = _num(r[c])
    r["discount"] = _num(r["discount"], lambda x: int(float(x))) or 0
    for c in SUPA_COLS:
        if c not in ("new_price", "old_price", "unit_price", "discount", "q") and r[c] is not None and not isinstance(r[c], str):
            r[c] = str(r[c])
    r["q"] = r["q"] if isinstance(r["q"], list) else None
    r["pop"], r["run"] = i, run
    return r


def supa_push(path=None, log=print, stores=None, delete=True):
    """База з файлу → Supabase: оновлює/додає товари. delete — прибрати ті, яких у файлі вже нема;
    stores — лише ці магазини (щоб паралельні оновлення з Mac і Vercel не стирали товари одне одного)."""
    with _supa_lock:
        d = read_db(path or DB_FILE)
        items = d.get("products") or []
        if stores is not None:
            st = set(stores)
            items = [p for p in items if p.get("store") in st]
        if not items and stores is None:
            raise RuntimeError("база порожня — нічого переносити")
        run = datetime.now().strftime("%Y%m%d%H%M%S")
        seen, rows = set(), []
        for i, p in enumerate(items):
            r = supa_row(p, i, run)
            if r["key"] and r["key"] not in seen:
                seen.add(r["key"])
                rows.append(r)
        t0 = time.time()
        for i in range(0, len(rows), 1000):
            supa_req("POST", "products?on_conflict=key", data=json.dumps(rows[i:i + 1000], ensure_ascii=False).encode(),
                     headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        if delete:
            flt = f"run=neq.{run}"
            if stores is not None:
                flt += "&store=in.(" + ",".join('"' + x.replace('"', '') + '"' for x in stores) + ")"
            supa_req("DELETE", "products?" + flt, headers={"Prefer": "return=minimal"})
        head = {k: v for k, v in d.items() if k != "products"}
        try:
            head["count"] = int(supa_req("HEAD", "products?select=key", headers={"Prefer": "count=exact", "Range": "0-0"})
                                .headers.get("Content-Range", "*/0").split("/")[-1] or 0)
        except Exception:
            head["count"] = len(rows)
        supa_req("POST", "meta?on_conflict=k", data=json.dumps([{"k": "db", "v": head}], ensure_ascii=False).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
        _supa_state.update(info=None, last=datetime.now().isoformat(timespec="seconds"))
        msg = (f"У Supabase записано {len(rows)} товарів" + (f" ({', '.join(stores)})" if stores else "")
               + f", усього в базі {head['count']} (за {time.time() - t0:.0f} с)")
        log(msg)
        return msg


def supa_upsert_rows(products, run):
    """Частина товарів → Supabase (без видалення старих) — щоб зібране під час оновлення не губилось."""
    seen, rows = set(), []
    for p in products:
        r = supa_row(p, None, run)
        if r["key"] and r["key"] not in seen:
            seen.add(r["key"])
            r.pop("pop")
            rows.append(r)
    for i in range(0, len(rows), 1000):
        supa_req("POST", "products?on_conflict=key", data=json.dumps(rows[i:i + 1000], ensure_ascii=False).encode(),
                 headers={"Prefer": "resolution=merge-duplicates,return=minimal"})
    return len(rows)


def job_stream_to_supabase(job, every=4):
    """Поки йде оновлення, кожні кілька секунд дописує нові товари в Supabase."""
    run = "live" + job.id
    sent = {}

    def loop():
        while True:
            done = job.status != "running"
            try:
                fresh = [p for p in collect_products(job) if sent.get(pkey(p)) != (p.get("new_price"), p.get("promo"))]
                if fresh:
                    for p in fresh:
                        p.setdefault("seen", datetime.now().isoformat(timespec="seconds"))
                    n = supa_upsert_rows(fresh, run)
                    for p in fresh:
                        sent[pkey(p)] = (p.get("new_price"), p.get("promo"))
                    _supa_state["info"] = None
                    log_event("info", f"☁️ У Supabase дописано {n} товарів (усього під час оновлення: {len(sent)})", job=job.id)
            except Exception:
                log_exc("Дописування товарів у Supabase під час оновлення", job=job.id)
            if done:
                return
            time.sleep(every)
    threading.Thread(target=loop, daemon=True).start()


def feed_item(p):
    return {"k": pkey(p), "n": p.get("name"), "i": p.get("image"), "u": p.get("url"), "s": p.get("store"), "p": p.get("new_price")}


def job_heartbeat(job):
    """Стан задачі → таблиця jobs у Supabase: так його бачить будь-який екземпляр сервера на Vercel,
    а кнопка «Зупинити» спрацює, навіть якщо запит потрапив на інший екземпляр."""
    def push(final=False):
        with job.lock:
            snap = dict(job.snapshot(), status=job.status, error=job.error, title=job.title)
            if getattr(job, "feed", False):          # останні знайдені товари — для стрічки фото в адмінці
                snap["new"] = [feed_item(e) for e in itertools.islice((e for e in reversed(job.events) if e.get("image")), 40)][::-1]
            lf = max(0, len(job.log) - 400)
            row = {"id": job.id, "status": job.status, "title": job.title, "snap": snap, "log": job.log[lf:], "log_from": lf,
                   "error": job.error, "inst": INSTANCE, "src": SRC, "updated_at": datetime.now().astimezone().isoformat()}
        r = supa_req("POST", "jobs?on_conflict=id", data=json.dumps([row], ensure_ascii=False, default=str).encode(),
                     headers={"Prefer": "resolution=merge-duplicates,return=representation"}).json()
        if r and r[0].get("cancel") and job.status == "running" and not job.cancel:
            job.save_partial = bool(r[0].get("save"))
            job.cancel = True
            job.logm("⏹ Зупиняю за запитом з іншого екземпляра сервера" + (" — зібране буде збережено" if job.save_partial else ""))

    def loop():
        while job.status == "running":
            try:
                push()
            except Exception as e:
                print("jobs → Supabase:", str(e)[:150])
            time.sleep(2)
        try:
            push(True)
        except Exception:
            pass
    threading.Thread(target=loop, daemon=True).start()


def remote_job(jid):
    try:
        rows = supa_req("GET", f"jobs?id=eq.{jid}&select=*").json()
    except Exception:
        return None
    return rows[0] if rows else None


def supa_push_bg():
    if supa_on():
        threading.Thread(target=lambda: _safe(lambda: supa_push(delete=False)), daemon=True).start()


def _safe(fn):
    try:
        fn()
    except Exception:
        log_exc("Перенесення бази в Supabase")


def supa_pull():
    """Supabase → локальний файл бази (на Vercel /tmp порожній після перезапуску)."""
    head = (supa_req("GET", "meta?k=eq.db&select=v").json() or [{}])[0].get("v") or {}
    n = int(supa_req("HEAD", "products?select=key", headers={"Prefer": "count=exact", "Range": "0-0"})
            .headers.get("Content-Range", "*/0").split("/")[-1] or 0)
    cols = ",".join(SUPA_COLS)

    def page(a):
        return supa_req("GET", f"products?select={cols}&order=pop.asc,key.asc", headers={"Range": f"{a}-{a + 999}"}).json()
    with ThreadPoolExecutor(6) as ex:
        parts = list(ex.map(page, range(0, n, 1000))) if n else []
    items = [{k: v for k, v in p.items() if v is not None or k in ("old_price", "unit_price")} for part in parts for p in part]
    for p in items:
        for f in ("promo", "category", "subcategory", "volume", "image", "url", "unit_label"):
            p.setdefault(f, "")
    write_db(DB_FILE, head, items, sync=False)
    return len(items)


SUPA_CACHE_TTL = 45          # секунд: локальний файл — лише кеш, справжня база в Supabase


def supa_ensure():
    """Перед роботою з базою беремо свіжу копію з Supabase (інший сервер міг її змінити, наприклад очистити)."""
    if not supa_read_on() or time.time() - _supa_state.get("pulled_t", 0) < SUPA_CACHE_TTL:
        return
    if getattr(_tl, "in_pull", False):
        return
    with _supa_lock:
        if time.time() - _supa_state.get("pulled_t", 0) < SUPA_CACHE_TTL:
            return
        _tl.in_pull = True
        try:
            supa_pull()
        except Exception:
            log_exc("Завантаження бази з Supabase")
        finally:
            _tl.in_pull = False
            _supa_state["pulled_t"] = time.time()


def supa_info():
    if time.time() - _supa_state["info_t"] < 30 and _supa_state["info"]:
        return _supa_state["info"]
    head = (supa_req("GET", "meta?k=eq.db&select=v").json() or [{}])[0].get("v") or {}
    info = {k: head.get(k) for k in ("updated", "count", "duration_s", "settings", "stores", "merged")}
    _supa_state.update(info=info, info_t=time.time())
    return info

MAX_SEARCHES = 300
KIND_LABEL = {"search": "пошук на сайтах", "url": "посилання", "catalog": "категорія АТБ",
              "promo": "акція", "stores": "усі акції магазину"}


def after_job(kind, query=None, keys=None, params=None):
    """Після пошуку / перегляду: товари → у базу; пошуки (2, 3, категорія) → в історію адмін-панелі."""
    def done(job):
        products = collect_products(job)
        added = updated = 0
        if products:
            added, updated = merge_db(products, query)
            job.logm(f"💾 У базу tovars.json: +{added} нових, оновлено {updated}")
        if kind not in ("search", "url", "catalog"):
            return
        dur = max(time.time() - job.started, 0.001)
        with job.lock:
            per = [{"name": n, "products": p["products"], "errors": p["errors"],
                    "duration_s": round(((p["t_end"] or time.time()) - p["t_start"]) if p["t_start"] else dur, 1)}
                   for n, p in job.per.items()]
        rec = {"id": job.id, "t": datetime.fromtimestamp(job.started).isoformat(timespec="seconds"),
               "kind": kind, "query": query, "title": job.title, "params": params,
               "stores": [store_name(k) for k in keys] if keys else [p["name"] for p in per],
               "status": "error" if job.error else ("stopped" if job.cancel else "done"),
               "products": len(products), "added": added, "updated": updated,
               "duration_s": round(dur, 1), "per_sec": round(len(products) / dur, 2), "per": per,
               "error": job.error}
        with _admin_lock:
            ad = load_admin()
            ad["searches"] = ([rec] + ad.get("searches", []))[:MAX_SEARCHES]
            save_admin(ad)
    return done


# ─────────── admin.json: налаштування щоденного оновлення + історія оновлень ───────────
ADMIN_FILE = DATA / "admin.json"
_admin_lock = threading.Lock()
MAX_RUNS = 200


def load_admin():
    try:
        with open(ADMIN_FILE, encoding="utf-8") as f:
            d = json.load(f)
    except Exception:
        d = {}
    d.setdefault("auto_settings", None)
    d.setdefault("runs", [])
    d.setdefault("searches", [])
    site = d.setdefault("site", {})
    site.setdefault("marquee_speed", 25)          # швидкість «біжучого» рядка категорій на сайті, px/с
    return d


def save_admin(d):
    tmp = ADMIN_FILE.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ADMIN_FILE)


def clean_settings(st):
    """{"stores": [ключі магазинів], "limits": {ключ: N або None}, "total": N або None}. None — без обмежень."""
    st = st or {}
    ready = [s["key"] for s in STORES if s["ready"]]
    keys = [k for k in (st.get("stores") or ready) if k in ready] or ready

    def num(v):
        try:
            v = int(v)
            return v if v > 0 else None
        except (TypeError, ValueError):
            return None
    raw = st.get("limits") or {}
    common = num(st.get("per_store"))            # старий формат: один ліміт на всі магазини
    limits = {k: num(raw.get(k)) if k in raw else common for k in keys}
    for k in keys:                                # магазини користувачів — за замовчуванням до 2000 товарів
        if limits[k] is None and STORE.get(k, {}).get("custom"):
            limits[k] = STORE[k].get("limit") or CUSTOM_LIMIT
    return {"stores": keys, "limits": limits, "total": num(st.get("total"))}


def auto_settings():
    return clean_settings(load_admin().get("auto_settings"))


def run_record(job, path, auto, settings, saved, n_saved):
    now = time.time()
    dur = max(now - job.started, 0.001)
    stores = []
    with job.lock:
        per = {k: dict(v) for k, v in job.per.items()}
    for key in settings["stores"]:
        name = store_name(key)
        p = per.get(name, {})
        t0, t1 = p.get("t_start"), p.get("t_end") or now
        sd = max((t1 - t0) if t0 else 0, 0)
        lim = settings["limits"].get(key)
        stores.append({
            "key": key, "name": name, "products": p.get("products", 0), "limit": lim,
            "limit_hit": bool(lim and p.get("products", 0) >= lim),
            "pages": p.get("pages_done", 0), "promos": p.get("promos_done", 0),
            "promos_total": p.get("promos_total", 0), "errors": p.get("errors", 0),
            "status": "err" if p.get("errors") and not p.get("products") else p.get("status", "—"),
            "duration_s": round(sd, 1),
            "per_sec": round(p.get("products", 0) / sd, 2) if sd > 0 else None,
        })
    total = job.stats["products"]
    status = "error" if job.error else ("stopped" if job.cancel else "done")
    return {
        "id": job.id, "started": datetime.fromtimestamp(job.started).isoformat(timespec="seconds"),
        "finished": datetime.fromtimestamp(now).isoformat(timespec="seconds"),
        "auto": auto, "file": path.name, "status": status, "saved": saved, "saved_count": n_saved,
        "products": total, "pages": job.stats["pages_done"], "duration_s": round(dur, 1),
        "per_sec": round(total / dur, 2), "settings": settings, "stores": stores, "error": job.error,
    }


def start_update(target="main", auto=False, settings=None, save_default=False, jid=None):
    """Оновлення бази: вибрані магазини паралельно → tovars.json (або новий файл)."""
    j = _update["job"]
    if j and j in _jobs and _jobs[j].status == "running":
        return j                             # одне оновлення за раз — повертаємо вже запущене
    settings = clean_settings(settings)
    if save_default:
        with _admin_lock:
            ad = load_admin()
            ad["auto_settings"] = settings
            save_admin(ad)
    keys = settings["stores"]
    append = target == "append"
    path = DB_FILE if target in ("main", "append") else DATA / f"tovars_{datetime.now():%Y-%m-%d_%H-%M}.json"
    started = time.time()
    run_all = job_stores(keys)
    dest = "Supabase" if path == DB_FILE and supa_on() else path.name

    def fn(job):
        job.keep = True
        _cache.clear()                       # беремо свіжі дані з сайтів, а не з кешу
        job.title = f"Оновлення бази → {dest}"
        if dest == "Supabase":
            job_stream_to_supabase(job)      # товари йдуть у Supabase одразу, а не лише в кінці
        job.limits = {store_name(k): v for k, v in settings["limits"].items() if v}
        job.limit_total = settings["total"]
        if append:
            job.append = True
            job.resume = load_admin().get("progress") or {}
            job.db_keys = {pkey(p) for p in read_db().get("products") or []}
        job.logm(("⏰ Автоматичне щоденне оновлення" if auto else "🔄 Оновлення товарів")
                 + (f" → доповнюю {dest} (у базі вже {len(job.db_keys)} товарів, "
                    f"продовжую з місця зупинки)" if append else f" → {dest}"))
        job.logm("Ліміти: " + ", ".join(f"{store_name(k)} {settings['limits'].get(k) or '∞'}" for k in keys)
                 + f" · всього: {settings['total'] or '∞'}")
        run_all(job)
        job.title = f"{'Доповнення' if append else 'Оновлення'} бази → {dest}"

    def done(job):
        _supa_state["in_job"] = True             # у Supabase переносимо один раз — наприкінці
        try:
            _done(job)
        finally:
            _supa_state["in_job"] = False

    def _done(job):
        saved, n = False, 0
        if job.cancel and not job.save_partial:
            job.logm(f"⏹ Оновлення зупинено — {dest} НЕ змінено")
        else:
            products = collect_products(job)
            if append:
                added, updated = merge_db(products) if products else (0, 0)
                saved, n = bool(products), added
                job.logm(f"💾 Доповнено {dest}: +{added} нових товарів, оновлено {updated}")
            elif not products:
                job.logm(f"⚠ Не знайдено жодного товару — {dest} НЕ змінено")
            else:
                kept = save_db(path, products, started, settings, stores=[store_name(k) for k in keys])
                saved, n = True, len(products)
                if kept:
                    job.logm(f"📌 Не чіпали {kept} товарів інших магазинів і знайдених раніше пошуком")
                _update["last_file"] = path.name
                job.logm(f"💾 Збережено {n} товарів у {dest}")
                print(f"[{datetime.now():%d.%m %H:%M}] база оновлена: {n} товарів → {path.name}")
        rec = run_record(job, path, auto, settings, saved, n)
        rec["mode"] = "append" if append else target
        with _admin_lock:
            ad = load_admin()
            if target in ("main", "append") and job.progress and (saved or job.save_partial or not job.cancel):
                prog = ad.get("progress") or {}
                prog.update(job.progress)            # до якої сторінки дійшли в кожному списку
                ad["progress"] = prog
            ad["runs"] = ([rec] + ad["runs"])[:MAX_RUNS]
            save_admin(ad)
        if saved and target in ("main", "append") and supa_on():
            try:
                job.logm("☁️ Переношу базу в Supabase…")
                supa_push(log=lambda m: job.logm("✅ " + m + " — сайт уже показує нові товари"),
                          stores=[store_name(k) for k in keys], delete=not append)
                radar.kick(job.logm, f"✅ База оновлена ({SRC}): {n} товарів, магазинів: {len(keys)}")             # люди з сповіщеннями дізнаються про нові знижки
            except Exception as e:
                job.logm(f"⚠ Supabase: {str(e)[:200]}")
        elif saved and target in ("main", "append") and PUBLIC and gh_token():   # на Vercel база тимчасова — одразу на GitHub
            try:
                job.logm("📤 Викладаю базу на GitHub, щоб сайт її показав…")
                job.logm("✅ " + github_publish("Оновлення бази з адмінки сайту"))
            except Exception as e:
                job.logm(f"⚠ Не вдалося викласти на GitHub: {str(e)[:200]}")

    jid = start_job(fn, on_done=done, keep=True, jid=jid)
    _update["job"] = jid
    return jid


def scheduler():
    """Щодня о 00:05 запускає оновлення, а потім (якщо в адмінці стоїть галочка) дошук для «Порівняння». Якщо ноутбук спав — оновить одразу після пробудження."""
    while True:
        now = datetime.now()
        nxt = now.replace(hour=AUTO_UPDATE_AT[0], minute=AUTO_UPDATE_AT[1], second=0, microsecond=0)
        if nxt <= now:
            nxt += timedelta(days=1)
        _update["next"] = nxt
        while datetime.now() < nxt:
            time.sleep(30)
        print(f"[{datetime.now():%d.%m %H:%M}] ⏰ щоденне оновлення бази…")
        jid = start_update("main", auto=True, settings=auto_settings())   # налаштування з адмін-панелі
        if load_admin().get("auto_cmp", True):
            threading.Thread(target=compare.nightly, args=(_jobs.get(jid),), daemon=True).start()   # далі ціни для «Порівняння»


@app.route("/api/admin")
def api_admin():
    ad = load_admin()
    j = _update["job"]
    job = _jobs.get(j) if j else None
    return jsonify({
        "auto_settings": auto_settings(), "auto_saved": ad.get("auto_settings") is not None, "auto_cmp": ad.get("auto_cmp", True),
        "next_auto": _update["next"].isoformat(timespec="minutes") if _update["next"] else None,
        "runs": ad["runs"], "searches": ad["searches"], "custom": load_custom(),
        "site": dict(ad["site"], ai_key=("••••" + ad["site"]["ai_key"][-4:]) if ad["site"].get("ai_key") else "",
                     gh_token=("••••" + gh_token()[-4:]) if gh_token() else ""),
        "gh_env": bool(os.environ.get("GITHUB_TOKEN")), "public": PUBLIC, "intro": get_intro(), "kv": bool(_kv()),
        "ai_tab": ai_enabled(), "cmp_tab": compare.enabled(), "ui": ui_cfg(),
        "ui_acts": [{"k": a, "n": n, "opts": [[f, t] for f, t in ui_opts(a).items()]} for a, (n, _) in UI_ACTS.items()],
        "supa": {"url": supa_cfg()["url"], "key": bool(supa_cfg()["key"]),
                 "env": bool(os.environ.get("SUPABASE_URL")), "last": _supa_state["last"]}, "db": db_info(),
        "running": j if job and job.status == "running" else None,
        "stores": [s for s in STORES if s["ready"]],
    })


@app.route("/api/site")
def api_site():
    """Налаштування сайту для покупців (з адмін-панелі). Ключ ШІ сюди не віддаємо."""
    st = load_admin()["site"]
    it = get_intro()
    mq = ui_cfg()["mq"]
    return jsonify({"marquee_speed": st.get("marquee_speed", 25) if mq is None else mq, "ai_chat": bool(ai_key()), "ai_tab": ai_enabled(), "cmp_tab": compare.enabled(), "dock": dock_cfg(), "head": head_cfg(), "feed": feed_cfg(), "contacts": contacts.cfg(), "app": app_cfg(),
                    "ai_free": ai_cfg().get("key") == "site" and bool(ai_key()), "ai": bool((st.get("ai_key") or "").strip()) and not PUBLIC,
                    "public": PUBLIC, "admin": is_admin(), "intro": it["on"], "intro_cfg": it["cfg"], "ui": ui_cfg(),
                    "db": db_version()})


@app.route("/sounds/<fn>")
def sounds_file(fn):
    """Звуки сайту на комп'ютері; на Vercel їх віддає сам хостинг із папки public."""
    if fn not in UI_FILES and fn not in ("ambient.mp3", "ad-muzyka-final.mp3"):
        return "", 404
    try:
        return Response((_ROOT / "public" / "sounds" / fn).read_bytes(), mimetype="audio/wav" if fn.endswith("wav") else "audio/mpeg",
                        headers={"Cache-Control": "public, max-age=86400"})
    except OSError:
        return "", 404


@app.route("/icons/<any(stores, os):d>/<fn>")
def icons_sub(d, fn):
    """Логотипи магазинів і систем для аналітики."""
    f = _ROOT / "icons" / d / fn
    if not re.fullmatch(r"[a-z0-9_]+\.(png|webp)", fn) or not f.is_file():
        return "", 404
    return Response(f.read_bytes(), mimetype="image/" + fn.rsplit(".", 1)[1], headers={"Cache-Control": "public, max-age=604800"})


@app.route("/icons/leaflet.<any(js, css):ext>")
def icons_leaflet(ext):
    """Бібліотека карти для аналітики (Leaflet)."""
    return Response((_ROOT / "icons" / f"leaflet.{ext}").read_bytes(), mimetype="text/css" if ext == "css" else "text/javascript",
                    headers={"Cache-Control": "public, max-age=604800"})


@app.route("/icons/stats.json")
def icons_stats():
    """Карта України (контури й міста) і значки сервісів для аналітики."""
    return Response((_ROOT / "icons" / "stats.json").read_bytes(), mimetype="application/json", headers={"Cache-Control": "public, max-age=86400"})


@app.route("/icons/<fn>")
def icons_file(fn):
    """Логотип сайту: іконка вкладки, іконка на екрані телефона."""
    if fn not in ("logo.svg", "favicon-32.png", "icon-180.png", "icon-192.png", "icon-512.png", "telegram.png"):
        return "", 404
    r = Response((_ROOT / "icons" / fn).read_bytes(), mimetype="image/svg+xml" if fn.endswith("svg") else "image/png")
    r.headers["Cache-Control"] = "public, max-age=86400"
    return r


@app.route("/favicon.ico")
def favicon():
    return icons_file("favicon-32.png")


@app.route("/manifest.webmanifest")
def manifest():
    base = re.sub(r"^http:", "https:", request.url_root) if request.headers.get("X-Forwarded-Proto") == "https" else request.url_root
    r = jsonify({"name": "На радарі: знижки з усіх магазинів", "short_name": "На радарі", "id": "/", "start_url": "/", "scope": "/", "display": "standalone", "lang": "uk",
                 "background_color": "#ffffff", "theme_color": "#ffffff",
                 "icons": [{"src": f"/icons/icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png", "purpose": "any"} for n in (192, 512)],
                 # завдяки цьому сторінка в Chrome бачить, чи застосунок уже встановлено (getInstalledRelatedApps)
                 "related_applications": [{"platform": "webapp", "url": base + "manifest.webmanifest", "id": base}]})
    r.mimetype = "application/manifest+json"
    return r


@app.route("/logos/<fn>")
def logos_file(fn):
    if not re.match(r"^[a-z0-9_]+\.(png|jpg|webp)$", fn) or not (LOGO_DIR / fn).is_file():
        return "", 404
    mt = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp"}[fn.rsplit(".", 1)[1]]
    return Response((LOGO_DIR / fn).read_bytes(), mimetype=mt, headers={"Cache-Control": "public, max-age=604800"})


@app.route("/api/imgproxy")
def api_imgproxy():
    """Лого магазину з його сайту — через наш сервер, щоб сторінка могла порахувати головний колір."""
    u = request.args.get("u", "")
    try:
        for _ in range(4):                           # переадресації теж перевіряємо
            check_public_url(u)
            r = requests.get(u, headers=HEADERS, timeout=15, stream=True, allow_redirects=False)
            if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("Location"):
                u = urljoin(u, r.headers["Location"])
                continue
            break
        ct = r.headers.get("Content-Type", "").split(";")[0]
        if r.status_code != 200 or not (ct.startswith("image/") or u.lower().split("?")[0].endswith((".ico", ".png", ".svg", ".jpg", ".webp"))):
            return "", 404
        data = r.raw.read(2_000_001, decode_content=True)
        if len(data) > 2_000_000:
            return "", 413
    except Exception:
        return "", 404
    if ct == "image/svg+xml" or u.lower().split("?")[0].endswith(".svg"):
        ct = "image/svg+xml"
    return Response(data, mimetype=ct or "image/x-icon",
                    headers={"Cache-Control": "public, max-age=86400", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


@app.route("/api/stores/custom", methods=["POST"])
def api_custom_add():
    try:
        c = add_custom(request.get_json(force=True) or {})
    except Exception as e:
        return jsonify({"error": str(e)}), 400
    return jsonify({"ok": True, "store": STORE[c["key"]]})


@app.route("/api/stores/custom/<key>", methods=["DELETE"])
def api_custom_del(key):
    with _custom_lock:
        lst = load_custom()
        save_custom([x for x in lst if x["key"] != key])
    unregister_custom(key)
    return jsonify({"ok": True})


@app.route("/api/admin/site", methods=["POST"])
def api_admin_site():
    d = request.get_json(force=True) or {}
    with _admin_lock:
        ad = load_admin()
        try:
            if "marquee_speed" in d:
                ad["site"]["marquee_speed"] = max(0, min(200, float(d.get("marquee_speed", 25))))
        except (TypeError, ValueError):
            pass
        if "ai_key" in d:
            ad["site"]["ai_key"] = str(d["ai_key"] or "").strip()
        if d.get("ai_model"):
            ad["site"]["ai_model"] = str(d["ai_model"]).strip()[:60]
        save_admin(ad)
    return jsonify({"ok": True, "site": ad["site"]})


@app.route("/api/admin/settings", methods=["POST"])
def api_admin_settings():
    b = request.get_json(force=True)
    st = clean_settings(b)
    with _admin_lock:
        ad = load_admin()
        ad["auto_settings"] = st
        ad["auto_cmp"] = bool(b.get("cmp", True)) if isinstance(b, dict) else True
        save_admin(ad)
    return jsonify({"ok": True, "auto_settings": st})


@app.route("/api/db/info")
def api_db_info():
    j = _update["job"]
    job = _jobs.get(j) if j else None
    running = bool(job and job.status == "running")
    info = db_info()
    info.update(next_auto=_update["next"].isoformat(timespec="minutes") if _update["next"] else None,
                update_job=j if running else None,
                update_products=job.stats["products"] if running else None,
                files=sorted(p.name for p in DATA.glob("tovars*.json")))
    return jsonify(info)


@app.route("/api/db")
def api_db():
    name = request.args.get("file", DB_FILE.name)
    path = DATA / Path(name).name
    if not (path.name.startswith("tovars") and path.suffix == ".json") or not path.exists():
        return jsonify({"updated": None, "count": 0, "products": []})
    mt = path.stat().st_mtime
    if "gzip" in request.headers.get("Accept-Encoding", ""):
        hit = _db_gz.get(path.name)
        if not hit or hit[0] != mt:
            hit = (mt, gzip.compress(path.read_bytes(), 5))
            _db_gz[path.name] = hit
        r = Response(hit[1], mimetype="application/json")
        r.headers["Content-Encoding"] = "gzip"
    else:
        r = Response(path.read_bytes(), mimetype="application/json")
    r.headers["Cache-Control"] = "no-cache"
    return r


# ── товари для сторінки: сервер сам читає Supabase, а CDN Vercel тримає готову відповідь ──
# v у адресі — версія бази з /api/site: після оновлення бази адреси нові, тож старий кеш нікому не дістанеться.
PAGE_COLS = "key,store,name,new_price,old_price,discount,image,url,volume,unit_price,unit_label,promo,category,subcategory,q,until,pop"
PAGE_SIZE = 3000                        # відповідь функції Vercel обмежена 4,5 МБ, а 3000 товарів — це близько 1,3 МБ


def db_version():
    """Коротка мітка поточної бази; None — Supabase не налаштовано, сторінка візьме файл бази."""
    if not supa_read_on():
        return None
    try:
        i = supa_info()
        return hashlib.md5(json.dumps([i.get("updated"), i.get("merged"), i.get("count")]).encode()).hexdigest()[:10]
    except Exception:
        return "0"                      # база не відповіла — сторінка все одно спробує завантажити товари


def _supa_read(path, headers=None):
    """Читання з повторами: велика вибірка інколи не встигає в ліміт часу бази."""
    for t in range(3):
        try:
            return supa_req("GET", path, headers=headers)
        except Exception:
            if t == 2:
                raise
            time.sleep(0.4 * (t + 1))


def _db_answer(make):
    if not supa_read_on():
        return jsonify({"error": "База не налаштована"}), 503
    try:
        r = Response(json.dumps(make(), ensure_ascii=False, separators=(",", ":")), mimetype="application/json")
    except Exception:
        log_exc("Товари для сторінки")
        r = jsonify({"error": "База зараз не відповідає"})
        r.status_code = 503
        r.headers["Cache-Control"] = "no-store"
        return r
    r.headers["Cache-Control"] = "public, max-age=0, must-revalidate"
    r.headers["Vercel-CDN-Cache-Control"] = "max-age=600, stale-while-revalidate=3600"
    return r


@app.route("/api/db/showcase")
def api_db_showcase():
    """Вітрина: 30 найкращих знижок кожного магазину."""
    return _db_answer(lambda: {"rows": _supa_read(f"rpc/showcase?n=30&select={PAGE_COLS}").json()})


@app.route("/api/recs")
def api_recs():
    """Рекомендації: товари, які за 30 днів клало в кошик (потім — відкривало) найбільше різних людей."""
    return _db_answer(lambda: {"rows": supa_req("POST", "rpc/recs_page", data=b'{"p_lim":120}').json()})


@app.route("/api/shopstats")
def api_shopstats():
    """Статистика магазинів: готовий рядок, який база рахує сама після кожного оновлення (supabase_shopstats.sql)."""
    def make():
        v = supa_req("GET", "meta?k=eq.shopstats&select=v").json()[0]["v"]
        return {k: x for k, x in v.items() if k != "v"}
    return _db_answer(make)


@app.route("/api/shopstats/goods")
def api_shopstats_goods():
    """20 товарів магазину для смужки чи сектора на сторінці «Статистика»: s — магазин, t — тип товару, m — режим (shop_goods_row)."""
    a = request.args
    m = a.get("m", "d")
    if not re.fullmatch(r"d|half|h\d|sv|lt|mp|nine|win|ty", m) or not a.get("s"):
        return jsonify({"error": "Невідомий запит"}), 400
    body = json.dumps({"p_store": a["s"][:60], "p_type": a.get("t", "")[:12], "p_mode": m}, ensure_ascii=False).encode()
    return _db_answer(lambda: supa_req("POST", "rpc/shop_goods_row", data=body).json())


@app.route("/api/shopstats/types")
def api_shopstats_types():
    """Категорії магазину: {тип: [ключі товарів зі знижкою]} для рядка вгорі сторінки магазину (shop_types_map)."""
    s = request.args.get("s", "")[:60]
    if not s:
        return jsonify({"error": "Невідомий запит"}), 400
    body = json.dumps({"p_store": s}, ensure_ascii=False).encode()
    return _db_answer(lambda: {"types": supa_req("POST", "rpc/shop_types_map", data=body).json() or {}})


@app.route("/api/db/parts")
def api_db_parts():
    """На які частини ділити базу: ключі, з яких починається кожна частина (по PAGE_SIZE товарів)."""
    def make():
        total = int(_supa_read("products?select=key", {"Prefer": "count=exact", "Range": "0-0"})
                    .headers.get("Content-Range", "*/0").split("/")[-1] or 0)

        def start(a):
            r = _supa_read(f"products?select=key&order=key.asc&offset={a}&limit=1").json()
            return r[0]["key"] if r else None
        with ThreadPoolExecutor(4) as ex:
            keys = [k for k in ex.map(start, range(PAGE_SIZE, total, PAGE_SIZE)) if k]
        return {"total": total, "parts": ([""] + keys) if total else []}
    return _db_answer(make)


@app.route("/api/db/page")
def api_db_page():
    """Частина бази: товари з ключами від a (включно) до b (не включно).
    Саме за ключем, а не «пропусти N рядків»: так база бере їх одразу з індексу, а не сортує всі товари щоразу,
    і під час оновлення бази товари не губляться й не двояться між частинами."""
    lo, hi = request.args.get("a", "")[:2000], request.args.get("b", "")[:2000]

    def make():
        rows, cond = [], f"&key=gte.{quote(lo, safe='')}" if lo else ""
        end = f"&key=lt.{quote(hi, safe='')}" if hi else ""
        while len(rows) < PAGE_SIZE * 2:            # більше, ніж PAGE_SIZE, — якщо база встигла вирости
            part = _supa_read(f"products?select={PAGE_COLS}&order=key.asc&limit=1000{cond}{end}").json()
            rows += part
            if len(part) < 1000:
                break
            cond = f"&key=gt.{quote(part[-1]['key'], safe='')}"
        return {"rows": rows}
    return _db_answer(make)


@app.route("/api/lan")
def api_lan():
    """Адреса сайту в домашній мережі — щоб відкрити з телефона (QR-код на сайті)."""
    ip = lan_ip()
    port = request.host.rsplit(":", 1)[1] if ":" in request.host else "80"
    return jsonify({"url": f"http://{ip}:{port}/" if ip else None, "ip": ip, "port": port})


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None





import compare  # noqa: E402  — однакові товари в різних магазинах
compare.init(globals())
import radar  # noqa: E402  — сповіщення про знижки, Telegram-бот, новий домен
radar.init(globals())
import notify  # noqa: E402  — миттєві сповіщення адміну й підсумок дня
notify.init(app)
import guest  # noqa: E402  — повідомлення гостям, блокування, спільний кошик
guest.init(app)
import devices  # noqa: E402  — моделі телефонів і версії систем для аналітики
import nets

import cast  # noqa: E402  — розсилка гостям, «Вхідні», сповіщення застосунку
cast.init(app)
import autoupd  # noqa: E402  — оновлення бази за розкладом
autoupd.init(globals())
import history  # noqa: E402  — щоденні файли історії дій, у базі лише 31 день
history.init(globals())
import contacts  # noqa: E402  — кружечок «Контакти» і відгуки гостей
contacts.init(globals())
import studio_ai  # noqa: E402  — ШІ в редакторі реклами
studio_ai.init(globals())
import receipt  # noqa: E402  — вкладка «Чек»: фото чека й ціни на ті самі товари в інших магазинах
receipt.init(globals())


if __name__ == "__main__":
    port = 8765
    print("Python:", sys.executable)
    print("Парсер HTML:", PARSER + ("" if PARSER == "lxml" else
          f'  (повільний! встанови швидкий: "{sys.executable}" -m pip install lxml)'))
    print("Завантаження сторінок:", " → ".join(n for n, _ in BACKENDS))
    if not HAS_CFFI:
        print("\n⚠ curl_cffi НЕ встановлено для цього Python — Аврора та інші захищені сайти віддаватимуть 403.")
        print("  Виконай у терміналі (саме цю команду, з цим шляхом до Python):")
        print("  " + INSTALL_CMD + "\n")
    if not HAS_PW:
        print("\nℹ Playwright не встановлено — на деяких сайтах завантажиться лише перша порція товарів.")
        print("  Щоб програма сама натискала «Завантажити ще», виконай:")
        print(f'  "{sys.executable}" -m pip install playwright')
        print(f'  "{sys.executable}" -m playwright install chromium\n')
    if not DB_FILE.exists():
        save_db(DB_FILE, [], time.time())
    if not ADMIN_FILE.exists():
        save_admin(load_admin())
    info = db_info()
    print(f"База {DB_FILE.name}: {info.get('count') or 0} товарів, оновлено: {info.get('updated') or 'ще ніколи'}")
    threading.Thread(target=queue_worker, daemon=True).start()
    threading.Thread(target=search_worker, daemon=True).start()
    print("Черга задач із сайту: " + ("увімкнена — задачі з адмінки на сайті виконуватимуться тут" if supa_on()
                                     else "вимкнена — встав секретний ключ Supabase в адмінці"))
    print("Автооновлення вимкнене (прохання Вані): базу оновлюєш сам кнопкою в адмінці")
    threading.Timer(1.0, lambda: webbrowser.open(f"http://127.0.0.1:{port}")).start()
    print(f"\nСайт:  http://127.0.0.1:{port}")
    print(f"Парсер і адмін-панель:  http://127.0.0.1:{port}/parser")
    ip = lan_ip()
    if ip:
        print(f"З телефона/іншого комп'ютера в тій самій Wi-Fi:  http://{ip}:{port}")
    print("Щоб зупинити — закрий це вікно або Ctrl+C\n")
    app.run(host="0.0.0.0", port=port, debug=False, threaded=True)
