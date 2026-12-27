import json
import re
import sqlite3
from datetime import datetime, timezone

import psycopg
import pytest
from conftest import VERIFY, picture
from fastapi.testclient import TestClient

from app import photos
from app.accounts import NewUser, create_user, reset_password
from app.ai import priority_locations
from app.db import UserError
from app.survey import answers_valid
from app.web import RateLimit


def test_adaptive_answers():
    for good in ({}, {"water": "unknown"}, {"water": "dry", "drying": ["shells", "bed"]}, {"memory": "old", "season": "rain"}):
        assert answers_valid(good, False), good
    assert answers_valid({"change": "same"}, True)
    for bad in (None, [], {"water": "lots"}, {"water": "dry", "extent": "small"}, {"nope": "x"}, {"drying": "shells"}, {"drying": ["none", "bed"]}, {"drying": []},
                {"change": "same"}, {"water": ["dry"]}, {"vegetation": "crops", "tussocks": "yes"}, {"drying": [["bed"]]}):
        assert not answers_valid(bad, False), bad


def test_report_starts_unverified_and_unchecked_content_stays_private(world):
    o = world.submit(observer="Kovács Titkos", photos={"landscape": {"lat": 47.1701, "lng": 20.1901, "taken_at": "2026-05-01T10:00:00Z"}})
    assert re.fullmatch(r"WM-\d{6}", o.site_code)
    page = world.public.get(f"/api/sites/{o.site_id}")
    seen = page.json()["observations"][0]
    assert seen["status"] == "unverified" and seen["photos"] == [] and seen["hidden_photos"] == 1
    assert "holtág" not in page.text and "Titkos" not in page.text
    pid = world.one("SELECT id FROM photos WHERE observation_id = %s", o.id)["id"]
    assert [c.get(f"/api/photos/{pid}").status_code for c in (world.public, world.admin, world.moderator, world.expert)] == [404, 404, 200, 200]
    assert [c.get(f"/api/photos/{pid}?original=true").status_code for c in (world.public, world.moderator, world.expert)] == [404, 404, 200]
    review = world.expert.get(f"/api/expert/observations/{o.id}").json()
    assert review["photos"][0]["place_source"] == "device" and review["observer"] == "Kovács Titkos"
    assert world.decide(o.id, **VERIFY) == 200
    page = world.public.get(f"/api/sites/{o.site_id}").text
    assert "holtág" in page and "Titkos" in page
    assert world.public.get(f"/api/photos/{pid}").status_code == 200


def test_bad_reports_are_refused(world):
    for bad in ({"lat": 48.2, "lng": 16.37}, {"lat": "47"}, {"lat": 1e9}, {"category": "constructor"}, {"observed_at": "2099-01-01T00:00:00Z"}, {"observed_at": "2026-01-01T00:00:00"},
                {"answers": {"water": "x"}}, {"answers": None}, {"licence_accepted": False}, {"key": "short"}, {"photo": b"<script>"}, {"description": "x" * 2001},
                {"lat": 47.9195, "lng": 18.0}):  # the last one is well inside Slovakia
        world.submit(400, **bad)
    world.submit(404, site_id=99999)
    assert world.public.post("/api/observations", content=iter([b"x"])).status_code == 411


def test_original_photo_is_kept_and_the_public_copy_has_no_hidden_data(world):
    raw = picture("blue", exif=True)
    o = world.submit(photo=raw)
    p = world.one("SELECT id, sha256 FROM photos WHERE observation_id = %s", o.id)
    assert world.expert.get(f"/api/photos/{p['id']}?original=true").content == raw and b"TitkosTelefon" in raw
    assert b"Titkos" not in world.expert.get(f"/api/photos/{p['id']}").content


def test_a_resent_report_is_saved_once(world):
    a = world.submit()
    b = world.submit(key=a.key)
    assert (b.id, b.site_code) == (a.id, a.site_code)


def test_people_can_return_to_a_site(world):
    a = world.submit(lat=46.2, lng=18.5, observed_at="2025-04-01T10:00:00Z")
    b = world.submit(lat=46.2, lng=18.5, site_id=a.site_id, answers={"change": "drier", "water": "dry"})
    assert b.site_code == a.site_code
    assert [o["id"] for o in world.public.get(f"/api/sites/{a.site_id}").json()["observations"]] == [b.id, a.id]


def test_sensitive_site_never_shows_its_place(world):
    o = world.submit(lat=46.6123, lng=19.4321, category="biodiversity", description="Fészek a titkos fánál.", observer="Titkos Név")
    world.decide(o.id, **VERIFY)
    pid = world.one("SELECT id FROM photos WHERE observation_id = %s", o.id)["id"]
    paths = ("/api/observations", f"/api/sites/{o.site_id}", "/api/export", "/api/export?format=geojson")
    leaks = lambda: any(re.search(r"46\.612|19\.432|itkos", world.public.get(p).text) for p in paths)
    assert not leaks()
    gpkg = world.public.get("/api/export?format=gpkg").content
    assert "titkos".encode() not in gpkg
    seen = world.public.get(f"/api/sites/{o.site_id}").json()["observations"][0]
    assert (round(seen["lat"], 4), round(seen["lng"], 4)) == (46.65, 19.45)
    assert world.public.get(f"/api/photos/{pid}").status_code == 404
    # another report at the same site must not give it away
    world.submit(lat=46.6123, lng=19.4321, site_id=o.site_id, answers={})
    assert not leaks()
    # moderators do not get the place either
    assert not re.search(r"46\.612|19\.432", world.moderator.get(f"/api/expert/observations/{o.id}").text)
    opening = {"kind": "sensitivity", "verdict": "public", "confirmed": True, "reasoning": "Gyakori faj, nem érzékeny."}
    assert [world.decide(o.id, c, **opening) for c in (world.public, world.admin, world.moderator, world.expert)] == [401, 403, 403, 200]
    assert leaks() and world.public.get(f"/api/photos/{pid}").status_code == 200


def test_four_states_and_only_a_signed_in_expert_decides(world):
    o = world.submit()
    assert [world.decide(o.id, c, **VERIFY) for c in (world.public, world.admin, world.moderator)] == [401, 403, 403]
    for missing in ({"confirmed": False}, {"hydrology": ""}, {"ecology": ""}, {"habitat": ""}, {"condition": ""}, {"habitat": "x"}, {"reasoning": ""}, {"verdict": "nope"}):
        assert world.decide(o.id, **{**VERIFY, **missing}) == 400, missing
    assert world.status(o.id) == "unverified"
    assert world.decide(o.id, kind="observation", verdict="in_review") == 200
    assert world.status(o.id) == "in_review"
    check = {"kind": "observation", "verdict": "field_check", "confirmed": True, "reasoning": "A képből nem dönthető el."}
    assert world.decide(o.id, **check) == 400  # it must say what to look at
    assert world.decide(o.id, **check, field_task="Vízmélység mérése a meder közepén.") == 200
    assert world.status(o.id) == "field_check"
    assert "Vízmélység" not in world.public.get(f"/api/sites/{o.site_id}").text
    assert world.decide(o.id, **VERIFY) == 200
    seen = world.public.get(f"/api/sites/{o.site_id}").json()["observations"][0]
    assert (seen["status"], seen["habitat"], seen["condition"]) == ("verified", "reedbed", "moderate")
    history = world.expert.get(f"/api/expert/observations/{o.id}").json()["history"]
    assert [d["verdict"] for d in history] == ["verified", "field_check", "in_review"]


def test_verification_does_not_approve_an_intervention(world):
    o = world.submit()
    plan = {**VERIFY, "kind": "intervention", "verdict": "approved", "proposal": "Fenékküszöb vizsgálata a holtág végén."}
    assert world.decide(o.id, **plan) == 400
    world.decide(o.id, **VERIFY)
    assert world.rows("SELECT 1 FROM decisions WHERE observation_id = %s AND kind = 'intervention'", o.id) == []
    assert world.decide(o.id, **plan) == 200
    world.decide(o.id, kind="observation", verdict="rejected", confirmed=True, reasoning="Tévedés volt az azonosítás.")
    assert world.public.get(f"/api/sites/{o.site_id}").status_code == 404


def test_the_database_itself_protects_decisions_and_originals(world):
    o = world.submit()
    insert = """INSERT INTO decisions (observation_id, expert_id, kind, verdict, reasoning, hydrology, ecology, habitat, condition)
        VALUES (%s, %s, 'observation', 'verified', 'x', 'x', 'x', 'fen', 'good')"""
    for who in ("admin", "moderator"):
        with pytest.raises(psycopg.Error, match="only an active human expert"):
            world.db.execute(insert, [o.id, world.ids[who]])
    world.decide(o.id, kind="observation", verdict="in_review")
    pid = world.one("SELECT id FROM photos WHERE observation_id = %s", o.id)["id"]
    for sql in ("UPDATE decisions SET verdict = 'rejected'", "DELETE FROM decisions", "TRUNCATE decisions CASCADE", "DELETE FROM moderation_log", "DELETE FROM observations",
                "UPDATE observations SET description = 'x'", "UPDATE observations SET description = ''", "UPDATE observations SET category = 'former'",
                "UPDATE observations SET place = ST_MakePoint(19, 47)", f"UPDATE photos SET sha256 = 'x' WHERE id = {pid}", "DELETE FROM photos",
                "UPDATE ai_assessments SET result = NULL", "DELETE FROM ai_assessments"):
        with pytest.raises(psycopg.Error, match="cannot be changed"):
            world.db.execute(sql)
    with pytest.raises(psycopg.errors.CheckViolation):
        world.db.execute("INSERT INTO ai_assessments (observation_id, module, source, label) VALUES (%s, 'x', 'x', 'final')", [o.id])


def test_reporter_can_erase_name_or_everything(world):
    o = world.submit(observer="Nagy Név", photo=picture("red"))
    url = f"/api/observations/{o.id}/withdraw"
    assert world.public.post(url, json={"key": "wrong", "what": "all"}).status_code == 403
    assert world.public.post(url, json={"key": o.key, "what": "name"}).status_code == 200
    assert world.expert.get(f"/api/expert/observations/{o.id}").json()["observer"] is None
    sha = world.one("SELECT sha256 FROM photos WHERE observation_id = %s", o.id)["sha256"]
    assert photos.original(sha).exists()
    for _ in range(2):  # asking twice does no harm
        assert world.public.post(url, json={"key": o.key, "what": "all"}).status_code == 200
    assert not photos.original(sha).exists() and not photos.public_copy(sha).exists()
    assert world.one("SELECT description, category FROM observations WHERE id = %s", o.id) == {"description": "", "category": "drying"}
    assert world.rows("SELECT 1 FROM ai_assessments WHERE observation_id = %s AND result IS NOT NULL", o.id) == []
    assert world.public.get(f"/api/sites/{o.site_id}").status_code == 404
    assert world.decide(o.id, **VERIFY) == 404


def test_an_erased_photo_stays_for_other_reports_that_use_it(world):
    raw = picture("orange")
    a, b = world.submit(photo=raw), world.submit(photo=raw)
    world.public.post(f"/api/observations/{a.id}/withdraw", json={"key": a.key, "what": "all"})
    assert photos.original(world.one("SELECT sha256 FROM photos WHERE observation_id = %s", b.id)["sha256"]).exists()


def test_moderation_hides_without_changing_the_status(world):
    o = world.submit(photo=picture("pink"))
    world.decide(o.id, **VERIFY)
    pid = world.one("SELECT id FROM photos WHERE observation_id = %s", o.id)["id"]
    act = lambda client=world.moderator, **m: client.post(f"/api/expert/observations/{o.id}/moderation", json={"reason": "Felismerhető ember.", **m}).status_code
    assert act(world.public, action="hide") == 401 and act(world.admin, action="hide") == 403
    assert act(action="hide_photo", photo_id=pid) == 200 and act(action="hide_photo", photo_id=999999) == 404
    assert world.public.get(f"/api/photos/{pid}").status_code == 404
    assert world.public.get(f"/api/sites/{o.site_id}").json()["observations"][0]["photos"] == []
    assert act(action="hide") == 200
    assert world.public.get(f"/api/sites/{o.site_id}").status_code == 404
    assert act(action="show") == 200 and act(action="show_photo", photo_id=pid) == 200
    assert world.status(o.id) == "verified" and world.public.get(f"/api/photos/{pid}").status_code == 200
    assert act(action="erase_photo", photo_id=pid) == 200 and act(action="erase_photo", photo_id=pid) == 404
    assert [m["action"] for m in world.expert.get(f"/api/expert/observations/{o.id}").json()["moderation"]] == ["erase_photo", "show_photo", "show", "hide", "hide_photo"]


def test_hydrology_sources(world):
    o = world.submit()
    url, record = f"/api/expert/sites/{o.site_id}/hydrology", {"title": "Tisza vízállás", "source": "OVF", "url": "https://www.hydroinfo.hu/", "measured_on": "2026-05-01"}
    assert world.moderator.post(url, json=record).status_code == 403
    assert world.expert.post(url, json={**record, "url": "javascript:alert(1)"}).status_code == 400
    assert world.expert.post(url, json=record).status_code == 200
    assert world.expert.get(f"/api/expert/observations/{o.id}").json()["hydrology"][0]["added_by_name"] == "Teszt expert"


def test_local_suggestions_and_expert_review_of_them(world):
    a, b = world.submit(lat=46.5, lng=19.5, photo=picture("navy")), world.submit(lat=46.5003, lng=19.5)
    duplicate = next(x for x in world.expert.get(f"/api/expert/observations/{b.id}").json()["assessments"] if x["module"] == "duplicates")
    assert duplicate["label"] == "preliminary_recommendation"
    assert next(i for i in duplicate["result"]["items"] if i["detail"].startswith("33 méterre"))["observation_id"] == a.id
    assert world.decide(b.id, kind="ai_review", verdict="corrected", assessment_id=duplicate["id"], confirmed=True, reasoning="Két külön gödörről van szó.") == 200
    assert world.decide(a.id, kind="ai_review", verdict="corrected", assessment_id=duplicate["id"], confirmed=True, reasoning="Két külön gödörről van szó.") == 404
    assert world.status(b.id) == "unverified"  # reviewing a suggestion verifies nothing


def test_a_broken_ai_service_never_blocks_people(world):
    cloud = ["photo", "habitat", "summary", "retention"]
    assert world.expert.post("/api/admin/ai", json={"photo": True}).status_code == 403
    assert world.admin.post("/api/admin/ai", json={**dict.fromkeys(cloud, True), "quality": False, "duplicates": False}).status_code == 200
    try:
        o = world.submit(lat=47.12345, lng=20.54321, observer="Titkos Név")
        stored = lambda: world.rows("SELECT module, result, error FROM ai_assessments WHERE observation_id = %s ORDER BY id", o.id)
        assert len(stored()) == 4 and all(r["error"] and not r["result"] for r in stored())
        assert world.decide(o.id, **VERIFY) == 200
        answer = {"summary": "s", "items": [{"category": "existing", "title": "t", "detail": "d"}], "missing": ["talajadat"], "limitations": ["csak kép"], "confidence": "low"}
        world.fake.status, world.fake.answer, world.fake.seen = 200, answer, ""
        world.expert.post(f"/api/expert/observations/{o.id}/ai")
        assert sorted(r["module"] for r in stored()[4:] if r["result"]) == sorted(cloud)
        assert not re.search(r"47\.123|20\.543|Titkos", json.dumps(json.loads("[" + world.fake.seen.replace("}{", "},{") + "]"), ensure_ascii=False))
        world.fake.answer = {**answer, "limitations": []}
        world.expert.post(f"/api/expert/observations/{o.id}/ai")
        assert all(r["error"] for r in stored()[8:])  # an answer without limitations is discarded
    finally:
        world.admin.post("/api/admin/ai", json={**dict.fromkeys(cloud, False), "quality": True, "duplicates": True})


def test_priority_states_its_uncertainty(world):
    o = lambda i, area, month, water: {"id": i, "site_code": f"WM-{i}", "area": area, "observed_at": datetime(2026, month, 1, tzinfo=timezone.utc), "category": "former", "answers": {"water": water}, "status": "unverified"}
    p = priority_locations([o(1, 0, 3, "open"), o(2, 0, 8, "dry"), o(3, 1, 8, "open")])
    assert len(p["items"]) == 1 and "2 bejelentésből 0" in p["items"][0]["uncertainty"] and p["limitations"]
    assert world.expert.get("/api/expert/priority").json()["items"]


def test_exports(world, tmp_path):
    o = world.submit(description='=HYPERLINK("http://x")', lat=47.3, lng=19.1)
    world.decide(o.id, **VERIFY)
    csv = world.public.get("/api/export").text
    assert '"\'=HYPERLINK(""http://x"")"' in csv and re.search(r"unverified,no,", csv) and ",rejected," not in csv
    geo = world.public.get("/api/export?format=geojson&verified=true").json()
    assert geo["features"] and all(f["properties"]["expert_verified"] == "yes" for f in geo["features"])
    file = tmp_path / "x.gpkg"
    file.write_bytes(world.public.get("/api/export?format=gpkg").content)
    db = sqlite3.connect(file)
    assert db.execute("PRAGMA application_id").fetchone()[0] == 0x47504B47 and db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    assert db.execute("SELECT count(*) FROM observations").fetchone()[0] == world.public.get("/api/stats").json()["observations"]
    assert world.public.get("/api/export?format=exe").status_code == 400


def test_the_schema_is_ready_for_species(world):
    o = world.submit(lat=46.8, lng=19.2)
    taxon = world.one("INSERT INTO taxa (scientific_name, sensitive) VALUES ('Teszt faj', true) RETURNING id")["id"]
    record = world.one("INSERT INTO species_records (observation_id, taxon_id) VALUES (%s, %s) RETURNING id", o.id, taxon)["id"]
    assert world.public.get(f"/api/sites/{o.site_id}").json()["observations"][0]["sensitive"]  # a sensitive species hides its site
    with pytest.raises(psycopg.errors.CheckViolation):  # an expert identification needs a person
        world.db.execute("INSERT INTO identifications (species_record_id, taxon_id, level) VALUES (%s, %s, 'expert')", [record, taxon])


def test_rate_limit(monkeypatch):
    monkeypatch.undo()
    request = type("R", (), {"headers": {}, "client": type("C", (), {"host": "1.2.3.4"})})
    limit = RateLimit(2, 1)
    limit(request), limit(request)
    with pytest.raises(Exception, match="Túl sok"):
        limit(request)


def test_queue_filters_and_hides_the_place_from_moderators(world):
    o = world.submit(category="channel", description="Egyedi 100%_os zsilip")
    get = lambda client, **params: client.get("/api/expert/queue", params=params).json()
    for q in ("EGYEDI", "100%_os", o.site_code, f"#{o.id}"):
        assert o.id in [x["id"] for x in get(world.expert, q=q)["items"]], q
    found = get(world.expert, q="egyedi", category="channel", status="unverified")
    assert [x["id"] for x in found["items"]] == [o.id] and round(found["items"][0]["lat"], 2) == 47.17
    assert get(world.expert, q="egyedi", category="drying")["items"] == get(world.expert, q="egyedi", status="verified")["items"] == []
    assert found["counts"]["unverified"] >= 1  # of everything, not only of what was found
    assert get(world.moderator, q="egyedi")["items"][0]["lat"] is None
    assert world.admin.get("/api/expert/queue").status_code == 403


def test_phone_apps_may_use_the_public_api_only_without_signing_in(world):
    allowed = lambda origin: world.public.get("/api/observations", headers={"origin": origin}).headers
    assert allowed("capacitor://localhost")["access-control-allow-origin"] == "capacitor://localhost"
    assert "access-control-allow-credentials" not in allowed("https://localhost")
    assert "access-control-allow-origin" not in allowed("https://example.com")


def test_forged_and_unknown_requests(world):
    form = world.expert.post("/api/expert/observations/1/decisions", content=json.dumps(VERIFY), headers={"content-type": "text/plain"})
    assert form.status_code == 400
    assert world.public.get("/api/nope").status_code == 404
    assert world.public.get("/api/expert/queue").status_code == 401
    cookie = world.public.post("/api/login", json={"username": "x", "password": "y"})
    assert cookie.status_code == 401 and "set-cookie" not in cookie.headers


def test_new_password_replaces_the_old_one_and_ends_the_session(world):
    user = create_user(world.db, NewUser(username="felejt", name="Feledékeny Szakértő", role="expert"))
    client = TestClient(world.app)
    login = lambda password: client.post("/api/login", json={"username": "felejt", "password": password}).status_code
    assert login(user["password"]) == 200
    fresh = reset_password(world.db, "Felejt ")["password"]
    assert client.get("/api/me").json() is None
    assert login(user["password"]) == 401 and login(fresh) == 200
    with pytest.raises(UserError):
        reset_password(world.db, "nincs")


def test_disabling_an_expert_ends_the_session(world):
    o = world.submit()
    assert world.admin.post(f"/api/admin/users/{world.ids['expert']}", json={"active": False}).status_code == 200
    assert world.decide(o.id, **VERIFY) == 401
    world.admin.post(f"/api/admin/users/{world.ids['expert']}", json={"active": True})
