"""PostgreSQL connection pool (Supabase compatible).

Opening a TLS connection to Supabase costs ~1 s from here, so connections are
reused through a pool instead of being opened per request.
"""
from __future__ import annotations

import os
import threading
from contextlib import AbstractContextManager
from pathlib import Path
from urllib.parse import urlparse

import psycopg
from dotenv import load_dotenv
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env", override=False)

_pool: ConnectionPool | None = None
_pool_lock = threading.Lock()


def get_db_connection() -> AbstractContextManager[psycopg.Connection]:
    """Borrow a pooled connection: `with get_db_connection() as conn:`.

    Like a plain psycopg connection used as a context manager, the block commits
    on success and rolls back on error; the connection then returns to the pool.
    """
    global _pool
    if _pool is None:
        with _pool_lock:
            if _pool is None:
                _pool = _create_pool()
    return _pool.connection()


def _env_int(name: str, default: int, low: int, high: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except ValueError:
        value = default
    return max(low, min(value, high))


def _create_pool() -> ConnectionPool:
    timeout = _env_int("DB_CONNECT_TIMEOUT", 10, 3, 60)
    return ConnectionPool(
        _database_url(),
        min_size=1,
        max_size=_env_int("DB_POOL_MAX", 4, 1, 20),
        timeout=timeout,
        max_idle=300,
        # Supabase's pooler drops idle connections; verify before handing one out.
        check=ConnectionPool.check_connection,
        kwargs={
            "row_factory": dict_row,
            "connect_timeout": timeout,
            "application_name": "smartmop-flask-api",
        },
        name="smartmop",
    )


def _database_url() -> str:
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

    return database_url
