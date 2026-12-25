"""The only bridge between the AI and the rest: it hands observations over and stores suggestions, never decisions."""
import logging

from fastapi import APIRouter, Request
from psycopg import Connection
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from . import ai, photos
from .accounts import Admin, Expert
from .db import Db, UserError, one, rows

router = APIRouter(prefix="/api")
logger = logging.getLogger("watermap")


def enabled_modules(conn: Connection) -> dict[str, bool]:
    saved = one(conn, "SELECT value FROM settings WHERE key = 'ai_modules'")
    return {**ai.DEFAULTS, **(saved["value"] if saved else {})}


def run_ai(pool: ConnectionPool, oid: int) -> None:
    try:
        with pool.connection() as conn:
            enabled = enabled_modules(conn)
            if not any(enabled[m] for m in ai.RUNNERS):
                return
            o = one(conn, """SELECT id, site_id, created_at, observed_at, lat, lng, accuracy, category, answers, description, ST_Distance(place, site_place) AS site_distance
                FROM observation_view WHERE id = %s AND withdrawn_at IS NULL""", [oid])
            if not o:
                return
            o["photos"] = rows(conn, "SELECT kind, sha256 FROM photos WHERE observation_id = %s AND erased_at IS NULL ORDER BY id", [oid])
            for p in o["photos"]:
                p["jpeg"] = photos.public_copy(p.pop("sha256")).read_bytes()
            nearby = rows(conn, """SELECT o.id, o.observed_at, o.category, ST_Distance(o.place, me.place) AS metres,
                    EXISTS (SELECT 1 FROM photos a JOIN photos b ON a.sha256 = b.sha256 WHERE a.observation_id = o.id AND b.observation_id = me.id) AS same_photo
                FROM observation_view o, observations me WHERE me.id = %(id)s AND o.id <> me.id AND o.site_id <> me.site_id AND o.status <> 'rejected' AND o.withdrawn_at IS NULL
                    AND (ST_DWithin(o.place, me.place, 150) OR o.id IN (SELECT a.observation_id FROM photos a JOIN photos b ON a.sha256 = b.sha256 WHERE b.observation_id = %(id)s))""", {"id": oid})
            earlier = rows(conn, """SELECT observed_at, category, answers, description, status FROM observation_view
                WHERE site_id = %s AND id <> %s AND status <> 'rejected' AND withdrawn_at IS NULL ORDER BY observed_at""", [o["site_id"], oid])
        results = ai.assess(o, {"nearby": nearby, "earlier": earlier}, enabled)  # may take a minute, so no connection is held
        with pool.connection() as conn:
            for r in results:
                conn.execute("""INSERT INTO ai_assessments (observation_id, module, source, result, error)
                    SELECT %s, %s, %s, %s, %s FROM observations WHERE id = %s AND withdrawn_at IS NULL""",
                             [oid, r["module"], r["source"], Jsonb(r["result"]) if "result" in r else None, r.get("error"), oid])
    except Exception:
        logger.exception("AI support failed for observation %s", oid)


@router.post("/expert/observations/{oid}/ai")
def rerun(oid: int, request: Request, user: Expert) -> dict:
    run_ai(request.app.state.pool, oid)
    return {}


@router.get("/expert/priority")
def priority(conn: Db, user: Expert) -> dict | None:
    if not enabled_modules(conn)["priority"]:
        return None
    # reports within 1 km of each other form one group, so a busy spot is listed once
    return ai.priority_locations(rows(conn, """SELECT ST_ClusterDBSCAN(ST_Transform(place::geometry, 23700), 1000, 1) OVER () AS area, id, site_code, observed_at,
        coalesce(expert_category, category) AS category, answers, status FROM observation_view WHERE status <> 'rejected' AND withdrawn_at IS NULL ORDER BY id"""))


@router.get("/admin/ai")
def get_modules(conn: Db, user: Admin) -> dict:
    return {"enabled": enabled_modules(conn), "has_key": ai.has_key()}


@router.post("/admin/ai")
def set_modules(changes: dict[str, bool], conn: Db, user: Admin) -> dict:
    if unknown := changes.keys() - ai.MODULES.keys():
        raise UserError(f"Ismeretlen modul: {', '.join(unknown)}.")
    conn.execute("INSERT INTO settings VALUES ('ai_modules', %s) ON CONFLICT (key) DO UPDATE SET value = settings.value || excluded.value", [Jsonb(changes)])
    return {}
