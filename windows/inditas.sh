#!/usr/bin/env bash
# Sets up and starts WaterMap on one computer. Made for Ubuntu 24.04, also inside Windows (WSL), on Intel and ARM. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
APP=/opt/watermap DATA=/var/lib/watermap URL=http://localhost:8000
[ "$(id -u)" = 0 ] || exec sudo bash windows/inditas.sh
[ -d frontend/out ] || { echo "Hiányzik a frontend/out mappa. Futtasd: cd frontend && npm ci && npm run build"; exit 1; }

PACKAGES="postgresql postgresql-16-postgis-3 python3-venv curl"
if ! dpkg -s $PACKAGES >/dev/null 2>&1; then
  echo "Az első indítás néhány percig tart, internet kell hozzá."
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq $PACKAGES
fi
id watermap >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --create-home watermap

# the program is copied to the Linux side, the data stays in the database and in $DATA
mkdir -p "$APP/backend" "$APP/frontend"
rm -rf "$APP/backend/app" "$APP/frontend/out"
cp -r backend/app backend/pyproject.toml backend/uv.lock "$APP/backend/"
cp -r frontend/out "$APP/frontend/"
chmod -R a+rX "$APP"
[ -x "$APP/tools/bin/uv" ] || { python3 -m venv "$APP/tools"; "$APP/tools/bin/pip" install -q uv; }
(cd "$APP/backend" && "$APP/tools/bin/uv" sync -q --frozen --no-dev --python /usr/bin/python3)

service postgresql start >/dev/null 2>&1 || true # checked below
for _ in $(seq 60); do runuser -u postgres -- pg_isready -q && break; sleep 1; done
runuser -u postgres -- pg_isready -q || { echo "Az adatbázis nem indult el:"; pg_lsclusters; tail -n 20 /var/log/postgresql/*.log; exit 1; }
sql() { (cd / && runuser -u postgres -- psql -qtAX "$@"); }
[ "$(sql -c "SELECT 1 FROM pg_roles WHERE rolname = 'watermap'")" ] || sql -c "CREATE ROLE watermap LOGIN"
[ "$(sql -c "SELECT 1 FROM pg_database WHERE datname = 'watermap'")" ] || sql -c "CREATE DATABASE watermap OWNER watermap TEMPLATE template0 ENCODING 'UTF8' LOCALE 'C.UTF-8'"
sql -d watermap -c "SET client_min_messages = warning" -c "CREATE EXTENSION IF NOT EXISTS postgis"

# Ubuntu gives the database another port when 5432 is taken, for example by a second WSL system
DATABASE_URL="postgresql:///watermap?port=$(sql -c "SHOW port")"
run() { (cd "$APP/backend" && runuser -u watermap -- env DATABASE_URL="$DATABASE_URL" PHOTO_DIR="$DATA/photos" "$@"); }
cat > "$APP/uj-fiok" <<END
#!/bin/sh
cd "$APP/backend" && exec runuser -u watermap -- env DATABASE_URL="$DATABASE_URL" .venv/bin/python -m app.add_user "\$@"
END
chmod 755 "$APP/uj-fiok"
if [ -z "$(sql -d watermap -c "SELECT to_regclass('public.users')")" ] || [ "$(sql -d watermap -c "SELECT count(*) FROM users")" = 0 ]; then
  echo; echo "=== ÍRD FEL: belépési adatok, csak most láthatók ==="
  "$APP/uj-fiok" szakerto "Első szakértő" expert
  "$APP/uj-fiok" admin "Adminisztrátor" admin
  echo "===================================================="
fi

echo; echo "WaterMap: $URL    Szakértői felület: $URL/szakertoi/"
echo "Leállítás: Ctrl+C, vagy zárd be ezt az ablakot. Az adatok megmaradnak."
if [ -x /mnt/c/Windows/System32/cmd.exe ]; then
  (until curl -sf -o /dev/null "$URL/api/stats"; do sleep 1; done; cd /mnt/c && Windows/System32/cmd.exe /c start "$URL/szakertoi/") &
fi
run .venv/bin/uvicorn app.main:app --port 8000 --no-proxy-headers --no-server-header --log-level warning
