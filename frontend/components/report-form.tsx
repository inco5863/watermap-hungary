'use client';
import { Geolocation } from '@capacitor/geolocation';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { day, useApi, useConfig } from '@/lib/api';
import { clearDraft, loadDraft, ownReports, saveDraft, send, type Draft, type DraftPhoto, type Saved, type SiteRef } from '@/lib/device';
import { drawing } from '@/lib/drawing';
import { answerLabel, questionsFor } from '@/lib/survey';
import type { Config, MapObservation, PhotoKind, Question } from '@/lib/types';
import { PlaceMap } from './map';
import { Button, Check, Failure, Field, LineButton, Notice, button, input } from './ui';

const SAFETY = 'Maradj biztonságos, szabadon látogatható helyen. Ne menj vízbe, jégre, magánterületre vagy fokozottan védett területre. Távolabbról is jó a megfigyelés, és bármelyik kép kihagyható.';
const TYPES = ['image/jpeg', 'image/png', 'image/webp'], MAX_MB = 20;

const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_');
const localNow = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const newDraft = (site: SiteRef | null): Draft => ({ key: newKey(), step: 'place', answers: {}, photos: {}, site, place: site && { lat: site.lat, lng: site.lng, accuracy: null },
  description: '', observer: '', observed_at: localNow(), sensitive: false, licence_accepted: false });
const position = () => Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 }).then((p) => p.coords); // the browser's own on the website, the phone's in the apps
const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot((a.lat - b.lat) * 111_200, (a.lng - b.lng) * 111_200 * Math.cos((a.lat * Math.PI) / 180));

type StepProps = { config: Config; draft: Draft; change: (part: Partial<Draft>) => void; go: (delta: number) => void; observations: MapObservation[] };
const Nav = ({ children }: { children: ReactNode }) => <div className="mt-5 flex flex-wrap gap-2 [&>:last-child]:ml-auto">{children}</div>;
const Back = ({ go }: Pick<StepProps, 'go'>) => <Button onClick={() => go(-1)}>Vissza</Button>;
function Title({ children, help }: { children: string; help?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, []); // so a screen reader starts at the new step
  return <><h1 ref={heading} tabIndex={-1} className="mb-1 text-2xl outline-none">{children}</h1>{help && <p className="mb-4">{help}</p>}</>;
}

export function ReportForm() {
  const { data: config, error } = useConfig();
  const { data: observations = [] } = useApi<MapObservation[]>('/api/observations');
  const [draft, setDraft] = useState<Draft>();
  const [result, setResult] = useState<{ saved: Saved | null }>();
  useEffect(() => { // an unfinished report survives closing the page; "/bejelentes/?site=…" starts one at a known site
    const q = new URLSearchParams(location.search), id = Number(q.get('site'));
    const site = id ? { id, code: q.get('code') ?? '', lat: Number(q.get('lat')), lng: Number(q.get('lng')) } : null;
    loadDraft().then((old) => setDraft(old && (!site || old.site?.id === site.id) ? old : newDraft(site)));
  }, []);
  useEffect(() => { if (draft && !result) saveDraft(draft); }, [draft, result]);
  const change = (part: Partial<Draft>) => setDraft((d) => d && { ...d, ...part });

  if (error && !config) return <main className="mx-auto max-w-xl px-4 py-8"><Failure>{error.message}</Failure><p>Az űrlap internet nélkül is megnyílik, ha egyszer már betöltötted.</p></main>;
  if (!config || !draft) return <main className="mx-auto max-w-xl px-4 py-8">Betöltés…</main>;
  if (result) return <Thanks saved={result.saved} again={() => { setResult(undefined); setDraft(newDraft(null)); }} />;

  const { list } = questionsFor(config.questions, draft.answers, !!draft.site);
  const steps = ['place', 'photos', ...list.map((q) => q.id), 'category', 'finish'], at = Math.max(0, steps.indexOf(draft.step));
  const go = (delta: number) => setDraft((d) => { // counted from the newest answers, because an answer can add or remove steps
    const all = ['place', 'photos', ...questionsFor(config.questions, d!.answers, !!d!.site).list.map((q) => q.id), 'category', 'finish'];
    return { ...d!, step: all[Math.min(all.length - 1, Math.max(0, all.indexOf(d!.step) + delta))] };
  });
  const props = { config, draft, change, go, observations }, question = list.find((q) => q.id === draft.step);
  return <main className="mx-auto w-full max-w-xl px-4 py-5">
    <progress value={at + 1} max={steps.length} aria-label="Haladás" className="mb-4 h-2 w-full" />
    {question ? <QuestionStep key={question.id} {...props} q={question} /> : draft.step === 'photos' ? <PhotoStep {...props} /> : draft.step === 'category' ? <CategoryStep {...props} />
      : draft.step === 'finish' ? <FinishStep {...props} onDone={(saved) => { clearDraft(); setResult({ saved }); }} /> : <PlaceStep {...props} />}
  </main>;
}

function PlaceStep({ config, draft, change, go, observations }: StepProps) {
  const [message, setMessage] = useState('');
  const { place, site } = draft;
  const locate = async () => {
    setMessage('Helyzet meghatározása…');
    try {
      const c = await position(), here = { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy };
      // when returning to a site from home, the position of the phone is not the position of the site
      if (!site || metres(site, here) <= 1000) change({ place: here });
      setMessage('');
    } catch { setMessage(place ? '' : 'A helyzeted nem érhető el. Koppints a térképen a helyszínre.'); }
  };
  useEffect(() => { if (!place || (site && place.accuracy === null)) locate(); /* once, when the step opens */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // sensitive sites never appear here, the server only gives their approximate place
  const close = useMemo(() => place && !site ? [...new Map(observations.filter((o) => !o.sensitive && metres(o, place) < 150).map((o) => [o.site_id, o])).values()].slice(0, 3) : [], [observations, place, site]);
  const [own] = useState(ownReports);
  const mine = [...new Map(own.map((r) => [r.site.id, r])).values()];
  return <>
    <Title help="A telefonod megadja a helyet. Ha pontatlan, koppints a térképen a megfelelő pontra.">Hol van a hely?</Title>
    <PlaceMap place={place} onPick={(lat, lng) => { change({ place: { lat, lng, accuracy: null } }); setMessage(''); }} />
    <p role="status" className="mb-2">{message || (place && `${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}, ${place.accuracy == null ? 'kézzel megadva' : `kb. ${Math.round(place.accuracy)} m pontossággal`}`)}</p>
    <Button onClick={locate}>Saját helyzetem</Button>
    {site && <p className="mt-3">Visszatérés a {site.code} helyszínre. <Button className="ml-1" onClick={() => change({ site: null })}>Mégis új helyszín</Button></p>}
    {close.length > 0 && <div className="mt-4 space-y-2"><h2 className="text-base">Ezek közül valamelyik ugyanaz a hely?</h2>
      {close.map((o) => <LineButton key={o.site_id} onClick={() => change({ site: { id: o.site_id, code: o.site_code, lat: o.lat, lng: o.lng } })}>Igen: {config.categories[o.category].label}, {day(o.observed_at)}</LineButton>)}</div>}
    {!site && mine.length > 0 && <details className="mt-3"><summary>Korábbi helyszíneim ({mine.length})</summary><div className="space-y-2">
      {mine.map((r) => <LineButton key={r.site.id} onClick={() => change({ site: r.site, place: { lat: r.site.lat, lng: r.site.lng, accuracy: null } })}>{r.site.code}: {config.categories[r.category]?.label}, {day(r.observed_at)}</LineButton>)}</div></details>}
    <Notice>{SAFETY}</Notice>
    <Nav><Button primary disabled={!place} onClick={() => go(1)}>Tovább</Button></Nav>
  </>;
}

/** Shows a photo that is still on this device. */
function Preview({ photo, alt }: { photo: DraftPhoto; alt: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { const u = URL.createObjectURL(photo.file); setUrl(u); return () => URL.revokeObjectURL(u); }, [photo.file]);
  return url ? <img src={url} alt={alt} className="h-25 w-32 rounded-lg object-cover" /> : <span className="h-25 w-32" />;
}

function PhotoStep({ config, draft, change, go }: StepProps) {
  const [error, setError] = useState('');
  const photos = useRef(draft.photos);
  const set = (kind: PhotoKind, photo: DraftPhoto) => { photos.current = { ...photos.current, [kind]: photo }; change({ photos: photos.current }); };
  const add = async (kind: PhotoKind, file?: File) => {
    if (!file) return;
    setError('');
    if (!TYPES.includes(file.type)) return setError('Csak JPEG, PNG vagy WebP kép tölthető fel.');
    if (file.size > MAX_MB * 1e6) return setError(`Ez a kép túl nagy. Egy kép legfeljebb ${MAX_MB} MB lehet.`);
    try { (await createImageBitmap(file)).close(); } catch { return setError('Ez a kép nem olvasható. Próbálj másikat.'); }
    const photo: DraftPhoto = { file, taken_at: new Date(Math.min(file.lastModified, Date.now())).toISOString() };
    set(kind, photo);
    // only a photo taken just now was taken where the phone is now
    if (Date.now() - file.lastModified < 600_000) position().then((c) => { if (photos.current[kind] === photo) set(kind, { ...photo, lat: c.latitude, lng: c.longitude }); }, () => {});
  };
  return <>
    <Title help={SAFETY}>Készíts három képet</Title>
    <Failure>{error}</Failure>
    {(Object.keys(config.photo_kinds) as PhotoKind[]).map((kind) => {
      const k = config.photo_kinds[kind], taken = draft.photos[kind];
      const pick = (text: string, camera: boolean) => <label className={`${button()} relative mt-2 cursor-pointer focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[#e0a100] ${camera ? 'pointer-fine:hidden' : ''}`}>{text}
        <input type="file" aria-label={`${k.label}: ${text}`} accept={camera ? 'image/*' : TYPES.join(',')} capture={camera ? 'environment' : undefined} className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={(e) => { add(kind, e.target.files?.[0]); e.target.value = ''; }} /></label>;
      return <div key={kind} className="mb-4 grid grid-cols-[8rem_1fr] items-center gap-3">
        {taken ? <Preview photo={taken} alt="Az elkészült kép" /> : <img src={drawing(k.scene)} alt="Rajzolt példa" className="h-25 w-32 rounded-lg object-cover" />}
        <div><strong>{k.label}</strong><br /><span className="text-sm text-muted">{k.help}</span><div className="flex flex-wrap gap-x-2">{pick(taken ? 'Új fotó' : 'Fényképezés', true)}{pick(taken ? 'Másik kép' : 'Kép választása', false)}</div></div>
      </div>;
    })}
    <Nav><Back go={go} /><Button primary onClick={() => go(1)}>{Object.keys(draft.photos).length ? 'Tovább' : 'Folytatás kép nélkül'}</Button></Nav>
  </>;
}

function QuestionStep({ config, draft, change, go, observations, q }: StepProps & { q: Question }) {
  const value = draft.answers[q.id], chosen = [value ?? []].flat();
  const set = (v: string | string[] | undefined, move = false) => {
    const { [q.id]: _, ...rest } = draft.answers;
    change({ answers: v === undefined ? rest : { ...rest, [q.id]: v } });
    if (move) go(1);
  };
  const pick = (key: string) => {
    if (!q.multiple) return set(key, true);
    if (key === 'none') return set(['none'], true);
    const next = chosen.filter((v) => v !== 'none' && v !== 'unknown' && v !== key);
    if (!chosen.includes(key)) next.push(key);
    set(next.length ? next : undefined);
  };
  const last = q.id === 'change' ? observations.findLast((o) => o.site_id === draft.site?.id) : undefined, water = config.questions.find((x) => x.id === 'water')!;
  return <>
    <Title help={q.help}>{q.text}</Title>
    {last && <Notice>{`Legutóbb, ${day(last.observed_at)}: ${config.categories[last.category].label.toLowerCase()}${last.water ? `. Víz: ${answerLabel(water, last.water).toLowerCase()}` : ''}.`}</Notice>}
    <div className="grid grid-cols-[repeat(auto-fill,minmax(135px,1fr))] gap-2.5">
      {Object.entries(q.options).map(([key, o]) => <button key={key} type="button" aria-pressed={chosen.includes(key)} onClick={() => pick(key)} className="flex flex-col gap-1.5 rounded-lg border border-line bg-white p-1.5 leading-tight font-semibold hover:border-edge">
        <img src={drawing(o.scene)} alt="" className="aspect-8/5 w-full rounded object-cover" /><span className="m-auto">{o.label}</span></button>)}
    </div>
    <Nav><Back go={go} /><Button aria-pressed={value === 'unknown'} onClick={() => set('unknown', true)}>Nem tudom</Button>
      {value === undefined ? <Button onClick={() => go(1)}>Kihagyom</Button> : <Button primary onClick={() => go(1)}>Tovább</Button>}</Nav>
  </>;
}

const CategoryStep = ({ config, draft, change, go }: StepProps) => <>
  <Title help="Nincs rossz válasz, a szakértő később javíthatja.">Melyik illik rá a legjobban?</Title>
  <div className="space-y-2">{Object.entries(config.categories).map(([key, c]) => <LineButton key={key} aria-pressed={draft.category === key} onClick={() => { change({ category: key }); go(1); }}>
    <strong className="block">{c.label}</strong><span className="text-sm text-muted">{c.help}</span></LineButton>)}</div>
  <Nav><Back go={go} /></Nav>
</>;

function FinishStep({ config, draft, change, go, onDone }: StepProps & { onDone: (saved: Saved | null) => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(''); setBusy(true);
    try {
      if (!draft.category) throw new Error('Válaszd ki a megfigyelés típusát az előző lépésben.');
      onDone(await send({ ...draft, answers: questionsFor(config.questions, draft.answers, !!draft.site).answers }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'A bejelentést nem sikerült elmenteni. Hagyd nyitva az oldalt, és próbáld újra.');
      setBusy(false);
    }
  };
  return <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
    <Title>Már csak ennyi</Title>
    <Field label={<>Rövid leírás <span className="font-normal text-muted">(nem kötelező)</span></>} hint="Mit láttál? Például élőlények, építkezés, régi emlékek. Ne írj ide mások személyes adatait.">
      <textarea rows={4} maxLength={2000} className={input} value={draft.description} onChange={(e) => change({ description: e.target.value })} /></Field>
    <Field label="Mikor láttad?"><input type="datetime-local" required className={input} value={draft.observed_at} onChange={(e) => change({ observed_at: e.target.value })} /></Field>
    <Field label={<>Neved <span className="font-normal text-muted">(nem kötelező)</span></>} hint="Szakértői ellenőrzés után a leírással és a képekkel együtt nyilvános lesz.">
      <input maxLength={80} autoComplete="name" className={input} value={draft.observer} onChange={(e) => change({ observer: e.target.value })} /></Field>
    <Check checked={draft.sensitive} onChange={(e) => change({ sensitive: e.target.checked })}><strong>Ritka vagy védett élőlény él itt</strong><br /><span className="text-sm text-muted">A pontos hely, a leírás és a képek ekkor nem lesznek nyilvánosak.</span></Check>
    <Check required checked={draft.licence_accepted} onChange={(e) => change({ licence_accepted: e.target.checked })}>
      Hozzájárulok, hogy a megfigyelésem és a képeim nyílt adatként, <a href="https://creativecommons.org/licenses/by/4.0/deed.hu" target="_blank" rel="noopener">CC BY 4.0</a> licenccel felhasználhatók legyenek, és elolvastam az <Link href="/adatvedelem/" target="_blank">adatvédelmi tájékoztatót</Link>. Felismerhető ember nincs a képeken.</Check>
    {config.cloud_ai && <p className="mb-3 text-sm text-muted">A válaszaidat, a leírást és a képeket az Anthropic AI-szolgáltatása is feldolgozza, hogy előzetes javaslatot adjon a szakértőknek. A neved és a pontos hely nem kerül oda.</p>}
    <Failure>{error}</Failure>
    <Nav><Back go={go} /><Button primary type="submit" disabled={busy}>{busy ? 'Küldés…' : 'Megfigyelés elküldése'}</Button></Nav>
  </form>;
}

function Thanks({ saved, again }: { saved: Saved | null; again: () => void }) {
  return <main className="mx-auto w-full max-w-xl px-4 py-8">
    <Title>Köszönjük a megfigyelést!</Title>
    {saved ? <><p className="my-3">Felkerült a térképre „nem ellenőrzött megfigyelés” jelöléssel. A helyszín azonosítója <strong>{saved.site_code}</strong>. A leírás és a képek akkor lesznek nyilvánosak, ha szakértő ellenőrizte őket.</p>
      <p className="my-3">A bejelentésedet bármikor visszavonhatod a <Link href="/sajat/">Saját bejelentéseim</Link> oldalon, erről a készülékről. Ott találod a törlési kódot is, ha máshonnan szeretnéd törölni.</p></>
      : <Notice>Most nincs kapcsolat, ezért a bejelentés ezen a készüléken vár. Elküldjük, amint van internet és megnyitod az alkalmazást. Addig ne töröld a böngésző adatait.</Notice>}
    <Nav>{saved && <Link className={button()} href={`/helyszin/?id=${saved.site_id}`}>Helyszín adatlapja</Link>}<Button onClick={again}>Újabb megfigyelés</Button><Link className={button(true)} href="/terkep/">Térkép</Link></Nav>
  </main>;
}
