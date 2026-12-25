/** A small stand-in for the FastAPI server, with the same privacy rules. The data lives in this page only. */
import vocabulary from '../../backend/app/vocabulary.json';
import { drawing } from '@/lib/drawing';
import { answerLabel } from '@/lib/survey';
import type { Assessment, Config, Decision, HydrologyRecord, MapObservation, ModerationEntry, PhotoKind, Priority, Question, Review, Reviewed, ReviewPhoto, Scene, Site, SiteObservation, User } from '@/lib/types';
import { REPORTS, SITES } from './data';

export const config = { ...vocabulary, cloud_ai: false, controller: { name: '', contact: '' } } as unknown as Config;
type Entry = Omit<Reviewed, 'lat' | 'lng' | 'sensitive' | 'site_code'> & { lat: number; lng: number; key: string; history: Decision[]; assessments: Assessment[]; moderation: ModerationEntry[] };
type Place = { id: number; code: string; lat: number; lng: number; sensitive: boolean; hydrology: HydrologyRecord[] };
class Refused extends Error { constructor(message: string, readonly status = 400) { super(message); } }

const EXPERT: User = { id: 1, name: 'Minta Eszter', organization: 'kitalált hidrológus', role: 'expert' };
const STAFF: (User & { username: string; active: boolean })[] = [
  { ...EXPERT, username: 'szakerto', active: true }, { id: 2, name: 'Minta Gábor', organization: 'kitalált szervezet', role: 'moderator', username: 'moderator', active: true }, { id: 3, name: 'Minta Hanna', organization: 'kitalált szervezet', role: 'admin', username: 'admin', active: true }];
const enabled: Record<string, boolean> = Object.fromEntries(Object.entries(config.ai_modules).map(([k, m]) => [k, !m.cloud]));
const sites: Place[] = SITES.map((s, i) => ({ id: i + 1, code: `MINTA-${String(i + 1).padStart(2, '0')}`, lat: s.lat, lng: s.lng, sensitive: !!s.sensitive, hydrology: [] }));
const entries: Entry[] = [], pictures = new Map<number, string>();
let user: User | null = EXPERT, lastId = 100;
const nextId = () => ++lastId, now = () => new Date().toISOString(), ago = (days: number, hours = 0) => new Date(Date.now() - (days * 24 - hours) * 3_600_000).toISOString();

export const photoUrl = (id: number) => pictures.get(id) ?? '';
/** The drawn stand-in for a photo says that it is invented, so it cannot be mistaken once it is copied out of the demo. */
const stamped = (scene: Scene) => drawing(scene).replace(encodeURIComponent('</svg>'), encodeURIComponent(`<text x="80" y="${scene.close ? 95 : 94}" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="${scene.close ? 5 : 8}" fill="#fff" stroke="#16302b" stroke-width="2" paint-order="stroke">KITALÁLT MINTAKÉP</text></svg>`));
const sceneOf = (id: string, answer: unknown): Scene => config.questions.find((q) => q.id === id)!.options[String(answer)]?.scene ?? {};
const PICTURE: Record<PhotoKind, (a: Reviewed['answers']) => Scene> = {
  landscape: (a) => ({ ...sceneOf('soil', a.soil), water: sceneOf('water', a.water).water, plants: a.vegetation === 'reeds' && [a.drying].flat().includes('dead_reeds') ? 'deadreeds' : sceneOf('vegetation', a.vegetation).plants }),
  vegetation: (a) => ({ ...(a.tussocks === 'yes' ? sceneOf('tussocks', 'yes') : sceneOf('vegetation', a.vegetation)), close: true }),
  soil: (a) => ({ ...(a.soil ? sceneOf('soil', a.soil) : sceneOf('water', a.water)), close: true }),
};
const photo = (o: { lat: number; lng: number }, kind: PhotoKind, taken_at: string, url: string): ReviewPhoto => { const id = nextId(); pictures.set(id, url); return { id, kind, taken_at, place_source: 'observation', hidden: false, lat: o.lat, lng: o.lng, sha256: '' }; };
const KINDS = Object.keys(config.photo_kinds) as PhotoKind[];

/** The rule-based check, like `quality` in backend/app/ai.py. */
function check(o: Entry): Assessment[] {
  if (!enabled.quality) return [];
  const missing = [...KINDS.filter((k) => !o.photos.some((p) => p.kind === k)).map((k) => `Nincs kép: ${config.photo_kinds[k].label.toLowerCase()}.`), ...(o.accuracy == null ? ['A helyet kézzel adták meg, GPS-pontosság nincs.'] : []),
    ...(o.category === 'unsure' ? ['A bejelentő nem tudta megadni a típust.'] : []), ...(o.description ? [] : ['Nincs szöveges leírás.'])];
  return [{ id: nextId(), module: 'quality', source: 'rules', created_at: now(), error: null, result: { summary: missing.length ? `${missing.length} dolgot érdemes ellenőrizni.` : 'Nem találtam hiányzó vagy ellentmondó adatot.', items: [], missing, confidence: 'medium',
    limitations: ['Csak az űrlap adatait hasonlítja össze egyszerű szabályokkal. A leírás és a képek tartalmát nem érti.'] } }];
}

const decision = (part: Partial<Decision> & Pick<Decision, 'kind' | 'verdict'>): Decision => ({ id: nextId(), created_at: now(), expert_name: user!.name, organization: user!.organization, ai_module: null, reasoning: '', hydrology: '', ecology: '', category: null, habitat: null, condition: null, field_task: '', proposal: '', ...part });
REPORTS.toSorted((a, b) => b.days - a.days).forEach((r, i) => {
  const { lat, lng } = SITES[r.site - 1], observed_at = ago(r.days), accuracy = r.accuracy === undefined ? 5 + ((i * 7) % 15) : r.accuracy;
  const o: Entry = { id: i + 1, site_id: r.site, created_at: ago(r.days, 1), observed_at, lat: lat + ((i % 3) - 1) * 0.0002, lng, accuracy, category: r.category, answers: r.answers, description: r.description, observer: r.observer ?? null, hidden: false, withdrawn_at: null,
    status: r.status ?? 'unverified', expert_category: null, habitat: r.habitat ?? null, condition: r.condition ?? null, field_task: r.text?.[3] ?? null, photos: [], key: '', history: [], assessments: [], moderation: [] };
  o.photos = KINDS.slice(0, r.photos ?? 3).map((kind) => photo(o, kind, observed_at, stamped(PICTURE[kind](r.answers))));
  o.assessments = check(o);
  if (r.status) o.history = [decision({ kind: 'observation', verdict: r.status, created_at: ago(Math.max(r.days - 2, 0.5)), reasoning: r.text?.[0], hydrology: r.text?.[1], ecology: r.text?.[2], field_task: o.field_task ?? '', habitat: o.habitat, condition: o.condition })];
  entries.push(o);
});
entries.findLast((o) => o.site_id === 1)!.assessments.push({ id: nextId(), module: 'summary', source: 'claude', created_at: ago(5), error: null, result: { summary: 'MINTASZÖVEG, nem valódi AI-válasz. A helyszínről három bejelentés érkezett. Az elsőnél összefüggő víz, a másodiknál foltokban álló víz, a legutóbbinál száraz, repedezett meder szerepel. Az első kettőt szakértő ellenőrizte, a legutóbbit még nem.',
  items: [{ title: 'Tisztázandó', detail: 'Átmeneti aszály vagy tartós változás okozza a kiszáradást?' }, { title: 'Tisztázandó', detail: 'Változott-e a környező csatornák működése?' }], missing: ['Talajvízszint és csapadékadat.', 'A nyári időszakból nincs megfigyelés.'], limitations: ['Csak a bejelentésekből dolgozik, a helyszín alkalmasságáról nem mond véleményt.'], confidence: 'low' } });
sites[0].hydrology.push({ id: nextId(), title: 'Talajvízkút adatsora (kitalált példa)', source: 'Kitalált forrás', url: '', measured_on: null, note: 'Itt jelennek meg a szakértő által csatolt vízrajzi források.', added_by_name: EXPERT.name, created_at: ago(200) });

const site = (id: number) => { const s = sites.find((x) => x.id === id); if (!s) throw new Refused('Nincs ilyen helyszín.', 404); return s; };
const entry = (id: number) => { const o = entries.find((x) => x.id === id); if (!o) throw new Refused('Nincs ilyen megfigyelés.', 404); return o; };
const middle = (x: number) => Math.floor(x * 10) / 10 + 0.05;
const visible = () => entries.filter((o) => o.status !== 'rejected' && !o.hidden && !o.withdrawn_at).sort((a, b) => a.observed_at.localeCompare(b.observed_at));
const onMap = (o: Entry): MapObservation => { const s = site(o.site_id);
  return { id: o.id, site_id: s.id, site_code: s.code, lat: s.sensitive ? middle(s.lat) : o.lat, lng: s.sensitive ? middle(s.lng) : o.lng, status: o.status, sensitive: s.sensitive, category: o.expert_category ?? o.category, observed_at: o.observed_at, water: (o.answers.water as string) ?? null, memory: (o.answers.memory as string) ?? null }; };
function onSitePage(o: Entry): SiteObservation {
  const base = onMap(o), verified = o.status === 'verified', open = verified && !base.sensitive, d = o.history.find((x) => x.kind === 'observation'), photos = o.photos.filter((p) => !p.hidden);
  return { ...base, created_at: o.created_at, accuracy: base.sensitive ? null : o.accuracy, reported_category: o.category, answers: o.answers, open, decided_at: d?.created_at ?? null, habitat: verified ? o.habitat : null, condition: verified ? o.condition : null,
    description: open ? o.description : '', observer: open ? o.observer : null, reasoning: open ? d!.reasoning : null, hydrology: open ? d!.hydrology : null, ecology: open ? d!.ecology : null, photos: open ? photos : [], hidden_photos: open ? 0 : photos.length };
}
function reviewed(o: Entry): Reviewed {
  const s = site(o.site_id), expert = user!.role === 'expert', { key: _, history: _h, assessments: _a, moderation: _m, ...rest } = o;
  return { ...rest, site_code: s.code, sensitive: s.sensitive, ...(!expert && { lat: null, lng: null, photos: o.photos.map((p) => ({ ...p, lat: null, lng: null })) }) };
}
function priority(): Priority {
  const water = config.questions.find((q) => q.id === 'water') as Question;
  const items = sites.flatMap((s) => {
    const all = entries.filter((o) => o.site_id === s.id && o.status !== 'rejected' && !o.withdrawn_at), last = all.at(-1);
    if (!last || (all.length < 2 && !all.some((o) => ['drying', 'former', 'restoration'].includes(o.category)))) return [];
    const reasons = [all.length > 1 && `${all.length} bejelentés érkezett innen.`, all.some((o) => ['recent', 'old'].includes(String(o.answers.memory))) && 'A bejelentők korábbi vízborításra emlékeznek.', last.answers.water && `Legutóbb: ${answerLabel(water, last.answers.water).toLowerCase()}.`];
    return [{ observation_id: last.id, title: `${s.code} környéke`, detail: reasons.filter(Boolean).join(' '), uncertainty: `${all.length} bejelentésből ${all.filter((o) => o.status === 'verified').length} szakértő által ellenőrzött.` }];
  });
  return { items: items.slice(0, 5), confidence: 'low', limitations: ['A sorrend a bejelentések számán és válaszain alapul. Domborzati, talajtani, vízrajzi és tulajdonosi adatot nem használ.'] };
}

const erase = (o: Entry, all: boolean) => { o.observer = null; if (all) { o.description = ''; o.photos = []; o.withdrawn_at = now(); for (const a of o.assessments) { a.result = null; a.error = 'Törölve a bejelentés visszavonásakor.'; } } };
const log = (o: Entry, action: string, reason: string, photo_id: number | null, user_name: string) => o.moderation.unshift({ id: nextId(), action, reason, created_at: now(), user_name, photo_id });

function submit(form: FormData) {
  const r = JSON.parse(String(form.get('report')));
  const s = r.site_id ? site(r.site_id) : { id: sites.length + 1, code: `MINTA-${String(sites.length + 1).padStart(2, '0')}`, lat: r.lat, lng: r.lng, sensitive: false, hydrology: [] };
  if (!r.site_id) sites.push(s);
  s.sensitive ||= r.sensitive || r.category === 'biodiversity';
  const o: Entry = { id: entries.length + 1, site_id: s.id, created_at: now(), observed_at: r.observed_at, lat: r.lat, lng: r.lng, accuracy: r.accuracy, category: r.category, answers: r.answers, description: r.description.trim(), observer: r.observer.trim() || null, hidden: false, withdrawn_at: null,
    status: 'unverified', expert_category: null, habitat: null, condition: null, field_task: null, photos: [], key: r.key, history: [], assessments: [], moderation: [] };
  o.photos = KINDS.flatMap((kind) => { const file = form.get(kind); return file instanceof Blob ? [photo(o, kind, r.photos[kind]?.taken_at ?? r.observed_at, URL.createObjectURL(file))] : []; });
  o.assessments = check(o);
  entries.push(o);
  return { id: o.id, site_id: s.id, site_code: s.code };
}

function decide(o: Entry, d: Record<string, string> & { confirmed: unknown; assessment_id?: unknown }) {
  if (o.withdrawn_at) throw new Refused('Nincs ilyen megfigyelés.', 404);
  const starting = d.verdict === 'in_review';
  if (!starting && !d.confirmed) throw new Refused('Erősítsd meg, hogy személyesen vizsgáltad meg.');
  if (d.kind === 'intervention' && d.verdict === 'approved' && o.status !== 'verified') throw new Refused('Beavatkozás csak szakértő által ellenőrzött megfigyelésnél hagyható jóvá.');
  const needed = [!starting && 'reasoning', ...(d.verdict === 'verified' || d.verdict === 'approved' ? ['hydrology', 'ecology'] : []), d.verdict === 'field_check' && 'field_task', d.kind === 'intervention' && 'proposal'].filter((x) => typeof x === 'string');
  if (needed.some((f) => (d[f] ?? '').trim().length < 10)) throw new Refused('Minden szöveges mező legalább 10 karakter legyen.');
  o.history.unshift(decision({ kind: d.kind, verdict: d.verdict, reasoning: d.reasoning, hydrology: d.hydrology, ecology: d.ecology, category: d.category || null, habitat: d.habitat || null, condition: d.condition || null, field_task: d.field_task, proposal: d.proposal, ai_module: o.assessments.find((a) => a.id === d.assessment_id)?.module ?? null }));
  if (d.kind === 'observation') Object.assign(o, { status: d.verdict, expert_category: d.category || null, habitat: d.habitat || null, condition: d.condition || null, field_task: d.field_task || null });
  if (d.kind === 'sensitivity') site(o.site_id).sensitive = d.verdict === 'sensitive';
}

function moderate(o: Entry, { action, photo_id, reason }: { action: string; photo_id: number | null; reason: string }) {
  const p = o.photos.find((x) => x.id === photo_id);
  if (action === 'hide' || action === 'show') o.hidden = action === 'hide';
  else if (action === 'erase_name' || action === 'erase_all') erase(o, action === 'erase_all');
  else if (!p) throw new Refused('Nincs ilyen kép.', 404);
  else if (action === 'erase_photo') o.photos = o.photos.filter((x) => x !== p);
  else p.hidden = action === 'hide_photo';
  log(o, action, reason, photo_id, user!.name);
}

function handle(path: string, query: URLSearchParams, body: any): unknown { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [, , area, second, id, action] = path.split('/');
  const staff = (...roles: User['role'][]) => { if (!user || !roles.includes(user.role)) throw new Refused('Ehhez nincs jogosultságod.', 403); };
  if (area === 'config') return config;
  if (area === 'stats') { const all = visible(); return { observations: all.length, sites: new Set(all.map((o) => o.site_id)).size, verified: all.filter((o) => o.status === 'verified').length }; }
  if (area === 'me') return user;
  if (area === 'login') { const { username: _, active: _a, ...found } = STAFF.find((u) => u.username === body.username) ?? STAFF[0]; return user = found; } // any password will do, there is nothing to protect
  if (area === 'logout') return user = null;
  if (area === 'sites') { const observations = visible().filter((o) => o.site_id === Number(second)).reverse().map(onSitePage); if (!observations.length) throw new Refused('Nincs ilyen helyszín.', 404); return { id: Number(second), code: site(Number(second)).code, observations } satisfies Site; }
  if (area === 'observations') {
    if (body instanceof FormData) return submit(body);
    if (!second) return visible().map(onMap);
    const o = entry(Number(second));
    if (!o.key || o.key !== body.key) throw new Refused('A törlési kód nem ehhez a bejelentéshez tartozik.', 403);
    erase(o, body.what === 'all'); log(o, `erase_${body.what}`, 'A bejelentő kérésére.', null, 'A bejelentő');
    return {};
  }
  if (area === 'admin') {
    staff('admin');
    if (second === 'ai') return body ? Object.assign(enabled, body) : { enabled: { ...enabled }, has_key: false };
    if (!body) return STAFF.map((u) => ({ ...u }));
    if (id) return Object.assign(STAFF.find((u) => u.id === Number(id))!, { active: body.active });
    STAFF.push({ ...body, id: nextId(), active: true });
    return { username: body.username, password: 'minta-jelszo' };
  }
  if (area === 'expert') {
    staff('expert', 'moderator');
    if (second === 'queue') {
      const all = entries.filter((o) => !o.withdrawn_at), q = (query.get('q') ?? '').trim().toLowerCase(), status = query.get('status'), category = query.get('category');
      const items = all.map((o) => ({ ...reviewed(o), category: o.expert_category ?? o.category, water: (o.answers.water as string) ?? null, photo_count: o.photos.length })).filter((o) => (!status || o.status === status) && (!category || o.category === category) && `#${o.id} ${o.site_code} ${o.description}`.toLowerCase().includes(q)).reverse();
      return { items, counts: Object.fromEntries(Object.keys(config.statuses).map((s) => [s, all.filter((o) => o.status === s).length])), limit: 500 };
    }
    if (second === 'priority') return enabled.priority && user!.role === 'expert' ? priority() : null;
    if (second === 'sites') { staff('expert'); site(Number(id)).hydrology.unshift({ ...body, id: nextId(), added_by_name: user!.name, created_at: now() }); return {}; }
    const o = entry(Number(id));
    if (action === 'moderation') { moderate(o, body); return {}; }
    if (action) staff('expert');
    if (action === 'decisions') { decide(o, body); return {}; }
    if (action === 'ai') { o.assessments = [...o.assessments.filter((a) => a.module !== 'quality'), ...check(o)]; return {}; }
    const expert = user!.role === 'expert';
    return { ...reviewed(o), moderation: o.moderation, others: expert ? entries.filter((x) => x !== o && x.site_id === o.site_id && !x.withdrawn_at).reverse().map(reviewed) : [], assessments: expert ? o.assessments : [], history: expert ? o.history : [], hydrology: expert ? site(o.site_id).hydrology : [] } satisfies Review;
  }
  throw new Refused('Nincs ilyen oldal.', 404);
}

/** Answers a request the way the server would. The copy keeps the pages from sharing objects with this file. */
export function answer(address: string, init?: RequestInit): Response {
  const url = new URL(address, 'https://demo.invalid');
  try {
    return Response.json(handle(url.pathname, url.searchParams, typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body) ?? null);
  } catch (e) {
    return Response.json({ error: e instanceof Refused ? e.message : 'Váratlan hiba történt. Próbáld meg újra.' }, { status: e instanceof Refused ? e.status : 500 });
  }
}
