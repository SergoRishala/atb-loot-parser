#!/bin/bash
# Публікує свіжу базу і сайт на GitHub → Vercel сам оновить https://atb-loot-parser.vercel.app
# Подвійний клік. Ключ ШІ та історія пошуку (admin.json) НЕ публікуються.
cd "$(dirname "$0")" || exit 1
SRC="$(pwd)"
REPO="$HOME/.akcii_site_repo"
URL="https://github.com/SergoRishala/atb-loot-parser"
if ! command -v gh >/dev/null 2>&1; then
  echo "Потрібен GitHub CLI. Встанови: brew install gh  (або https://cli.github.com)"; read -n 1 -s -r; exit 1
fi
gh auth status >/dev/null 2>&1 || gh auth login --web -p https
gh auth setup-git
if [ ! -d "$REPO/.git" ]; then git clone --depth 1 "$URL" "$REPO" || { read -n 1 -s -r; exit 1; }; fi
cd "$REPO" && git pull --ff-only -q
cp "$SRC"/server.py "$SRC"/mobile.html "$SRC"/index.html "$SRC"/app.js "$SRC"/admin.js "$SRC"/shopedit.js "$SRC"/style.css "$SRC"/start.command .
mkdir -p public && cp "$SRC/tovars.json" public/tovars.json
[ -f "$SRC/stores.json" ] && cp "$SRC/stores.json" .
[ -f "$SRC/promos.json" ] && cp "$SRC/promos.json" .
[ -d "$SRC/logos" ] && mkdir -p logos && cp -R "$SRC/logos/." logos/
git add -A
if git diff --cached --quiet; then echo "Нічого нового — сайт уже актуальний."; else
  git commit -q -m "Оновлення бази: $(date '+%d.%m.%Y %H:%M')" && git push -q && echo "✅ Опубліковано. Vercel оновить сайт за 1–2 хвилини."
fi
read -n 1 -s -r -p "Натисни будь-яку клавішу…"
