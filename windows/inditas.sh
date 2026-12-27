#!/usr/bin/env bash
# Sets up and starts WaterMap on one computer. Made for Ubuntu 24.04, also inside Windows (WSL), on Intel and ARM. Safe to run again.
# With "uj-jelszo" the accounts szakerto and admin get new passwords.
set -euo pipefail
cd "$(dirname "$0")/.."
APP=/opt/watermap DATA=/var/lib/watermap
[ "$(id -u)" = 0 ] || exec sudo bash windows/inditas.sh "$@"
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

# an earlier copy left running would keep the address and the old program
if pkill -u watermap -f "uvicorn app.main:app"; then sleep 3; pkill -9 -u watermap -f "uvicorn app.main:app" || true; fi
# The browser runs on the Windows side, where another program may answer on the same address, so ask from there too.
web() { local c="$1"; shift; "$c" -s -m 5 --noproxy "*" -H "Content-Type: application/json" "$@"; }
CURLS=(curl); [ ! -x /mnt/c/Windows/System32/curl.exe ] || CURLS+=(/mnt/c/Windows/System32/curl.exe)
taken() {
  local c code
  for c in "${CURLS[@]}"; do
    code=0; web "$c" "http://localhost:$1/" >/dev/null || code=$?
    [ $code = 7 ] || [ $code = 28 ] || return 0 # 7 and 28: nobody answers
  done
  return 1
}
for PORT in 8000 8010 8020 8030 8040 0; do taken $PORT || break; echo "A $PORT-es címet már egy másik program használja."; done
[ $PORT != 0 ] || { echo "Nincs szabad cím. Zárd be a többi WaterMap-ablakot, és próbáld újra."; exit 1; }
URL=http://localhost:$PORT

LOGINS=()
account() { # name, full name, role
  local shown
  if [ -n "$(sql -d watermap -c "SELECT to_regclass('public.users')")" ] && [ "$(sql -d watermap -c "SELECT 1 FROM users WHERE username = '$1'")" ]; then
    [ "$RESET" = uj-jelszo ] || return 0
    shown=$("$APP/uj-fiok" "$1")
  else
    shown=$("$APP/uj-fiok" "$@")
  fi
  LOGINS+=("{\"username\":\"$1\",\"password\":\"$(sed -n 's/^Password: //p' <<<"$shown")\"}")
  printf '%s\n' "" "Felhasználónév: $1" "Jelszó:         $(sed -n 's/^Password: //p' <<<"$shown")"
}
RESET="${1:-}"
echo
account szakerto "Első szakértő" expert
account admin "Adminisztrátor" admin
[ ${#LOGINS[@]} = 0 ] || printf '%s\n' "" "ÍRD FEL a fenti jelszavakat, csak most láthatók. Mindkét fiókkal ugyanazon az oldalon kell belépni."

opened() { # runs beside the server: waits for it, tries the new passwords the way the browser will, opens the page
  local c="${CURLS[-1]}" login
  for _ in $(seq 60); do curl -sf --noproxy "*" -o /dev/null "$URL/api/stats" && break; sleep 1; done
  for login in "${LOGINS[@]}"; do
    web "$c" -f -d @- "$URL/api/login" <<<"$login" >/dev/null || { echo "HIBA: az új jelszóval nem sikerült a próbabelépés ($URL). Küldj erről az ablakról képernyőképet, a jelszavakat takard ki."; return; }
  done
  [ ${#LOGINS[@]} = 0 ] || echo "Próbabelépés az új jelszavakkal: sikerült."
  if [ -x /mnt/c/Windows/System32/cmd.exe ]; then cd /mnt/c && Windows/System32/cmd.exe /c start "$URL/szakertoi/"; fi
}
echo; echo "Szakértői felület: $URL/szakertoi/    Térkép: $URL"
echo "Leállítás: Ctrl+C, vagy zárd be ezt az ablakot. Az adatok megmaradnak."
opened &
run .venv/bin/uvicorn app.main:app --port $PORT --no-proxy-headers --no-server-header --log-level warning
