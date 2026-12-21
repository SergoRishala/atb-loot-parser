# Точка входу для Vercel: публічна версія сайту (лише перегляд бази tovars.json).
# Локально запускай start.command (або python3 server.py) — там і парсер, і адмін-панель.
from server import app  # noqa: F401
