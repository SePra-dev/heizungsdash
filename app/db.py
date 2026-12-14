import os
import sqlite3
from pathlib import Path

DB_PATH = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parent.parent / "data")) / "gas.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL UNIQUE,
    value REAL NOT NULL
);
"""


def get_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn


DEFAULT_SETTINGS = {
    "arbeitspreis": "0.11",
    "grundpreis": "12.00",
    "bonus": "0.00",
    "bonus_anrechnung": "jahresabrechnung",
    "abschlag": "80.00",
    "brennwert": "10.0",
    "zustandszahl": "0.95",
    "billing_start": "01-01",
    "vorjaehrerverbrauch": "0",
}


def load_settings(conn):
    rows = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings")}
    return {**DEFAULT_SETTINGS, **rows}


def save_settings(conn, data):
    for key, value in data.items():
        if key in DEFAULT_SETTINGS:
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, str(value)),
            )
    conn.commit()
