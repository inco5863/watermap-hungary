"""1. Citizen Observation System: reports, public map data, research export. Knows nothing about AI."""
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse, Response
from psycopg import Connection
from psycopg.errors import UniqueViolation
from psycopg.types.json import Jsonb
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError

from . import accounts, exports, photos, support
from .db import Db, UserError, one, rows, text
from .survey import CATEGORIES, answers_valid
from .web import RateLimit

router = APIRouter(prefix="/api")
POINT = "ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography"


def key_hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)


class PhotoInfo(Strict):
    taken_at: AwareDatetime | None = None
    lat: float | None = Field(None, ge=-90, le=90)
    lng: float | None = Field(None, ge=-180, le=180)


class Report(Strict):
    key: str = Field(min_length=20, max_length=100)  # a random secret made by the reporter's device
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(None, ge=0, lt=1e6)
    observed_at: AwareDatetime
    category: str
    answers: dict
    site_id: int | None = None
    description: str = ""
    observer: str = ""
    sensitive: bool = False
    licence_accepted: Literal[True]
    photos: dict[str, PhotoInfo] = {}


def check_time(value: datetime) -> datetime:
    if value > datetime.now(timezone.utc) + timedelta(minutes=5):
        raise UserError("A megfigyelés időpontja nem lehet a jövőben.")
    if value.year < 1990:
        raise UserError("A megfigyelés időpontja túl régi.")
    return value


def saved_before(conn: Connection, key: str) -> dict | None:
    return one(conn, """SELECT o.id, o.site_id, s.code AS site_code FROM observers p JOIN observations o ON o.id = p.observation_id
        JOIN sites s ON s.id = o.site_id WHERE p.key_hash = %s""", [key_hash(key)])


@router.post("/observations", dependencies=[Depends(RateLimit(40, 60))])
def submit(request: Request, conn: Db, background: BackgroundTasks, report: Annotated[str, Form()],
           landscape: Annotated[UploadFile | None, File()] = None, vegetation: Annotated[UploadFile | None, File()] = None,
           soil: Annotated[UploadFile | None, File()] = None) -> dict:
    try:
        r = Report.model_validate_json(report)
    except ValidationError as e:
        raise UserError("Hibás vagy hiányzó adat: " + ", ".join(str(x["loc"][0]) if x["loc"] else "report" for x in e.errors()) + ".") from None
    if r.category not in CATEGORIES:
        raise UserError("Válaszd ki a megfigyelés típusát.")
    if not answers_valid(r.answers, r.site_id is not None):
        raise UserError("A kérdőív válaszai hibásak.")
    check_time(r.observed_at)
    description = text(r.description, "Leírás", maximum=2000)
    observer = text(r.observer, "Név", maximum=80)
    # a phone with a bad connection may send the same report twice
    if earlier := saved_before(conn, r.key):
        return earlier
    # The border is simplified and many floodplains lie along border rivers, so 1 km beyond it is still accepted.
    if not one(conn, f"SELECT ST_DWithin(border, {POINT}, 1000) AS ok FROM country", [r.lng, r.lat])["ok"]:
        raise UserError("A helyszín nem Magyarország területén van.")

    files = []
    for kind, file in (("landscape", landscape), ("vegetation", vegetation), ("soil", soil)):
        if file and (data := file.file.read()):
            info = r.photos.get(kind, PhotoInfo())
            own = info.lat is not None and info.lng is not None
            files.append((kind, check_time(info.taken_at or r.observed_at), info.lng if own else r.lng, info.lat if own else r.lat,
                          "device" if own else "observation", *photos.save(data)))

    # Biodiversity reports start as sensitive. An expert can make them public.
    sensitive = r.sensitive or r.category == "biodiversity"
    try:
        with conn.transaction():
            if r.site_id is None:
                site = one(conn, f"INSERT INTO sites (place, sensitive) VALUES ({POINT}, %s) RETURNING id, code", [r.lng, r.lat, sensitive])
            else:
                # A distant revisit is accepted and flagged to experts: refusing it would reveal where a sensitive site is.
                site = one(conn, "UPDATE sites SET sensitive = sensitive OR %s WHERE id = %s RETURNING id, code", [sensitive, r.site_id])
            if not site:
                raise UserError("Nincs ilyen helyszín.", 404)
            oid = one(conn, f"""INSERT INTO observations (site_id, observed_at, place, accuracy, category, answers, description)
                VALUES (%s, %s, {POINT}, %s, %s, %s, %s) RETURNING id""",
                      [site["id"], r.observed_at, r.lng, r.lat, r.accuracy, r.category, Jsonb(r.answers), description])["id"]
            conn.execute("INSERT INTO observers (observation_id, name, key_hash) VALUES (%s, %s, %s)", [oid, observer or None, key_hash(r.key)])
            for kind, taken, lng, lat, source, mime, sha in files:
                conn.execute(f"""INSERT INTO photos (observation_id, kind, taken_at, place, place_source, type, sha256)
                    VALUES (%s, %s, %s, {POINT}, %s, %s, %s)""", [oid, kind, taken, lng, lat, source, mime, sha])
    except UniqueViolation:  # the same report arrived twice at the same moment
        return saved_before(conn, r.key)
    background.add_task(support.run_ai, request.app.state.pool, oid)  # after the answer: the report is already saved
    return {"id": oid, "site_id": site["id"], "site_code": site["code"]}


class Withdrawal(Strict):
    key: str
    what: Literal["name", "all"]


@router.post("/observations/{oid}/withdraw", dependencies=[Depends(RateLimit(30, 15))])
def withdraw(oid: int, body: Withdrawal, conn: Db) -> dict:
    """The reporter erases their name or the whole report, without an account, with the key from their device."""
    if not one(conn, "SELECT 1 FROM observers WHERE observation_id = %s AND key_hash = %s", [oid, key_hash(body.key)]):
        raise UserError("A törlési kód nem ehhez a bejelentéshez tartozik.", 403)
    erase(conn, oid, body.what, None, "A bejelentő kérésére.")
    return {}


def erase(conn: Connection, oid: int, what: str, user_id: int | None, reason: str) -> None:
    conn.execute("UPDATE observers SET name = NULL WHERE observation_id = %s", [oid])
    if what == "all":
        for p in rows(conn, "SELECT id FROM photos WHERE observation_id = %s AND erased_at IS NULL", [oid]):
            erase_photo(conn, oid, p["id"])
        conn.execute("UPDATE observations SET withdrawn_at = now(), description = '' WHERE id = %s AND withdrawn_at IS NULL", [oid])
        conn.execute("UPDATE ai_assessments SET result = NULL, error = 'Törölve a bejelentés visszavonásakor.' WHERE observation_id = %s", [oid])
    log(conn, oid, None, user_id, f"erase_{what}", reason)


def erase_photo(conn: Connection, oid: int, photo_id: int) -> None:
    p = one(conn, "UPDATE photos SET erased_at = now() WHERE id = %s AND observation_id = %s AND erased_at IS NULL RETURNING sha256", [photo_id, oid])
    if not p:
        raise UserError("Nincs ilyen kép.", 404)
    # the same picture may belong to another report too
    if not one(conn, "SELECT 1 FROM photos WHERE sha256 = %s AND erased_at IS NULL", [p["sha256"]]):
        photos.delete(p["sha256"])


def log(conn: Connection, oid: int, photo_id: int | None, user_id: int | None, action: str, reason: str) -> None:
    conn.execute("INSERT INTO moderation_log (observation_id, photo_id, user_id, action, reason) VALUES (%s, %s, %s, %s, %s)",
                 [oid, photo_id, user_id, action, reason])


@router.get("/stats")
def stats(conn: Db) -> dict:
    return one(conn, """SELECT count(*) AS observations, count(DISTINCT site_id) AS sites,
        count(*) FILTER (WHERE status = 'verified') AS verified FROM public_observations""")


@router.get("/observations")
def list_public(conn: Db) -> list[dict]:
    # shortcut: the whole list is sent at once, switch to vector tiles (ST_AsMVT) above some 50 000 observations
    return rows(conn, """SELECT id, site_id, site_code, lat, lng, status, sensitive, category, observed_at,
        answers->>'water' AS water, answers->>'memory' AS memory FROM public_observations ORDER BY observed_at, id""")


PHOTO_LIST = """coalesce((SELECT json_agg(json_build_object('id', p.id, 'kind', p.kind, 'taken_at', p.taken_at) ORDER BY p.id)
    FROM photos p WHERE p.observation_id = o.id AND NOT p.hidden AND p.erased_at IS NULL), '[]')"""


@router.get("/sites/{sid}")
def get_site(sid: int, conn: Db) -> dict:
    found = rows(conn, f"SELECT o.*, {PHOTO_LIST} AS photos FROM public_observations o WHERE site_id = %s ORDER BY observed_at DESC, id DESC", [sid])
    if not found:
        raise UserError("Nincs ilyen helyszín.", 404)
    for o in found:
        o["hidden_photos"] = 0 if o["open"] else len(o["photos"])
        o["photos"] = o["photos"] if o["open"] else []
    return {"id": sid, "code": found[0]["site_code"], "observations": found}


@router.get("/photos/{pid}")
def get_photo(pid: int, conn: Db, user: accounts.OptionalUser, original: bool = False) -> FileResponse:
    p = one(conn, """SELECT p.type, p.sha256, p.kind, NOT p.hidden AND EXISTS (SELECT 1 FROM public_observations o WHERE o.id = p.observation_id AND o.open) AS open
        FROM photos p WHERE p.id = %s AND p.erased_at IS NULL""", [pid])
    staff = user and user["role"] in ("expert", "moderator")
    if not p or not (p["open"] or staff) or (original and not (user and user["role"] == "expert")):
        raise UserError("Nincs ilyen kép.", 404)
    headers = {"Cache-Control": "private, no-cache"}
    if original:
        return FileResponse(photos.original(p["sha256"]), media_type=p["type"], headers=headers, filename=f"watermap-{pid}.{p['type'].split('/')[1]}")
    return FileResponse(photos.public_copy(p["sha256"]), media_type="image/jpeg", headers=headers)


@router.get("/export", dependencies=[Depends(RateLimit(30, 15))])
def export(conn: Db, format: Literal["csv", "geojson", "gpkg"] = "csv", verified: bool = False) -> Response:
    data = rows(conn, "SELECT * FROM public_observations WHERE status = 'verified' OR NOT %s ORDER BY id", [verified])
    content, mime = exports.FORMATS[format](exports.table(data))
    return Response(content, media_type=mime, headers={"Content-Disposition": f'attachment; filename="watermap.{format}"'})
