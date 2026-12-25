import json
import os
import secrets
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from types import SimpleNamespace

import psycopg
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row

from app.accounts import NewUser, create_user

VERIFY = {"kind": "observation", "verdict": "verified", "confirmed": True, "reasoning": "Helyszínen ellenőriztem.", "hydrology": "Megfelelő a meder esése.",
          "ecology": "Nem veszélyeztet védett fajt.", "habitat": "reedbed", "condition": "moderate"}


def picture(color="green", exif=False) -> bytes:
    out, image = BytesIO(), Image.new("RGB", (40, 30), color)
    data = Image.Exif()
    data[0x010F] = "TitkosTelefon"
    image.save(out, "JPEG", **({"exif": data, "comment": b"TitkosMegjegyzes"} if exif else {}))
    return out.getvalue()


class World:
    """The running app plus one signed-in browser per role."""

    def __init__(self, app, db, fake):
        self.app, self.db, self.fake, self.ids = app, db, fake, {}
        self.public = TestClient(app)
        for role in ("expert", "moderator", "admin"):
            user = create_user(db, NewUser(username=f"{role}1", name=f"Teszt {role}", role=role))
            self.ids[role] = user["id"]
            client = TestClient(app)
            assert client.post("/api/login", json={"username": user["username"], "password": user["password"]}).status_code == 200
            setattr(self, role, client)

    def submit(self, status=200, photo=b"", **extra):
        key = extra.pop("key", None) or secrets.token_urlsafe(32)
        report = {"key": key, "lat": 47.17, "lng": 20.19, "accuracy": 8.0, "category": "drying", "answers": {"water": "patches", "extent": "small"},
                  "description": "Régi holtág, tavasszal megáll benne a víz.", "observed_at": datetime.now(timezone.utc).isoformat(), "licence_accepted": True, **extra}
        r = self.public.post("/api/observations", data={"report": json.dumps(report)}, files={"landscape": ("x.jpg", photo or picture())})
        assert r.status_code == status, r.text
        return SimpleNamespace(**r.json(), key=key)

    def decide(self, oid, client=None, **decision):
        return (client or self.expert).post(f"/api/expert/observations/{oid}/decisions", json=decision).status_code

    def status(self, oid):
        return self.one("SELECT status FROM observation_view WHERE id = %s", oid)["status"]

    def one(self, sql, *params):
        return self.db.execute(sql, params).fetchone()

    def rows(self, sql, *params):
        return self.db.execute(sql, params).fetchall()


class FakeClaude(BaseHTTPRequestHandler):
    status, answer, seen = 400, {}, ""

    def do_POST(self):
        FakeClaude.seen += self.rfile.read(int(self.headers["content-length"])).decode()
        body = json.dumps({"id": "m", "model": "m", "type": "message", "role": "assistant", "stop_reason": "end_turn", "usage": {"input_tokens": 1, "output_tokens": 1},
                           "content": [{"type": "text", "text": json.dumps(self.answer)}]} if self.status == 200 else {"error": {"message": "down"}}).encode()
        self.send_response(self.status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def world(tmp_path_factory):
    """Every run gets its own database next to the one in DATABASE_URL, and removes it at the end."""
    base, name = os.environ["DATABASE_URL"], f"watermap_test_{os.getpid()}"
    server = ThreadingHTTPServer(("127.0.0.1", 0), FakeClaude)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    os.environ |= {"DATABASE_URL": make_conninfo(base, dbname=name), "PHOTO_DIR": str(tmp_path_factory.mktemp("photos")),
                   "ANTHROPIC_BASE_URL": f"http://127.0.0.1:{server.server_port}", "ANTHROPIC_API_KEY": "test"}
    with psycopg.connect(base, autocommit=True) as admin:
        admin.execute(f"CREATE DATABASE {name}")
        try:
            from app.main import app
            with TestClient(app), psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, row_factory=dict_row) as db:
                yield World(app, db, FakeClaude)
        finally:
            server.shutdown()
            admin.execute(f"DROP DATABASE {name} WITH (FORCE)")


@pytest.fixture(autouse=True)
def no_rate_limits(monkeypatch):
    from app.web import RateLimit
    monkeypatch.setattr(RateLimit, "__call__", lambda self, request: None)
