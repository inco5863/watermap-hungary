import base64
import hashlib
import os
import re
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from . import accounts, ai, citizen, expert, support
from .db import VOCABULARY, Db, UserError, open_pool
from .web import BodyLimit


@asynccontextmanager
async def lifespan(app: FastAPI):
    with open_pool() as app.state.pool:
        yield


app = FastAPI(title="WaterMap Hungary", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url="/api/openapi.json")
app.add_middleware(BodyLimit, maximum=65_000_000)
# The phone apps carry their own pages, which have these addresses. No credentials: signing in stays impossible from there.
app.add_middleware(CORSMiddleware, allow_origins=["https://localhost", "http://localhost", "capacitor://localhost"], allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
for module in (citizen, expert, support, accounts):
    app.include_router(module.router)


@app.get("/api/config")
def config(conn: Db) -> dict:
    on = support.enabled_modules(conn)
    return {**VOCABULARY, "cloud_ai": any(on[m] and ai.MODULES[m]["cloud"] for m in on),
            "controller": {"name": os.environ.get("CONTROLLER_NAME", ""), "contact": os.environ.get("CONTROLLER_CONTACT", "")}}


@app.exception_handler(UserError)
def user_error(request: Request, e: UserError) -> JSONResponse:
    return JSONResponse({"error": str(e)}, e.status)


@app.exception_handler(RequestValidationError)
def invalid(request: Request, e: RequestValidationError) -> JSONResponse:
    return JSONResponse({"error": "Hibás vagy hiányzó adat: " + ", ".join(str(x["loc"][-1]) for x in e.errors()) + "."}, 400)


@app.exception_handler(Exception)
def unexpected(request: Request, e: Exception) -> JSONResponse:
    return JSONResponse({"error": "Váratlan hiba történt. Próbáld meg újra."}, 500)


@app.middleware("http")
async def headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"  # the OpenStreetMap tile server requires a referrer
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers["Content-Security-Policy"] = "default-src 'none'"
    elif request.url.path.startswith("/_next/static/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"  # these names change with their content
    else:
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


@app.get("/api/{path:path}", include_in_schema=False)
def unknown(path: str):
    raise UserError("Nincs ilyen oldal.", 404)


@lru_cache
def page_policy(path: str, changed: float) -> str:
    """Next.js puts small scripts into its pages. Only those exact scripts may run, anything injected may not."""
    scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", Path(path).read_text(), re.S)
    allowed = " ".join(sorted({f"'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in scripts}))
    return (f"default-src 'self'; script-src 'self' {allowed}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; "
            "connect-src 'self' https://tile.openstreetmap.org; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")


class Pages(StaticFiles):
    def file_response(self, full_path, stat_result, scope, status_code=200):
        response = super().file_response(full_path, stat_result, scope, status_code)
        if str(full_path).endswith(".html"):
            response.headers["Content-Security-Policy"] = page_policy(str(full_path), stat_result.st_mtime)
        return response


# The Next.js pages, built by "npm run build" in frontend/. During development "npm run dev" serves them instead.
site = Path(os.environ.get("SITE_DIR", Path(__file__).parents[2] / "frontend" / "out"))
if site.is_dir():
    app.mount("/", Pages(directory=site, html=True))
