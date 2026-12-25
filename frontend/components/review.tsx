'use client';
import { useMemo, useState } from 'react';
import { api, day, useApi, when } from '@/lib/api';
import { photoUrl } from '@/lib/server';
import type { Assessment, Config, Review, ReviewPhoto, User } from '@/lib/types';
import { CONFIDENCE, Choice, Confirm, Form, Text } from './expert-form';
import { PlaceMap } from './map';
import { ChangeTable, PhotoCompare, answerFacts } from './observation';
import { Badge, Button, Facts, Failure, Field, LineButton, Notice, Panel, input } from './ui';

const VERDICTS: Record<string, Record<string, string>> = {
  observation: { in_review: 'Ellenőrzés megkezdve', field_check: 'További terepi vizsgálat szükséges', verified: 'Megfigyelés szakértőileg ellenőrizve', rejected: 'Megfigyelés elutasítva' },
  ai_review: { accepted: 'AI-javaslat hasznosnak ítélve', corrected: 'AI-javaslat javítva', rejected: 'AI-javaslat elvetve' },
  intervention: { approved: 'Beavatkozási javaslat szakmailag támogatva', rejected: 'Beavatkozási javaslat elutasítva' },
  sensitivity: { sensitive: 'Helyszín érzékenynek jelölve', public: 'Helyszín nyilvánossá téve' },
};
const ACTIONS: Record<string, string> = { hide: 'Megfigyelés elrejtve', show: 'Megfigyelés újra látható', hide_photo: 'Kép elrejtve', show_photo: 'Kép újra látható', erase_photo: 'Kép véglegesen törölve', erase_name: 'Név törölve', erase_all: 'Bejelentés visszavonva, személyes tartalma törölve' };

type Decide = (kind: string) => (fields: Record<string, string>) => Promise<void>;

export function ReviewPanel({ id, config, user, onOpen, onChanged }: { id: number; config: Config; user: User; onOpen: (id: number) => void; onChanged: () => void }) {
  const { data: o, error, reload } = useApi<Review>(`/api/expert/observations/${id}`);
  const place = useMemo(() => (o?.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng } : null), [o?.lat, o?.lng]);
  if (error) return <Failure>{error.message}</Failure>;
  if (!o) return <p>Betöltés…</p>;
  const done = () => { reload(); onChanged(); };
  const post = async (path: string, json: unknown) => { await api(path, { json }); done(); };
  const decide: Decide = (kind) => ({ confirmed, assessment_id, ...fields }) => post(`/api/expert/observations/${id}/decisions`, { ...fields, kind, confirmed: confirmed === 'yes', ...(assessment_id && { assessment_id: Number(assessment_id) }) });
  const types = Object.fromEntries(Object.entries(config.categories).map(([k, c]) => [k, c.label])), expert = user.role === 'expert';
  const all = [o, ...o.others];

  return <>
    <div className="mb-3 flex flex-wrap items-center gap-3"><h2>#{o.id} {types[o.category]}</h2><Badge status={o.status} config={config} />
      {o.sensitive && <span className="rounded-md bg-bad-soft px-2 py-0.5 text-sm font-semibold text-bad">Érzékeny hely</span>}{o.hidden && <span className="font-semibold text-bad">Elrejtve a nyilvánosság elől</span>}</div>
    {o.withdrawn_at && <Notice>A bejelentést visszavonták. Személyes tartalma törlődött, dönteni már nem lehet róla.</Notice>}
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="min-w-0 space-y-5">
        <Panel><h2 className="mb-2">Lakossági megfigyelés</h2>
          <ReviewPhotos config={config} photos={o.photos} original={expert} />
          {o.description && <p className="mb-3 wrap-anywhere whitespace-pre-wrap">{o.description}</p>}
          <Facts of={[['Szakértő által javított típus', o.expert_category && types[o.expert_category]], ...answerFacts(config, o.answers), ['Helyszín', o.site_code], ['Megfigyelés ideje', when(o.observed_at)], ['Beküldés ideje', when(o.created_at)],
            ['Bejelentő', o.observer], ['Koordináták', o.lat != null && `${o.lat.toFixed(5)}, ${o.lng!.toFixed(5)}`], ['Helymeghatározás hibája', o.accuracy == null ? 'kézzel megadott hely' : `kb. ${Math.round(o.accuracy)} m`]]} />
          {place && <><PlaceMap place={place} /><a href={`https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lng}#map=16/${place.lat}/${place.lng}`} target="_blank" rel="noopener">Megnyitás az OpenStreetMap oldalán</a></>}
        </Panel>
        {o.others.length > 0 && <Panel><h2 className="mb-2">A helyszín története</h2><ChangeTable config={config} of={all.toSorted((a, b) => b.observed_at.localeCompare(a.observed_at))} />
          <PhotoCompare config={config} of={all} />
          <div className="mt-3 space-y-2">{o.others.map((x) => <LineButton key={x.id} onClick={() => onOpen(x.id)}><strong>#{x.id}, {day(x.observed_at)}</strong> {config.statuses[x.status]}</LineButton>)}</div></Panel>}
        {expert && <Hydrology o={o} post={post} />}
      </div>
      <div className="min-w-0 space-y-5">
        {expert && !o.withdrawn_at && <Decisions o={o} config={config} types={types} decide={decide} />}
        {expert && <Suggestions o={o} config={config} decide={decide} reload={reload} onOpen={onOpen} />}
        {!o.withdrawn_at && <Moderation o={o} config={config} post={post} />}
        <Panel><h2 className="mb-2">Napló</h2>
          {expert && o.history.length === 0 && <p>Még nincs szakértői döntés.</p>}
          {o.history.map((d) => <div key={d.id} className="border-t border-line py-3"><strong>{VERDICTS[d.kind][d.verdict]}</strong>
            <Facts of={[['Szakértő', [d.expert_name, d.organization].filter(Boolean).join(', ')], ['Időpont', when(d.created_at)], ['AI-modul', d.ai_module && config.ai_modules[d.ai_module]?.label], ['Szükséges terepi vizsgálat', d.field_task], ['Javaslat', d.proposal],
              ['Javított típus', d.category && types[d.category]], ['Élőhelytípus', d.habitat && config.habitats[d.habitat]], ['Ökológiai állapot', d.condition && config.conditions[d.condition]], ['Indoklás', d.reasoning], ['Vízrajzi értékelés', d.hydrology], ['Ökológiai értékelés', d.ecology]]} /></div>)}
          {o.moderation.map((m) => <div key={m.id} className="border-t border-line py-3"><strong>{ACTIONS[m.action]}</strong><Facts of={[['Ki', m.user_name], ['Időpont', when(m.created_at)], ['Indoklás', m.reason]]} /></div>)}</Panel>
      </div>
    </div>
  </>;
}

const ReviewPhotos = ({ config, photos, original }: { config: Config; photos: ReviewPhoto[]; original: boolean }) => <div className="mb-3 grid gap-3 sm:grid-cols-2">{photos.map((p) => <figure key={p.id}>
  <a href={photoUrl(p.id)} target="_blank"><img src={photoUrl(p.id)} alt={config.photo_kinds[p.kind].label} className={`aspect-4/3 w-full rounded-lg object-cover ${p.hidden ? 'opacity-40' : ''}`} /></a>
  <figcaption className="text-sm text-muted">{config.photo_kinds[p.kind].label}, {when(p.taken_at)}{p.lat != null && `, ${p.lat.toFixed(5)}, ${p.lng!.toFixed(5)} (${p.place_source === 'device' ? 'a telefon helyzete' : 'a megfigyelés helye'})`}{p.hidden && ', elrejtve'}{original && <>. <a href={`${photoUrl(p.id)}?original=true`}>Eredeti kép letöltése</a></>}</figcaption></figure>)}</div>;

function Decisions({ o, config, types, decide }: { o: Review; config: Config; types: Record<string, string>; decide: Decide }) {
  const [verdict, setVerdict] = useState('');
  const verified = verdict === 'verified';
  return <Panel><h2 className="mb-2">Szakértői döntés</h2>
    {o.status === 'unverified' && <div className="mb-4 border-b border-line pb-4"><p className="mb-2">Jelezd a többi szakértőnek, hogy már foglalkozol vele.</p>
      <Form button="Ellenőrzés megkezdése" send={decide('observation')}><input type="hidden" name="verdict" value="in_review" /></Form></div>}
    <Form button="Döntés rögzítése" send={async (f) => { await decide('observation')(f); setVerdict(''); }}>
      <Field label="Döntés a megfigyelésről"><select name="verdict" required className={input} value={verdict} onChange={(e) => setVerdict(e.target.value)}><option value="">Válassz…</option>
        <option value="verified">Ellenőrzött: a megfigyelés helytálló</option><option value="field_check">További terepi vizsgálat szükséges</option><option value="rejected">Elutasítom</option></select></Field>
      {verified && <Choice name="habitat" label="Élőhelytípus" options={config.habitats} />}
      {verified && <Choice name="condition" label="Ökológiai állapot" options={config.conditions} />}
      {verified && <Choice name="category" label="Bejelentett típus javítása" options={types} required={false} empty="Nem módosítom" />}
      {verdict === 'field_check' && <Text name="field_task" label="Mit kell a helyszínen megvizsgálni?" hint="Csak a szakértők látják." />}
      {verified && <Text name="hydrology" label="Vízrajzi értékelés" />}
      {verified && <Text name="ecology" label="Ökológiai értékelés" />}
      {verdict && <><Text name="reasoning" label="Indoklás" hint="Ellenőrzött, nem érzékeny megfigyelésnél nyilvános lesz." /><Confirm /></>}
      {verified && <Notice>Az ellenőrzéssel a leírás, a képek és a bejelentő neve is nyilvános lesz{o.sensitive ? ', ha a helyszín érzékenységét feloldják' : ''}. Előtte nézd meg, hogy nincs-e a képen felismerhető ember. Az ellenőrzés nem jóváhagyás vízügyi beavatkozásra.</Notice>}
    </Form>
    <details className="mt-4 border-t border-line"><summary>Beavatkozási javaslat szakmai véleményezése</summary>
      {o.status !== 'verified' && <p className="mb-3">Támogatni csak ellenőrzött megfigyelésnél lehet.</p>}
      <p className="mb-3">Ez csak szakmai vélemény. Nem indít el munkát, és nem helyettesíti a hatósági engedélyt.</p>
      <Form button="Vélemény rögzítése" send={decide('intervention')}><Text name="proposal" label="Javasolt beavatkozás" /><Choice name="verdict" label="Vélemény" options={{ approved: 'Szakmailag támogatom', rejected: 'Nem támogatom' }} />
        <Text name="hydrology" label="Vízügyi megvalósíthatóság" hint="Támogatáshoz kötelező." required={false} /><Text name="ecology" label="Ökológiai következmények" hint="Támogatáshoz kötelező." required={false} /><Text name="reasoning" label="Indoklás" /><Confirm /></Form></details>
    <details className="border-t border-line"><summary>{o.sensitive ? 'Érzékeny hely feloldása' : 'Érzékeny helynek jelölés'}</summary>
      <p className="mb-3">{o.sensitive ? 'A helyszín minden megfigyelésénél nyilvános lesz a pontos hely, az ellenőrzötteknél a leírás és a kép is.' : 'A helyszín minden megfigyelésénél csak egy kb. 10 km-es terület látszik majd, leírás és képek nélkül.'}</p>
      <Form button={o.sensitive ? 'Nyilvánossá teszem' : 'Érzékenynek jelölöm'} send={decide('sensitivity')}><input type="hidden" name="verdict" value={o.sensitive ? 'public' : 'sensitive'} /><Text name="reasoning" label="Indoklás" /><Confirm /></Form></details>
  </Panel>;
}

function Hydrology({ o, post }: { o: Review; post: (path: string, json: unknown) => Promise<void> }) {
  return <Panel><h2 className="mb-2">Vízrajzi információk</h2>
    {o.hydrology.length === 0 && <p>Ehhez a helyszínhez még nem csatoltak vízrajzi adatot.</p>}
    {o.hydrology.map((h) => <div key={h.id} className="border-t border-line py-3"><strong>{h.url ? <a href={h.url} target="_blank" rel="noopener noreferrer">{h.title}</a> : h.title}</strong>
      <Facts of={[['Forrás', h.source], ['Mérés napja', h.measured_on && day(h.measured_on)], ['Megjegyzés', h.note], ['Rögzítette', `${h.added_by_name}, ${when(h.created_at)}`]]} /></div>)}
    <p className="my-2 text-sm">Hivatalos vízállás: <a href="https://www.hydroinfo.hu/en/hidinfo.html" target="_blank" rel="noopener">Országos Vízjelző Szolgálat</a></p>
    <details><summary>Adat vagy forrás csatolása</summary><Form button="Csatolás" send={({ measured_on, ...f }) => post(`/api/expert/sites/${o.site_id}/hydrology`, { ...f, measured_on: measured_on || null })}>
      <Field label="Megnevezés"><input name="title" required minLength={3} maxLength={200} className={input} /></Field><Field label="Forrás"><input name="source" required minLength={3} maxLength={200} className={input} /></Field>
      <Field label="Hivatkozás"><input name="url" type="url" maxLength={500} className={input} /></Field><Field label="Mérés napja"><input name="measured_on" type="date" className={input} /></Field><Text name="note" label="Megjegyzés" required={false} /></Form></details></Panel>;
}

function Moderation({ o, config, post }: { o: Review; config: Config; post: (path: string, json: unknown) => Promise<void> }) {
  const actions: Record<string, string> = { [o.hidden ? 'show' : 'hide']: o.hidden ? 'Megfigyelés újra megjelenítése' : 'Megfigyelés elrejtése' };
  for (const p of o.photos) {
    const name = config.photo_kinds[p.kind].label.toLowerCase();
    actions[`${p.hidden ? 'show_photo' : 'hide_photo'}:${p.id}`] = p.hidden ? `Kép újra megjelenítése: ${name}` : `Kép elrejtése: ${name}`;
    actions[`erase_photo:${p.id}`] = `Kép végleges törlése: ${name}`;
  }
  if (o.observer) actions.erase_name = 'Bejelentő nevének végleges törlése';
  actions.erase_all = 'Név, leírás és képek végleges törlése, visszavonás';
  return <Panel><details><summary>Moderálás</summary><p className="mb-3">Személyes adat, felismerhető ember vagy sértő tartalom esetére. Nem szakmai döntés, az ellenőrzési állapotot nem változtatja meg. A végleges törlés nem vonható vissza.</p>
    <Form button="Végrehajtás" send={({ action, reason }) => { const [name, photo] = action.split(':'); return post(`/api/expert/observations/${o.id}/moderation`, { action: name, photo_id: photo ? Number(photo) : null, reason }); }}>
      <Choice name="action" label="Művelet" options={actions} /><Text name="reason" label="Indoklás" /></Form></details></Panel>;
}

function Suggestions({ o, config, decide, reload, onOpen }: { o: Review; config: Config; decide: Decide; reload: () => void; onOpen: (id: number) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const rerun = async () => { setBusy(true); setError(''); try { await api(`/api/expert/observations/${o.id}/ai`, { json: {} }); reload(); } catch (e) { setError((e as Error).message); } setBusy(false); };
  return <Panel className="border-2 border-dashed border-ai! bg-ai-soft!"><h2>AI-támogatás</h2><p className="mb-2 font-bold text-ai">Előzetes javaslat, nem döntés</p>
    {o.assessments.length === 0 && <p>Ehhez a megfigyeléshez nincs AI-elemzés. A döntéshez nem szükséges.</p>}
    {o.assessments.map((a) => <SuggestionView key={a.id} a={a} config={config} review={decide('ai_review')} onOpen={onOpen} />)}
    <Failure>{error}</Failure>{!o.withdrawn_at && <Button className="mt-2" disabled={busy} onClick={rerun}>{busy ? 'Elemzés folyamatban…' : 'Elemzés újrafuttatása'}</Button>}</Panel>;
}

const Bullets = ({ title, of }: { title: string; of: string[] }) => of.length ? <><strong>{title}</strong><ul className="mb-3 list-disc pl-5">{of.map((x) => <li key={x}>{x}</li>)}</ul></> : null;
function SuggestionView({ a, config, review, onOpen }: { a: Assessment; config: Config; review: (f: Record<string, string>) => Promise<void>; onOpen: (id: number) => void }) {
  const r = a.result;
  return <div className="border-t border-line py-3"><h3>{config.ai_modules[a.module]?.label ?? a.module}</h3><p className="text-sm text-muted">{a.source === 'claude' ? 'Claude AI' : 'Egyszerű szabályok'}, {when(a.created_at)}</p>
    {!r ? <p>{a.error} A döntéshez nem szükséges.</p> : <><p className="my-2">{r.summary}</p>
      {r.items.length > 0 && <ul className="mb-3 list-disc pl-5">{r.items.map((i, n) => <li key={n}><strong>{i.title}:</strong> {i.detail} {i.observation_id && <button type="button" className="font-semibold text-water underline" onClick={() => onOpen(i.observation_id!)}>Megnyitás</button>}</li>)}</ul>}
      <p className="mb-2">Megbízhatóság: {CONFIDENCE[r.confidence]}</p><Bullets title="Hiányzó információ" of={r.missing} /><Bullets title="Korlátok" of={r.limitations} />
      <details><summary>Javaslat értékelése vagy javítása</summary><Form button="Értékelés rögzítése" send={review}><input type="hidden" name="assessment_id" value={a.id} />
        <Choice name="verdict" label="Értékelés" options={{ accepted: 'Hasznos', corrected: 'Javítom', rejected: 'Elvetem' }} /><Text name="reasoning" label="Indoklás vagy javított szöveg" /><Confirm /></Form></details></>}</div>;
}
