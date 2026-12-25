'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, useConfig, when } from '@/lib/api';
import { listWaiting, ownReports, removeWaiting, sendWaiting, setOwnReports, type OwnReport, type Waiting } from '@/lib/device';
import { Button, Failure, Field, Panel, input } from './ui';

const EXPLAIN = { name: 'A neved végleg törlődik, a megfigyelés megmarad név nélkül. Biztosan törlöd?',
  all: 'A neved, a leírás és a képek végleg törlődnek, a megfigyelés lekerül a térképről. Ez nem vonható vissza. Biztosan visszavonod?' };

export function OwnReports() {
  const { data: config } = useConfig();
  const [own, setOwn] = useState<OwnReport[]>(), [waiting, setWaiting] = useState<Waiting[]>([]);
  const [asking, setAsking] = useState<{ id: number; key: string; what: 'name' | 'all' }>(), [message, setMessage] = useState(''), [error, setError] = useState('');
  const refresh = () => { setOwn(ownReports()); listWaiting().then(setWaiting); };
  useEffect(refresh, []);
  const erase = async () => {
    setError(''); setMessage('');
    try {
      await api(`/api/observations/${asking!.id}/withdraw`, { json: { key: asking!.key, what: asking!.what } });
      if (asking!.what === 'all') setOwnReports(ownReports().filter((r) => r.id !== asking!.id));
      setMessage(asking!.what === 'all' ? 'A bejelentést visszavontuk.' : 'A nevedet töröltük.');
      setAsking(undefined); refresh();
    } catch (e) { setError((e as Error).message); }
  };
  if (!own) return null;
  return <>
    <p role="status" className="font-semibold text-verified">{message}</p><Failure>{error}</Failure>
    {asking && <Panel className="mb-6 border-bad!"><p className="mb-3">{EXPLAIN[asking.what]}</p><div className="flex gap-2"><Button onClick={() => setAsking(undefined)}>Mégsem</Button><Button className="border-bad! text-bad!" onClick={erase}>Végleges törlés</Button></div></Panel>}
    {waiting.length > 0 && <section className="mb-8"><h2 className="mb-2">Küldésre vár</h2><div className="space-y-3">{waiting.map(({ draft, error: why }) => <Panel key={draft.key}>
      <p><strong>{config?.categories[draft.category!]?.label}</strong>, {when(draft.observed_at)}</p>{why ? <Failure>{`A szerver nem fogadta el: ${why}`}</Failure> : <p className="text-muted">Elküldjük, amint lesz internet.</p>}
      <Button className="mt-2" onClick={() => removeWaiting(draft.key).then(refresh)}>Törlés a készülékről</Button></Panel>)}</div>
      <Button className="mt-3" onClick={() => sendWaiting().then(refresh)}>Küldés most</Button></section>}
    {own.length === 0 && waiting.length === 0 && <p className="mb-6">Erről a készülékről még nem küldtél megfigyelést. <Link href="/bejelentes/">Küldd el az elsőt!</Link></p>}
    <div className="space-y-3">{own.map((r) => <Panel key={r.id}>
      <p><strong>{config?.categories[r.category]?.label}</strong>, {when(r.observed_at)}</p><p><Link href={`/helyszin/?id=${r.site.id}`}>{r.site.code} helyszín</Link></p>
      <details><summary>Bejelentés száma és törlési kódja</summary><p className="mb-2 wrap-anywhere">Bejelentés: {r.id}<br />Törlési kód: <code>{r.key}</code></p></details>
      <div className="mt-2 flex flex-wrap gap-2"><Button onClick={() => setAsking({ id: r.id, key: r.key, what: 'name' })}>Nevem törlése</Button><Button onClick={() => setAsking({ id: r.id, key: r.key, what: 'all' })}>Bejelentés visszavonása</Button></div></Panel>)}</div>
    <details className="mt-6"><summary>Másik készülékről küldtem a bejelentést</summary>
      <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setAsking({ id: Number(f.get('id')), key: String(f.get('key')).trim(), what: 'all' }); scrollTo(0, 0); }}>
        <Field label="Bejelentés száma"><input name="id" type="number" min={1} required className={input} /></Field><Field label="Törlési kód"><input name="key" required className={input} autoComplete="off" /></Field>
        <Button type="submit">Visszavonás</Button></form></details>
  </>;
}
