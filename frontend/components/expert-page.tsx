'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, useApi, useConfig, when } from '@/lib/api';
import { STATUS_LOOKS } from '@/lib/sites';
import { answerLabel } from '@/lib/survey';
import type { Config, Priority, Queue, QueueItem, Status, User } from '@/lib/types';
import { Admin } from './admin';
import { CONFIDENCE, Form } from './expert-form';
import { Sign, SiteMap } from './map';
import { ReviewPanel } from './review';
import { Badge, Button, Failure, Field, LineButton, Page, Panel, input } from './ui';

export function ExpertPage() {
  const { data: config, error } = useConfig();
  const { data: user, error: failed, reload } = useApi<User | null>('/api/me');
  if (error || failed) return <Page title="Szakértői felület"><Failure>{(error ?? failed)!.message}</Failure></Page>;
  if (!config || user === undefined) return <Page title="Szakértői felület">Betöltés…</Page>;
  if (!user) return <Page title="Szakértői felület" lead="Hidrológusok, ökológusok és természetvédelmi szakemberek ellenőrző felülete. Fiókot az adminisztrátor ad.">
    <Panel className="max-w-sm"><Form button="Belépés" send={async (f) => { await api('/api/login', { json: f }); reload(); }}>
      <Field label="Felhasználónév"><input name="username" required autoComplete="username" className={input} /></Field>
      <Field label="Jelszó"><input name="password" type="password" required autoComplete="current-password" className={input} /></Field></Form></Panel></Page>;
  return <main className="mx-auto w-full max-w-[110rem] px-4 py-5">
    <div className="mb-4 flex flex-wrap items-center gap-3"><h1 className="text-2xl">Szakértői felület</h1><span className="ml-auto">{user.name}</span>
      <Button onClick={() => api('/api/logout', { json: {} }).then(reload)}>Kijelentkezés</Button></div>
    {user.role === 'admin' ? <Admin config={config} /> : <Workspace config={config} user={user} />}
  </main>;
}

const REFRESH = 30_000;

/** Incoming data on one screen: how many wait in each state, a table and a map. Opening a report shows its review next to the list. */
function Workspace({ config, user }: { config: Config; user: User }) {
  const [status, setStatus] = useState<Status | ''>(''), [category, setCategory] = useState(''), [typed, setTyped] = useState(''), [q, setQ] = useState('');
  const [open, setOpen] = useState<number>();
  const { data, error, reload } = useApi<Queue>(`/api/expert/queue?${new URLSearchParams({ ...(status && { status }), category, q })}`);
  useEffect(() => { const t = setTimeout(() => setQ(typed), 300); return () => clearTimeout(t); }, [typed]);
  useEffect(() => { // new reports appear without reloading the page
    const t = setInterval(() => { if (!document.hidden) reload(); }, REFRESH);
    return () => clearInterval(t);
  }, [reload]);
  const [kept, setKept] = useState<Queue>(); // the last list stays on the screen while the next one loads
  useEffect(() => { if (data) setKept(data); }, [data]);
  const queue = data ?? kept, counts = queue?.counts ?? {}, items = queue?.items ?? [];
  const total = Object.values(counts).reduce((a, b) => a + b, 0), expert = user.role === 'expert';
  const list = <div className="space-y-2">{items.map((o) => <LineButton key={o.id} aria-current={o.id === open} onClick={() => setOpen(o.id)} className="aria-[current=true]:border-water aria-[current=true]:bg-water-soft">
    <strong className="block">#{o.id} {config.categories[o.category].label}</strong>{o.description && <span className="line-clamp-2 text-sm text-muted">{o.description}</span>}
    <span className="text-sm text-muted">{o.site_code}, {when(o.created_at)}, {o.photo_count} kép{o.hidden ? ', elrejtve' : ''}</span><br /><Badge status={o.status} config={config} /></LineButton>)}</div>;

  return <>
    <div role="group" aria-label="Állapot" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {(['', ...Object.keys(config.statuses)] as (Status | '')[]).map((s) => <LineButton key={s} aria-pressed={status === s} onClick={() => { setStatus(s); setOpen(undefined); }}>
        <strong className="block text-2xl">{s ? counts[s] ?? 0 : total}</strong><span className="text-sm">{s ? config.statuses[s] : 'Minden beérkezett adat'}</span></LineButton>)}</div>
    <div className="flex flex-wrap gap-x-4">
      <div className="min-w-60 flex-1"><Field label="Keresés"><input type="search" className={input} value={typed} maxLength={100} placeholder="Leírás, helyszín vagy sorszám" onChange={(e) => setTyped(e.target.value)} /></Field></div>
      <div className="min-w-60"><Field label="Típus"><select className={input} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Minden típus</option>
        {Object.entries(config.categories).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select></Field></div></div>
    <Failure>{error?.message}</Failure>
    {queue && items.length === 0 && <p className="mb-4">Nincs ilyen megfigyelés.</p>}
    {items.length === queue?.limit && <p className="mb-4 text-muted">Csak a legújabb {queue.limit} látszik. Szűkítsd a keresést.</p>}
    {open ? <div className="grid items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]"><div className="max-lg:hidden">{list}</div>
      <div className="min-w-0"><Button className="mb-3" onClick={() => setOpen(undefined)}>Vissza a listához</Button><ReviewPanel key={open} id={open} config={config} user={user} onOpen={setOpen} onChanged={reload} /></div></div>
      : <><div className={`grid items-start gap-5 ${expert ? 'xl:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}>
        <div className="lg:hidden">{list}</div>
        {items.length > 0 && <Panel className="overflow-x-auto p-0! max-lg:hidden"><table className="w-full text-left text-sm">
          <thead className="bg-paper"><tr>{['Sorszám', 'Beérkezett', 'Típus', 'Víz', 'Leírás', 'Helyszín', 'Kép', 'Állapot'].map((h) => <th key={h} className="p-3">{h}</th>)}</tr></thead>
          <tbody>{items.map((o) => <tr key={o.id} onClick={() => setOpen(o.id)} className="cursor-pointer border-t border-line align-top hover:bg-water-soft">
            <td className="p-3"><button type="button" className="font-bold text-water underline">#{o.id}</button></td><td className="p-3 whitespace-nowrap">{when(o.created_at)}</td>
            <td className="p-3">{config.categories[o.category].label}</td><td className="p-3">{o.water ? answerLabel(config.questions.find((x) => x.id === 'water')!, o.water) : '–'}</td>
            <td className="max-w-72 min-w-36 p-3"><span className="line-clamp-2 wrap-anywhere">{o.description || '–'}</span></td>
            <td className="p-3 whitespace-nowrap">{o.site_code}{o.sensitive && <span className="block text-bad">érzékeny</span>}</td><td className="p-3">{o.photo_count}</td>
            <td className="p-3"><Badge status={o.status} config={config} />{o.hidden && <span className="block text-bad">elrejtve</span>}</td></tr>)}</tbody></table></Panel>}
        {expert && <Places items={items} onOpen={setOpen} />}</div>
        {expert && <PriorityList onOpen={setOpen} />}</>}
  </>;
}

/** Exact places, for experts only. */
function Places({ items, onOpen }: { items: QueueItem[]; onOpen: (id: number) => void }) {
  const points = useMemo(() => items.flatMap((o) => o.lat == null || o.lng == null ? [] : [{ site_id: o.id, lat: o.lat, lng: o.lng, kind: `status-${o.status}`, sensitive: false }]), [items]);
  return <Panel className="order-first xl:order-none"><h2 className="mb-2">Hol vannak?</h2><div className="relative h-72 overflow-hidden rounded-lg border border-edge"><SiteMap sites={points} onOpen={onOpen} left={12} /></div>
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">{Object.entries(STATUS_LOOKS).map(([k, look]) => <li key={k} className="flex items-center gap-1.5"><Sign look={look} />{look.label}</li>)}</ul></Panel>;
}

function PriorityList({ onOpen }: { onOpen: (id: number) => void }) {
  const { data } = useApi<Priority>('/api/expert/priority');
  if (!data?.items.length) return null;
  return <Panel className="mt-5 border-2 border-dashed border-ai! bg-ai-soft!"><h2>Vizsgálatra javasolt helyszínek</h2>
    <p className="mb-3"><strong className="text-ai">Előzetes gépi javaslat, nem döntés.</strong> Megbízhatóság: {CONFIDENCE[data.confidence]}. {data.limitations.join(' ')}</p>
    {data.items.map((i) => <div key={i.observation_id} className="border-t border-line py-3"><h3>{i.title}</h3><p className="mb-2">{i.detail} {i.uncertainty}</p><Button onClick={() => onOpen(i.observation_id)}>Megnyitás</Button></div>)}</Panel>;
}
