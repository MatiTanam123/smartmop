"""PostgreSQL connection factory (Supabase compatible)."""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env", override=False)


def get_db_connection() -> psycopg.Connection:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError(
            "DATABASE_URL belum dikonfigurasi. Salin backend/.env.example menjadi backend/.env, "
            "lalu isi connection string PostgreSQL dari Supabase > Project Settings > Database."
        )

    parsed = urlparse(database_url)
    if parsed.scheme not in {"postgres", "postgresql"} or not parsed.hostname:
        raise RuntimeError(
            "Format DATABASE_URL tidak valid. Gunakan URI PostgreSQL dari Supabase, "
            "contoh: postgresql://postgres:PASSWORD@HOST:5432/postgres?sslmode=require"
        )
    if parsed.hostname.strip().upper() in {"YOUR_HOST", "YOURHOST", "DB_HOST"} or "YOUR_HOST" in database_url.upper():
        raise RuntimeError(
            "DATABASE_URL masih memakai placeholder YOUR_HOST. Ganti dengan hostname asli "
            "dari Supabase > Project Settings > Database > Connection string."
        )
    if parsed.password and parsed.password.upper() in {"YOUR_PASSWORD", "PASSWORD", "YOURPASS"}:
        raise RuntimeError(
            "DATABASE_URL masih memakai password contoh. Ganti dengan password database Supabase."
        )

    try:
        timeout = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
    except ValueError:
        timeout = 10

    return psycopg.connect(
        database_url,
        row_factory=dict_row,
        connect_timeout=max(3, min(timeout, 60)),
        application_name="smartmop-flask-api",
    )
