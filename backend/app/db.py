import json
import os
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Request
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

HERE = Path(__file__).parent
VOCABULARY = json.loads((HERE / "vocabulary.json").read_text())


class UserError(Exception):
    """An error whose message is safe and useful to show to the person."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def open_pool() -> ConnectionPool:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit("Set DATABASE_URL, for example postgresql://user:password@localhost:5432/watermap")
    pool = ConnectionPool(url, min_size=1, max_size=20, open=True, kwargs={"row_factory": dict_row}, check=ConnectionPool.check_connection)
    pool.wait()
    with pool.connection() as conn:
        migrate(conn)
    return pool


def migrate(conn: Connection) -> None:
    """Runs each file in migrations/ once, in order of name. Add a new file to change the schema."""
    conn.execute("SELECT pg_advisory_xact_lock(4711)")
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())")
    done = {r["name"] for r in conn.execute("SELECT name FROM schema_migrations")}
    for file in sorted((HERE / "migrations").glob("*.sql")):
        if file.name not in done:
            conn.execute(file.read_text())
            conn.execute("INSERT INTO schema_migrations (name) VALUES (%s)", [file.name])
    conn.execute("INSERT INTO country (border) VALUES (ST_GeomFromGeoJSON(%s)::geography) ON CONFLICT DO NOTHING", [(HERE / "hungary.json").read_text()])


def connection(request: Request):
    with request.app.state.pool.connection() as conn:
        yield conn


# "function" scope: the transaction is committed before the answer is sent, so "saved" always means saved.
Db = Annotated[Connection, Depends(connection, scope="function")]


def one(conn: Connection, sql: str, params=()) -> dict | None:
    return conn.execute(sql, params).fetchone()


def rows(conn: Connection, sql: str, params=()) -> list[dict]:
    return conn.execute(sql, params).fetchall()


def text(value: str | None, label: str, minimum: int = 0, maximum: int = 4000) -> str:
    value = (value or "").replace("\0", "").strip()
    if len(value) < minimum:
        raise UserError(f"{label}: legalább {minimum} karakter szükséges.")
    if len(value) > maximum:
        raise UserError(f"{label}: legfeljebb {maximum} karakter lehet.")
    return value
