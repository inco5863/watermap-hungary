# WaterMap Hungary

> **In English:** an open-source citizen science platform for mapping Hungary's wetlands and natural water retention. Citizens observe, AI only drafts preliminary suggestions, experts verify, people decide. The app works fully without AI, and nothing becomes "expert verified" without a recorded human decision. Next.js, FastAPI, PostgreSQL + PostGIS. Status: working MVP, not yet in public use. Licence: AGPL-3.0.

Országos közösségi térkép a vizes élőhelyekről. A lakosság megfigyel, az AI segít, a szakértő ellenőriz, az ember dönt.

| Rész | Technológia | Hely |
|---|---|---|
| Felület, telepíthető webalkalmazás (PWA) | Next.js, TypeScript, Tailwind CSS, MapLibre GL JS | `frontend/` |
| Szerver és API | Python, FastAPI | `backend/app/` |
| Adatbázis | PostgreSQL, PostGIS | `backend/app/migrations/` |
| Android- és iOS-alkalmazás | Capacitor, ugyanabból a felületből | `mobile/` |

A Next.js statikus oldalakat készít, ezeket és az API-t is a FastAPI szolgálja ki egy címről.

## Bemutató kitalált adatokkal

A valódi felület szerver és adatbázis nélkül, egyetlen HTML-fájlban. Minden megfigyelés, név és kép kitalált, a beküldött adat a böngészőben marad. A szakértői oldalon kijelentkezés után a `moderator` és az `admin` névvel a másik két szerepkör is megnézhető, bármilyen jelszóval.

```sh
cd frontend && npm ci && npm run demo        # demo-out/index.html
```

A nyilvános GitHub-tárolóból ingyen közzétehető: Settings, Pages, Source legyen **GitHub Actions**, majd Actions, **Demo**, Run workflow. Ezután a `main` ág minden módosítása frissíti.

## Indítás Windows gépen (Intel és ARM)

PostgreSQL-t nem kell telepítened. Windowsra nincs ARM-es PostGIS, ezért az adatbázis és a szerver a Windows beépített Linux-alrendszerében (WSL) fut, ahol van.

1. Csomagold ki a zip fájlt, például a Dokumentumok mappába. A GitHubról letöltött forráskódban nincs benne a kész felület, ahhoz előbb futtasd ezt: `cd frontend && npm ci && npm run build` (Node 22 kell hozzá).
2. Kattints duplán a `windows\WaterMap-inditas.cmd` fájlra. Ha a Windows figyelmeztet, válaszd a **További információ**, majd a **Futtatás mindenképpen** lehetőséget.
3. Az első alkalommal települ az Ubuntu, ehhez engedélyt és újraindítást kérhet a gép. Újraindítás után kattints ismét a fájlra.
4. Írd fel a kiírt két jelszót, csak egyszer látszanak. A böngészőben megnyílik a szakértői felület.

Leállítás: zárd be a fekete ablakot. Az adatok megmaradnak. Ez a gép saját próbapéldánya, más eszközről nem érhető el.

Ha elveszett a jelszó, zárd be a fekete ablakot, és kattints duplán a `windows\Uj-jelszavak.cmd` fájlra. A `szakerto` és az `admin` fiók új jelszót kap, és a WaterMap elindul. Az adatok megmaradnak.

Ha a 8000-es címet már más program használja, az indító másikat választ. Mindig az ablakban kiírt címet nyisd meg.

## Indítás Dockerrel

```sh
cp .env.example .env     # írj be egy DB_PASSWORD értéket
docker compose up -d --build
docker compose exec app python -m app.add_user admin "Teljes Név" admin
```

Az alkalmazás a http://localhost:8000 címen fut. A jelszót az utolsó parancs egyszer írja ki. Új jelszó meglévő fiókhoz: `docker compose exec app python -m app.add_user admin`. A szakértői belépés a `/szakertoi/` oldalon van, további fiókokat ott hozhat létre az adminisztrátor.

Éles üzemben HTTPS kell, mert a böngésző csak így ad helyadatot és így telepíthető az alkalmazás. Tegyél elé fordított proxyt (például Caddy), amely az `X-Forwarded-For` fejlécbe a látogató címét írja, és állítsd be: `BEHIND_PROXY=1`.

## Fejlesztés

Kell hozzá Node 22, [uv](https://docs.astral.sh/uv/) és egy PostgreSQL adatbázis PostGIS-szel.

```sh
export DATABASE_URL=postgresql://felhasznalo:jelszo@localhost:5432/watermap
(cd backend && uv run uvicorn app.main:app --port 8000 --no-proxy-headers)
(cd frontend && npm ci && npm run dev)       # http://localhost:3000, az /api a 8000-es portra megy
```

A `frontend/out` mappa a kész felület, `npm run build` készíti, és nem kerül a Git-tárolóba.

Tesztek:

```sh
(cd backend && uv run pytest)                # külön adatbázist használ a DATABASE_URL szerverén
(cd frontend && npm test && npm run typecheck)
```

A táblákat az alkalmazás induláskor hozza létre. Módosításhoz új, sorszámozott fájl kell a `migrations/` mappába, a régit ne írd át.

## Telefonos alkalmazás

**Telepítés áruház nélkül, a webcímről (PWA).** Ha a szerver HTTPS-címen elérhető, Androidon a Chrome menüjében **Alkalmazás telepítése**, iPhone-on a Safari **Megosztás** menüjében **Főképernyőhöz adás**. Számítógépen az Edge és a Chrome ugyanígy külön ablakos programként telepíti a szakértői felületet.

**Android- és iOS-csomag (`mobile/`).** Ugyanaz a felület, a telefonba csomagolva. A szerver címe a csomagba kerül, ezért előbb legyen nyilvános HTTPS-címe.

1. A GitHub-tárolóban: Settings, Secrets and variables, Actions, Variables. Vedd fel a `WATERMAP_URL` változót, például `https://watermap.pelda.hu`.
2. Actions, **Phone apps**, Run workflow. Az elkészült `watermap-android` csomagban lévő APK telefonra másolva telepíthető próbához.
3. Az iOS-feladat csak azt ellenőrzi, hogy a program lefordul. iPhone-ra telepítéshez és az App Store-hoz Apple Developer-tagság és Mac kell: `mobile/ios/App/App.xcodeproj`, Xcode 27.

Saját gépen (Node 24, Android Studio): `cd frontend && NEXT_PUBLIC_SERVER=https://… npm run build`, majd `cd ../mobile && npm ci && npx cap sync && npx cap open android`. Utána a webes felülethez futtasd újra az `npm run build` parancsot a változó nélkül.

A `hu.watermaphungary.app` azonosító az első áruházi megjelenés után nem változtatható, előtte írd át, ha mást szeretnél. Az áruházba aláírt kiadás kell, az aláírókulcs soha ne kerüljön a tárolóba.

## Szerepkörök

- **Szakértő** (`expert`): táblázatban és térképen látja a beérkező adatokat, ellenőriz, élőhelytípust és ökológiai állapotot ad meg, terepi vizsgálatot kér, moderál.
- **Moderátor** (`moderator`): csak elrejt vagy töröl. Koordinátát nem lát, szakmai döntést nem hozhat.
- **Adminisztrátor** (`admin`): fiókokat és AI-modulokat kezel, szakmai döntést nem hozhat.

## Amit az adatbázis is kikényszerít

- Ellenőrzött állapot csak aktív szakértő rögzített, indokolt döntéséből jöhet létre.
- A döntések, a moderálási napló és az eredeti megfigyelés nem írhatók át. Kivétel a bejelentő kérésére vagy moderálásból végzett törlés: ekkor a név, a leírás és a képek végleg törlődnek.
- A nyilvános oldalak és az exportok csak a `public_observations` nézetből olvasnak. Érzékeny helynél ez csak egy kb. 10 km-es cella közepét adja, leírás, név és kép nélkül. Nem ellenőrzött megfigyelésnél sem ad leírást, nevet vagy képet.
- A beavatkozásról adott szakmai vélemény külön döntésfajta. Semmilyen munkát nem indít el.

## AI-modulok

Az alkalmazás AI nélkül is teljes értékű. A modulokat az adminisztrátor egyenként kapcsolja. A hiányzó adatokat, az ismétlődéseket és a vizsgálandó helyeket egyszerű szabályok keresik a saját szerveren. A képeket, élőhelytípust, összefoglalót és vízmegtartási javaslatot a Claude adja: alapból ki vannak kapcsolva, `ANTHROPIC_API_KEY` kell hozzájuk, és használatuk költséggel jár. Kimenetüket csak szakértő látja, előzetes javaslatként.

## Mentés

Az adatbázist és a képeket együtt mentsd:

```sh
docker compose exec -T db pg_dump -U watermap -Fc watermap > watermap.dump
docker compose cp app:/photos ./photos-mentes
```

## Bővítés

- Kérdés, válasz, típus, élőhely: `backend/app/vocabulary.json`. A felület és a szerver is ebből dolgozik.
- Élővilág-modul: a `taxa`, `species_records` és `identifications` táblák készen állnak, felületük még nincs. A fajok a GBIF azonosítójához köthetők.
- Helyreállítási projektek: a `restoration_projects` és `project_sites` táblák készen állnak, felületük még nincs.
- Külső vízrajzi adat: a szakértő most kézzel csatol forrást a helyszínhez (`hydrology_records`).

## Éles indulás előtt

- Az adatvédelmi tájékoztató tervezet, jogász nézze át. Add meg a `CONTROLLER_NAME` és `CONTROLLER_CONTACT` értékét.
- Az OpenStreetMap közös csempeszervere kis forgalomra való. Nagyobb forgalomhoz állíts be saját vagy fizetős szolgáltatót a `frontend/components/map.tsx` fájlban és a `backend/app/main.py` CSP-fejlécében.
- A kérésszámlálás a folyamat memóriájában van, ezért egy szerverfolyamat fusson.

## Licenc

A program az [AGPL-3.0](LICENSE) szerint szabadon használható és módosítható. Aki módosítva üzemelteti, annak a forráskódot is elérhetővé kell tennie. A beküldött megfigyelések licence CC BY 4.0. A térképen a határ, a folyók és a tavak a [Natural Earth](https://www.naturalearthdata.com) közkincs adataiból származnak, a részletes háttértérkép az OpenStreetMap közreműködőié (ODbL).
(azért indítottam ezt a projektet hogy a víz megtartás Magyarországon egy adatbázisba felhasználó barát módon folyón)  
