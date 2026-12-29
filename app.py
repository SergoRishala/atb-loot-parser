# Точка входу для Vercel (він шукає app.py у корені). Сам сервер — backend/server.py.
# На Mac запускай naradari.command: там і парсер, і адмін-панель.
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))
from server import app  # noqa: E402,F401
