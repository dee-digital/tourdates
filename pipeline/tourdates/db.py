"""Database access (psycopg 3)."""
from __future__ import annotations

from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from .config import db_dir, settings


@contextmanager
def connect(url: str | None = None):
    conn = psycopg.connect(url or settings.database_url, row_factory=dict_row, autocommit=False)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def migrate(url: str | None = None) -> None:
    with connect(url) as conn:
        conn.execute((db_dir() / "schema.sql").read_text())
