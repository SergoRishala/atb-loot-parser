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

export PYTHONIOENCODING=utf-8
exec "$VENV/bin/python" server.py
