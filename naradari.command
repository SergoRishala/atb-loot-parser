#!/bin/bash
# «На радарі» — запуск сервера на Mac. Двічі клацни.
# Файл можна перенести чи скопіювати куди завгодно (на робочий стіл, у Dock): він сам знайде папку проєкту.
# Перший запуск сам усе встановить (3–10 хв, потрібен інтернет), далі стартує за секунди.

HERE="$(cd "$(dirname "$0")" && pwd)"
SAVED="$HOME/.naradari_path"                 # тут запам'ятовуємо, де лежить проєкт
is_proj() { [ -n "$1" ] && [ -f "$1/backend/server.py" ] && [ -d "$1/frontend" ]; }

ROOT=""
if is_proj "$HERE"; then ROOT="$HERE"
elif [ -f "$SAVED" ] && is_proj "$(cat "$SAVED")"; then ROOT="$(cat "$SAVED")"
else
  echo "Шукаю папку проєкту «На радарі»…"
  while IFS= read -r f; do
    d="$(dirname "$(dirname "$f")")"
    if is_proj "$d"; then ROOT="$d"; break; fi
  done < <(mdfind -name server.py 2>/dev/null | grep '/backend/server\.py$')
  if [ -z "$ROOT" ]; then
    ROOT="$(osascript -e 'POSIX path of (choose folder with prompt "Де лежить папка проєкту «На радарі» (та, де є backend і frontend)?")' 2>/dev/null)"
    ROOT="${ROOT%/}"
  fi
  if ! is_proj "$ROOT"; then
    echo "Не знайшов папку проєкту. Поклади naradari.command у папку проєкту й запусти звідти."
    read -n 1 -s -r -p "Натисни будь-яку клавішу…"; exit 1
  fi
fi
printf '%s\n' "$ROOT" > "$SAVED"
cd "$ROOT" || exit 1
echo "Проєкт: $ROOT"

# іконка сайту на цій кнопці (і на копії в папці проєкту)
for f in "$0" "$ROOT/naradari.command"; do
  osascript -l JavaScript -e 'ObjC.import("AppKit"); function run(a) { var i = $.NSImage.alloc.initWithContentsOfFile(a[0]); if (i) $.NSWorkspace.sharedWorkspace.setIconForFileOptions(i, a[1], 0) }' \
    "$ROOT/icons/icon-512.png" "$f" >/dev/null 2>&1
done

VENV="$HOME/.akcii_parser_venv"          # бібліотеки поза iCloud, щоб iCloud не синхронізував тисячі файлів
if [ ! -x "$VENV/bin/python" ]; then
  echo "=== Перший запуск: встановлення ==="
  PY=""
  for c in python3.12 python3.13 python3.11 python3.10 python3; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,13) else 1)' 2>/dev/null; then
      PY="$c"; break
    fi
  done
  if [ -z "$PY" ]; then
    echo "Не знайдено Python 3.10–3.13. Встанови Python 3.12 з python.org і запусти naradari.command ще раз."
    open "https://www.python.org/downloads/macos/"
    read -n 1 -s -r -p "Натисни будь-яку клавішу…"; exit 1
  fi
  echo "Python: $($PY --version)"
  "$PY" -m venv "$VENV" || { echo "Не вдалося створити середовище"; read -n 1 -s -r; exit 1; }
  "$VENV/bin/python" -m pip install --upgrade pip
  "$VENV/bin/python" -m pip install -r requirements.txt playwright || { echo "Помилка встановлення бібліотек"; read -n 1 -s -r; exit 1; }
  echo "Завантажую невидимий браузер Chromium (~150 МБ)…"
  "$VENV/bin/python" -m playwright install chromium || echo "Chromium не встановився — без кнопки «Завантажити ще»."
  echo "=== Встановлено ==="
elif ! "$VENV/bin/python" -c 'import flask, requests, bs4, lxml, curl_cffi, PIL, cryptography' 2>/dev/null; then
  echo "Доставляю нові бібліотеки…"
  "$VENV/bin/python" -m pip install -q -r requirements.txt
fi

# Пароль адмінки: питаємо один раз і зберігаємо у .env (цей файл на GitHub не потрапляє)
if [ -z "$ADMIN_PASSWORD" ] && ! grep -q '^ADMIN_PASSWORD=.' .env 2>/dev/null && [ -t 0 ]; then
  echo "Придумай пароль адмінки (той самий, що ADMIN_PASSWORD на Vercel). Букв не видно, це нормально."
  read -r -s -p "Пароль: " PW; echo
  if [ -n "$PW" ]; then
    if [ -s .env ] && [ -n "$(tail -c1 .env)" ]; then echo >> .env; fi
    printf 'ADMIN_PASSWORD=%s\n' "$PW" >> .env && chmod 600 .env && echo "Збережено."
  else
    echo "Пропущено: сайт працюватиме, а вхід в адмінку буде закритий."
  fi
fi

# стара копія програми ще працює — зупиняємо, щоб запустилась свіжа
OLD="$(lsof -ti tcp:8765 -sTCP:LISTEN 2>/dev/null)"
if [ -n "$OLD" ]; then
  echo "Програма вже запущена — перезапускаю…"
  kill $OLD 2>/dev/null; sleep 2
fi

export PYTHONIOENCODING=utf-8
exec "$VENV/bin/python" backend/server.py
