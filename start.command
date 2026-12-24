#!/bin/bash
# Парсер акцій — швидкий запуск на Mac (подвійний клік).
# Перший запуск сам усе встановить (3–10 хв, потрібен інтернет), далі — стартує за секунди.
cd "$(dirname "$0")" || exit 1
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
    echo "Не знайдено Python 3.10–3.13. Встанови Python 3.12 з python.org і запусти start.command ще раз."
    open "https://www.python.org/downloads/macos/"
    read -n 1 -s -r -p "Натисни будь-яку клавішу…"; exit 1
  fi
  echo "Python: $($PY --version)"
  "$PY" -m venv "$VENV" || { echo "Не вдалося створити середовище"; read -n 1 -s -r; exit 1; }
  "$VENV/bin/python" -m pip install --upgrade pip
  "$VENV/bin/python" -m pip install flask requests beautifulsoup4 lxml curl_cffi playwright || { echo "Помилка встановлення бібліотек"; read -n 1 -s -r; exit 1; }
  echo "Завантажую невидимий браузер Chromium (~150 МБ)…"
  "$VENV/bin/python" -m playwright install chromium || echo "Chromium не встановився — без кнопки «Завантажити ще»."
  echo "=== Встановлено ==="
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

export PYTHONIOENCODING=utf-8
exec "$VENV/bin/python" server.py
