"""3. Human Expert Validation System: review queue, decisions, hydrology sources, moderation, audit trail."""
from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from . import citizen
from .accounts import Expert, Staff
from .db import VOCABULARY, Db, UserError, one, rows, text
from .survey import CATEGORIES

router = APIRouter(prefix="/api/expert")
Status = Literal["unverified", "in_review", "field_check", "verified", "rejected"]


LIMIT = 500


@router.get("/queue")
def queue(conn: Db, user: Staff, status: Status | None = None, category: str = "", q: str = "") -> dict:
    """Incoming reports, newest first, with the number in each status. `q` looks in the text, the site code and the report's number."""
    items = rows(conn, """SELECT id, site_code, created_at, observed_at, category, description, status, sensitive, hidden, lat, lng, answers->>'water' AS water,
        (SELECT count(*) FROM photos p WHERE p.observation_id = o.id AND p.erased_at IS NULL) AS photo_count
        FROM observation_view o WHERE withdrawn_at IS NULL AND (%(status)s::text IS NULL OR status = %(status)s) AND (%(category)s = '' OR category = %(category)s)
        AND strpos(lower(concat_ws(' ', '#' || id, site_code, description)), lower(%(q)s)) > 0 ORDER BY id DESC LIMIT %(limit)s""",
        {"status": status, "category": category, "q": q.strip().replace("\0", ""), "limit": LIMIT})
    if user["role"] != "expert":  # moderators judge texts and pictures, they do not need the place
        for o in items:
            o["lat"] = o["lng"] = None
    counts = rows(conn, "SELECT status, count(*) AS n FROM observation_view WHERE withdrawn_at IS NULL GROUP BY status")
    return {"items": items, "counts": {r["status"]: r["n"] for r in counts}, "limit": LIMIT}


PHOTOS = """coalesce((SELECT json_agg(json_build_object('id', p.id, 'kind', p.kind, 'taken_at', p.taken_at, 'place_source', p.place_source, 'hidden', p.hidden,
    'lat', ST_Y(p.place::geometry), 'lng', ST_X(p.place::geometry), 'sha256', p.sha256) ORDER BY p.id)
    FROM photos p WHERE p.observation_id = o.id AND p.erased_at IS NULL), '[]') AS photos"""
COLUMNS = """o.id, o.site_id, o.site_code, o.created_at, o.observed_at, o.lat, o.lng, o.accuracy, o.category, o.answers, o.description, o.observer,
    o.sensitive, o.hidden, o.withdrawn_at, o.status, o.expert_category, o.habitat, o.condition, o.field_task"""


@router.get("/observations/{oid}")
def review(oid: int, conn: Db, user: Staff) -> dict:
    o = one(conn, f"SELECT {COLUMNS}, {PHOTOS} FROM observation_view o WHERE o.id = %s", [oid])
    if not o:
        raise UserError("Nincs ilyen megfigyelés.", 404)
    o["moderation"] = rows(conn, """SELECT m.*, coalesce(u.name, 'A bejelentő') AS user_name FROM moderation_log m
        LEFT JOIN users u ON u.id = m.user_id WHERE m.observation_id = %s ORDER BY m.id DESC""", [oid])
    if user["role"] != "expert":  # moderators judge texts and pictures, they do not need the place
        o["lat"] = o["lng"] = None
        for p in o["photos"]:
            p["lat"] = p["lng"] = None
        return {**o, "others": [], "assessments": [], "history": [], "hydrology": []}
    # the newest run of each module; older runs stay in the database
    o["assessments"] = rows(conn, "SELECT DISTINCT ON (module) * FROM ai_assessments WHERE observation_id = %s ORDER BY module, id DESC", [oid])
    o["others"] = rows(conn, f"SELECT {COLUMNS}, {PHOTOS} FROM observation_view o WHERE o.site_id = %s AND o.id <> %s AND o.withdrawn_at IS NULL ORDER BY o.observed_at DESC", [o["site_id"], oid])
    o["history"] = rows(conn, """SELECT d.*, u.name AS expert_name, u.organization, a.module AS ai_module
        FROM decisions d JOIN users u ON u.id = d.expert_id LEFT JOIN ai_assessments a ON a.id = d.assessment_id
        WHERE d.observation_id = %s ORDER BY d.id DESC""", [oid])
    o["hydrology"] = rows(conn, """SELECT h.*, u.name AS added_by_name FROM hydrology_records h JOIN users u ON u.id = h.added_by
        WHERE h.site_id = %s ORDER BY h.id DESC""", [o["site_id"]])
    return o


VERDICTS = {
    "observation": ("in_review", "field_check", "verified", "rejected"),
    "ai_review": ("accepted", "corrected", "rejected"),
    "intervention": ("approved", "rejected"),
    "sensitivity": ("sensitive", "public"),
}


class Decision(BaseModel):
    kind: str
    verdict: str
    confirmed: bool = False
    reasoning: str = ""
    hydrology: str = ""
    ecology: str = ""
    category: str = ""
    habitat: str = ""
    condition: str = ""
    field_task: str = ""
    proposal: str = ""
    assessment_id: int | None = None


def choice(value: str, options: dict, label: str, required: bool) -> str | None:
    if value and value not in options or required and not value:
        raise UserError(f"{label}: válassz a listából.")
    return value or None


@router.post("/observations/{oid}/decisions")
def decide(oid: int, d: Decision, conn: Db, user: Expert) -> dict:
    """A decision always belongs to the expert who is signed in. The database refuses anyone else."""
    if d.verdict not in VERDICTS.get(d.kind, ()):
        raise UserError("Érvénytelen döntés.")
    current = one(conn, "SELECT status, site_id, withdrawn_at FROM observation_view WHERE id = %s", [oid])
    if not current or current["withdrawn_at"]:
        raise UserError("Nincs ilyen megfigyelés.", 404)
    starting = d.verdict == "in_review"
    if not starting and not d.confirmed:
        raise UserError("Erősítsd meg, hogy személyesen vizsgáltad meg.")
    verified = d.verdict == "verified"
    minimum = 10 if verified or d.verdict == "approved" else 0
    if d.kind == "intervention" and d.verdict == "approved" and current["status"] != "verified":
        raise UserError("Beavatkozás csak szakértő által ellenőrzött megfigyelésnél hagyható jóvá.")
    if d.kind == "ai_review" and not one(conn, "SELECT 1 FROM ai_assessments WHERE id = %s AND observation_id = %s AND result IS NOT NULL", [d.assessment_id, oid]):
        raise UserError("Nincs ilyen AI-javaslat.", 404)
    on_observation = d.kind == "observation"
    conn.execute("""INSERT INTO decisions (observation_id, expert_id, kind, verdict, reasoning, hydrology, ecology, category, habitat, condition, field_task, proposal, assessment_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""", [
        oid, user["id"], d.kind, d.verdict, text(d.reasoning, "Indoklás", 0 if starting else 10),
        text(d.hydrology, "Vízrajzi értékelés", minimum), text(d.ecology, "Ökológiai értékelés", minimum),
        choice(d.category, CATEGORIES, "Típus", False) if on_observation else None,
        choice(d.habitat, VOCABULARY["habitats"], "Élőhelytípus", verified) if on_observation else None,
        choice(d.condition, VOCABULARY["conditions"], "Ökológiai állapot", verified) if on_observation else None,
        text(d.field_task, "Szükséges terepi vizsgálat", 10) if d.verdict == "field_check" else "",
        text(d.proposal, "Javasolt beavatkozás", 10) if d.kind == "intervention" else "",
        d.assessment_id if d.kind == "ai_review" else None])
    if d.kind == "sensitivity":
        conn.execute("UPDATE sites SET sensitive = %s WHERE id = %s", [d.verdict == "sensitive", current["site_id"]])
    return {}


class HydrologyRecord(BaseModel):
    title: str
    source: str
    url: str = ""
    measured_on: date | None = None
    note: str = ""


@router.post("/sites/{sid}/hydrology")
def add_hydrology(sid: int, h: HydrologyRecord, conn: Db, user: Expert) -> dict:
    url = text(h.url, "Hivatkozás", 0, 500)
    if url and not url.lower().startswith(("https://", "http://")):
        raise UserError("A hivatkozás http:// vagy https:// kezdetű legyen.")
    if not one(conn, "SELECT 1 FROM sites WHERE id = %s", [sid]):
        raise UserError("Nincs ilyen helyszín.", 404)
    conn.execute("INSERT INTO hydrology_records (site_id, added_by, title, source, url, measured_on, note) VALUES (%s, %s, %s, %s, %s, %s, %s)",
                 [sid, user["id"], text(h.title, "Megnevezés", 3, 200), text(h.source, "Forrás", 3, 200), url, h.measured_on, text(h.note, "Megjegyzés")])
    return {}


class Moderation(BaseModel):
    action: Literal["hide", "show", "hide_photo", "show_photo", "erase_photo", "erase_name", "erase_all"]
    photo_id: int | None = None
    reason: str


@router.post("/observations/{oid}/moderation")
def moderate(oid: int, m: Moderation, conn: Db, user: Staff) -> dict:
    """Hides or erases content for legal or privacy reasons. It is not a scientific decision and never changes the status."""
    reason = text(m.reason, "Indoklás", 5, 1000)
    if not one(conn, "SELECT 1 FROM observations WHERE id = %s AND withdrawn_at IS NULL", [oid]):
        raise UserError("Nincs ilyen megfigyelés.", 404)
    if m.action in ("erase_name", "erase_all"):
        citizen.erase(conn, oid, m.action.removeprefix("erase_"), user["id"], reason)
        return {}
    if m.action == "erase_photo":
        citizen.erase_photo(conn, oid, m.photo_id)
    elif m.action in ("hide", "show"):
        conn.execute("UPDATE observations SET hidden = %s WHERE id = %s", [m.action == "hide", oid])
    elif not one(conn, "UPDATE photos SET hidden = %s WHERE id = %s AND observation_id = %s RETURNING id", [m.action == "hide_photo", m.photo_id, oid]):
        raise UserError("Nincs ilyen kép.", 404)
    citizen.log(conn, oid, m.photo_id if "photo" in m.action else None, user["id"], m.action, reason)
    return {}
