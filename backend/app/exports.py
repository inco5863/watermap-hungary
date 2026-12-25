"""CSV, GeoJSON and GeoPackage files made from the public view, so they can never hold more than the public pages show."""
import csv
import io
import json
import sqlite3
import struct
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from .survey import QUESTIONS

DISCLAIMER = "A nem ellenőrzött megfigyelések nem tudományosan igazolt adatok."
FIELDS = ["id", "site_code", "status", "expert_verified", "observed_at", "created_at", "location_precision", "accuracy", "category", "reported_category",
          *(q["id"] for q in QUESTIONS), "habitat", "condition", "description", "decided_at", "reasoning", "hydrology", "ecology", "licence", "notice"]


def table(observations: list[dict]) -> list[dict]:
    result = []
    for o in observations:
        verified = o["status"] == "verified"
        answers = {q["id"]: ";".join(v) if isinstance(v := o["answers"].get(q["id"]), list) else v for q in QUESTIONS}
        row = {**o, **answers, "expert_verified": "yes" if verified else "no", "notice": "" if verified else DISCLAIMER,
               "location_precision": "10 km" if o["sensitive"] else "exact"}
        result.append({"lat": o["lat"], "lng": o["lng"], **{f: row[f].astimezone(timezone.utc).isoformat() if isinstance(row[f], datetime) else row[f] for f in FIELDS}})
    return result


def to_csv(data: list[dict]) -> tuple[bytes, str]:
    out = io.StringIO()
    writer = csv.DictWriter(out, ["lat", "lng", *FIELDS])
    writer.writeheader()
    # a leading apostrophe stops spreadsheets running a visitor's text as a formula
    writer.writerows({k: "'" + v if isinstance(v, str) and v[:1] in tuple("=+-@\t\r") else v for k, v in row.items()} for row in data)
    return ("\ufeff" + out.getvalue()).encode(), "text/csv; charset=utf-8"


def to_geojson(data: list[dict]) -> tuple[bytes, str]:
    features = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [r["lng"], r["lat"]]}, "properties": {f: r[f] for f in FIELDS}} for r in data]
    return json.dumps({"type": "FeatureCollection", "notice": DISCLAIMER, "features": features}, ensure_ascii=False).encode(), "application/geo+json"


def to_gpkg(data: list[dict]) -> tuple[bytes, str]:
    """A GeoPackage is an SQLite file with a few fixed tables (OGC 12-128r19), so no GIS library is needed to write one."""
    types = {"id": "INTEGER", "accuracy": "REAL", **{f: "DATETIME" for f in ("observed_at", "created_at", "decided_at")}}
    wgs84 = ('GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],'
             'PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]]')
    stamp = lambda v: v and datetime.fromisoformat(v).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "watermap.gpkg"
        db = sqlite3.connect(path)
        db.executescript(f"""
            PRAGMA application_id = 0x47504B47; PRAGMA user_version = 10300;
            CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT NOT NULL, srs_id INTEGER PRIMARY KEY, organization TEXT NOT NULL,
              organization_coordsys_id INTEGER NOT NULL, definition TEXT NOT NULL, description TEXT);
            CREATE TABLE gpkg_contents (table_name TEXT NOT NULL PRIMARY KEY, data_type TEXT NOT NULL, identifier TEXT UNIQUE, description TEXT DEFAULT '',
              last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), min_x DOUBLE, min_y DOUBLE, max_x DOUBLE, max_y DOUBLE,
              srs_id INTEGER REFERENCES gpkg_spatial_ref_sys(srs_id));
            CREATE TABLE gpkg_geometry_columns (table_name TEXT NOT NULL UNIQUE REFERENCES gpkg_contents(table_name), column_name TEXT NOT NULL,
              geometry_type_name TEXT NOT NULL, srs_id INTEGER NOT NULL REFERENCES gpkg_spatial_ref_sys(srs_id), z TINYINT NOT NULL, m TINYINT NOT NULL,
              PRIMARY KEY (table_name, column_name));
            CREATE TABLE observations (fid INTEGER PRIMARY KEY, geom POINT NOT NULL, {", ".join(f'"{f}" {types.get(f, "TEXT")}' for f in FIELDS)});""")
        db.executemany("INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?, ?, ?, ?)", [
            ("Undefined Cartesian", -1, "NONE", -1, "undefined", None), ("Undefined geographic", 0, "NONE", 0, "undefined", None),
            ("WGS 84", 4326, "EPSG", 4326, wgs84, None)])
        x, y = [r["lng"] for r in data] or [None], [r["lat"] for r in data] or [None]
        db.execute("INSERT INTO gpkg_contents (table_name, data_type, identifier, description, min_x, min_y, max_x, max_y, srs_id) VALUES ('observations', 'features', 'WaterMap Hungary', ?, ?, ?, ?, ?, 4326)",
                   [DISCLAIMER, min(x), min(y), max(x), max(y)])
        db.execute("INSERT INTO gpkg_geometry_columns VALUES ('observations', 'geom', 'POINT', 4326, 0, 0)")
        db.executemany(f"INSERT INTO observations VALUES (NULL, {', '.join('?' * (len(FIELDS) + 1))})", [
            # header: magic, version 0, little endian without envelope, srs; then the point as WKB
            [struct.pack("<2sBBi", b"GP", 0, 1, 4326) + struct.pack("<BIdd", 1, 1, r["lng"], r["lat"]),
             *(stamp(r[f]) if types.get(f) == "DATETIME" else r[f] for f in FIELDS)] for r in data])
        db.commit()
        db.close()
        return path.read_bytes(), "application/geopackage+sqlite3"


FORMATS = {"csv": to_csv, "geojson": to_geojson, "gpkg": to_gpkg}
