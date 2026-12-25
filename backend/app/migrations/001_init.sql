-- The safety rules live in the database itself, so no code path can bypass them:
-- - an observation has no status column; its status is read from the latest expert decision
-- - only an active expert account can own a decision
-- - decisions, AI assessments and logs can never be changed or deleted
-- - the public view already hides the exact place of sensitive sites and every text nobody has checked
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE users (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, username text NOT NULL UNIQUE, name text NOT NULL,
  organization text NOT NULL DEFAULT '', role text NOT NULL CHECK (role IN ('expert','moderator','admin')),
  password text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, user_id int NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL
);
CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE country (one boolean PRIMARY KEY DEFAULT true CHECK (one), border geography NOT NULL);

-- 1. Citizen Observation System
CREATE TABLE sites (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL UNIQUE GENERATED ALWAYS AS ('WM-' || lpad(id::text, greatest(6, length(id::text)), '0')) STORED,
  created_at timestamptz NOT NULL DEFAULT now(), place geography(Point, 4326) NOT NULL, sensitive boolean NOT NULL DEFAULT false
);
CREATE INDEX sites_place ON sites USING gist (place);
CREATE TABLE observations (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, site_id int NOT NULL REFERENCES sites(id),
  created_at timestamptz NOT NULL DEFAULT now(), observed_at timestamptz NOT NULL,
  place geography(Point, 4326) NOT NULL, accuracy real, category text NOT NULL, answers jsonb NOT NULL,
  description text NOT NULL DEFAULT '', licence text NOT NULL DEFAULT 'CC-BY-4.0',
  hidden boolean NOT NULL DEFAULT false, withdrawn_at timestamptz
);
CREATE INDEX observations_place ON observations USING gist (place);
CREATE INDEX observations_site ON observations (site_id, observed_at);
-- Personal data is kept apart, so it can be erased without touching the observation.
-- key_hash: the reporter's phone made the key; it allows withdrawal and stops a resent report being saved twice.
CREATE TABLE observers (
  observation_id int PRIMARY KEY REFERENCES observations(id), name text, key_hash text NOT NULL UNIQUE
);
-- The files are in PHOTO_DIR, named after the sha256 of the original.
CREATE TABLE photos (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id int NOT NULL REFERENCES observations(id),
  kind text NOT NULL CHECK (kind IN ('landscape','vegetation','soil')), taken_at timestamptz NOT NULL,
  place geography(Point, 4326) NOT NULL, place_source text NOT NULL CHECK (place_source IN ('device','observation')),
  type text NOT NULL, sha256 text NOT NULL, hidden boolean NOT NULL DEFAULT false, erased_at timestamptz,
  UNIQUE (observation_id, kind)
);
CREATE INDEX photos_sha ON photos (sha256);

-- 2. AI Decision Support System
CREATE TABLE ai_assessments (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id int NOT NULL REFERENCES observations(id),
  created_at timestamptz NOT NULL DEFAULT now(), module text NOT NULL, source text NOT NULL,
  label text NOT NULL DEFAULT 'preliminary_recommendation' CHECK (label = 'preliminary_recommendation'),
  result jsonb, error text
);
CREATE INDEX ai_observation ON ai_assessments (observation_id);

-- 3. Human Expert Validation System
CREATE TABLE decisions (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id int NOT NULL REFERENCES observations(id),
  expert_id int NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL, verdict text NOT NULL, reasoning text NOT NULL DEFAULT '',
  hydrology text NOT NULL DEFAULT '', ecology text NOT NULL DEFAULT '', category text, habitat text, condition text,
  field_task text NOT NULL DEFAULT '', proposal text NOT NULL DEFAULT '', assessment_id int REFERENCES ai_assessments(id),
  CHECK ((kind = 'observation' AND verdict IN ('in_review','field_check','verified','rejected'))
      OR (kind = 'ai_review' AND verdict IN ('accepted','corrected','rejected') AND assessment_id IS NOT NULL)
      OR (kind = 'intervention' AND verdict IN ('approved','rejected') AND trim(proposal) <> '')
      OR (kind = 'sensitivity' AND verdict IN ('sensitive','public'))),
  CHECK (verdict = 'in_review' OR trim(reasoning) <> ''),
  CHECK (verdict <> 'field_check' OR trim(field_task) <> ''),
  CHECK (verdict <> 'verified' OR (habitat IS NOT NULL AND condition IS NOT NULL)),
  CHECK (verdict NOT IN ('verified','approved') OR (trim(hydrology) <> '' AND trim(ecology) <> ''))
);
CREATE INDEX decisions_observation ON decisions (observation_id, kind, id);
CREATE TABLE hydrology_records (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, site_id int NOT NULL REFERENCES sites(id),
  added_by int NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  title text NOT NULL, source text NOT NULL, url text NOT NULL DEFAULT '', measured_on date, note text NOT NULL DEFAULT ''
);
CREATE INDEX hydrology_site ON hydrology_records (site_id);
CREATE TABLE moderation_log (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id int NOT NULL REFERENCES observations(id),
  photo_id int REFERENCES photos(id), user_id int REFERENCES users(id), -- no user: the reporter did it
  created_at timestamptz NOT NULL DEFAULT now(), action text NOT NULL, reason text NOT NULL
);
CREATE INDEX moderation_observation ON moderation_log (observation_id);

-- Prepared for later phases. Nothing writes these tables yet.
CREATE TABLE taxa (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scientific_name text NOT NULL UNIQUE, hungarian_name text NOT NULL DEFAULT '',
  rank text NOT NULL DEFAULT 'species', sensitive boolean NOT NULL DEFAULT false, gbif_key bigint UNIQUE, inaturalist_id bigint UNIQUE
);
CREATE TABLE species_records (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, observation_id int NOT NULL REFERENCES observations(id),
  photo_id int REFERENCES photos(id), taxon_id int REFERENCES taxa(id), reported_name text NOT NULL DEFAULT '',
  individuals int CHECK (individuals >= 0), sensitive boolean NOT NULL DEFAULT false,
  source text NOT NULL DEFAULT 'watermap', external_id text, licence text NOT NULL DEFAULT 'CC-BY-4.0',
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (source, external_id)
);
CREATE TABLE identifications (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, species_record_id int NOT NULL REFERENCES species_records(id),
  taxon_id int NOT NULL REFERENCES taxa(id), user_id int REFERENCES users(id),
  level text NOT NULL CHECK (level IN ('community','expert')), note text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (level = 'community' OR user_id IS NOT NULL)
);
CREATE TABLE restoration_projects (
  id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, description text NOT NULL DEFAULT '',
  works_started_on date, works_finished_on date, permit_reference text NOT NULL DEFAULT '', CHECK (works_finished_on >= works_started_on)
);
CREATE TABLE project_sites (
  project_id int REFERENCES restoration_projects(id), site_id int REFERENCES sites(id), PRIMARY KEY (project_id, site_id)
);

CREATE VIEW observation_view AS
SELECT o.id, o.site_id, s.code AS site_code, o.created_at, o.observed_at, ST_Y(o.place::geometry) AS lat, ST_X(o.place::geometry) AS lng,
       o.accuracy, o.category, o.answers, o.description, p.name AS observer, s.sensitive, o.hidden, o.withdrawn_at, o.licence,
       coalesce(d.verdict, 'unverified') AS status, d.created_at AS decided_at, d.reasoning, d.hydrology, d.ecology,
       d.category AS expert_category, d.habitat, d.condition, d.field_task, o.place, s.place AS site_place
FROM observations o JOIN sites s ON s.id = o.site_id LEFT JOIN observers p ON p.observation_id = o.id LEFT JOIN LATERAL
  (SELECT * FROM decisions WHERE observation_id = o.id AND kind = 'observation' ORDER BY id DESC LIMIT 1) d ON true;

-- Everything the public can see comes from here. The place of a sensitive site is the middle of a cell of about
-- 11 x 7.5 km, always the same one, so repeated reports cannot be averaged back to the real point.
-- "open": an expert has checked it and the site is not sensitive. Only then are texts, names and photos public.
CREATE VIEW public_observations AS
SELECT id, site_id, site_code, created_at, observed_at,
       CASE WHEN sensitive THEN floor(ST_Y(site_place::geometry) * 10) / 10 + 0.05 ELSE lat END AS lat,
       CASE WHEN sensitive THEN floor(ST_X(site_place::geometry) * 10) / 10 + 0.05 ELSE lng END AS lng,
       CASE WHEN sensitive THEN NULL ELSE accuracy END AS accuracy,
       coalesce(expert_category, category) AS category, category AS reported_category, answers, sensitive, status, licence, open,
       decided_at, CASE WHEN status = 'verified' THEN habitat END AS habitat, CASE WHEN status = 'verified' THEN condition END AS condition,
       CASE WHEN open THEN description ELSE '' END AS description, CASE WHEN open THEN observer END AS observer,
       CASE WHEN open THEN reasoning END AS reasoning, CASE WHEN open THEN hydrology END AS hydrology, CASE WHEN open THEN ecology END AS ecology
FROM (SELECT *, status = 'verified' AND NOT sensitive AS open FROM observation_view) v
WHERE status <> 'rejected' AND NOT hidden AND withdrawn_at IS NULL;

CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% records cannot be changed', TG_TABLE_NAME; END $$;
CREATE TRIGGER decisions_fixed BEFORE UPDATE OR DELETE OR TRUNCATE ON decisions EXECUTE FUNCTION refuse();
CREATE TRIGGER moderation_fixed BEFORE UPDATE OR DELETE OR TRUNCATE ON moderation_log EXECUTE FUNCTION refuse();
CREATE TRIGGER hydrology_fixed BEFORE UPDATE OR DELETE OR TRUNCATE ON hydrology_records EXECUTE FUNCTION refuse();
CREATE TRIGGER ai_kept BEFORE DELETE OR TRUNCATE ON ai_assessments EXECUTE FUNCTION refuse();
CREATE TRIGGER observations_kept BEFORE DELETE OR TRUNCATE ON observations EXECUTE FUNCTION refuse();
CREATE TRIGGER photos_kept BEFORE DELETE OR TRUNCATE ON photos EXECUTE FUNCTION refuse();

-- Originals stay as they were sent. The one exception is erasure: a withdrawn report loses its text, photos and AI texts.
CREATE FUNCTION keep_observation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.withdrawn_at IS NOT NULL AND NEW.description = '' THEN OLD.description := ''; END IF;
  OLD.hidden := NEW.hidden; OLD.withdrawn_at := coalesce(OLD.withdrawn_at, NEW.withdrawn_at);
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'observations records cannot be changed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER observations_fixed BEFORE UPDATE ON observations FOR EACH ROW EXECUTE FUNCTION keep_observation();
CREATE FUNCTION keep_photo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  OLD.hidden := NEW.hidden; OLD.erased_at := coalesce(OLD.erased_at, NEW.erased_at);
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'photos records cannot be changed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER photos_fixed BEFORE UPDATE ON photos FOR EACH ROW EXECUTE FUNCTION keep_photo();
CREATE FUNCTION keep_assessment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT withdrawn_at FROM observations WHERE id = OLD.observation_id) IS NOT NULL AND NEW.result IS NULL THEN
    OLD.result := NULL; OLD.error := NEW.error;
  END IF;
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'ai_assessments records cannot be changed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_fixed BEFORE UPDATE ON ai_assessments FOR EACH ROW EXECUTE FUNCTION keep_assessment();

CREATE FUNCTION check_decision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.expert_id AND role = 'expert' AND active) THEN
    RAISE EXCEPTION 'only an active human expert can decide';
  END IF;
  IF NEW.kind = 'intervention' AND NEW.verdict = 'approved'
     AND (SELECT status FROM observation_view WHERE id = NEW.observation_id) IS DISTINCT FROM 'verified' THEN
    RAISE EXCEPTION 'the observation must be expert verified first';
  END IF;
  IF NEW.assessment_id IS NOT NULL
     AND (SELECT observation_id FROM ai_assessments WHERE id = NEW.assessment_id) IS DISTINCT FROM NEW.observation_id THEN
    RAISE EXCEPTION 'assessment belongs to another observation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER decisions_check BEFORE INSERT ON decisions FOR EACH ROW EXECUTE FUNCTION check_decision();

-- A sensitive species makes its whole site sensitive.
CREATE FUNCTION protect_species() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sensitive OR (SELECT sensitive FROM taxa WHERE id = NEW.taxon_id) THEN
    NEW.sensitive := true;
    UPDATE sites SET sensitive = true WHERE id = (SELECT site_id FROM observations WHERE id = NEW.observation_id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER species_protect BEFORE INSERT OR UPDATE ON species_records FOR EACH ROW EXECUTE FUNCTION protect_species();
