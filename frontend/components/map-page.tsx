'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { day, useApi, useConfig } from '@/lib/api';
import { CHANGES, LAYERS, compareSites, sitesFor, type Period } from '@/lib/sites';
import type { MapObservation, Status } from '@/lib/types';
import { SiteMap, Sign } from './map';
import { Check, Failure, Field, LineButton, button, input } from './ui';

const NOTHING: MapObservation[] = [];

function PeriodFields({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return <div className="grid grid-cols-2 gap-2">
    <Field label="Ettől"><input type="date" className={input} value={value[0]} onChange={(e) => onChange([e.target.value, value[1]])} /></Field>
    <Field label="Eddig"><input type="date" className={input} value={value[1]} onChange={(e) => onChange([value[0], e.target.value])} /></Field>
  </div>;
}

export function MapPage() {
  const router = useRouter();
  const { data: config } = useConfig();
  const { data: observations = NOTHING, error } = useApi<MapObservation[]>('/api/observations');
  const [layout, setLayout] = useState<{ wide: boolean }>(); // known only in the browser
  const [hidden, setHidden] = useState<string[]>([]);
  const [category, setCategory] = useState(''), [status, setStatus] = useState<Status | ''>('');
  const [period, setPeriod] = useState<Period>(['', '']), [other, setOther] = useState<Period>(['', '']), [comparing, setComparing] = useState(false);
  useEffect(() => setLayout({ wide: matchMedia('(min-width: 800px)').matches }), []);
  const sites = useMemo(() => {
    const filter = { category, status, period };
    return comparing ? compareSites(observations, filter, other) : sitesFor(observations, filter).filter((s) => !hidden.includes(s.kind));
  }, [observations, category, status, period, other, comparing, hidden]);
  const open = (id: number) => router.push(`/helyszin/?id=${id}`);
  const looks = comparing ? CHANGES : LAYERS;

  return <main className="relative min-h-0 flex-1 basis-[32rem] overflow-hidden">
    <h1 className="sr-only">Országos térkép</h1>
    {layout && <SiteMap sites={sites} onOpen={open} left={layout.wide ? 372 : 12} />}
    <Link href="/bejelentes/" className={`${button(true)} absolute right-3 top-3 shadow`}>Új megfigyelés</Link>
    {layout && <details open={layout.wide} className="absolute bottom-9 left-3 max-h-[calc(100%-8.5rem)] w-[min(340px,calc(100%-1.5rem))] overflow-auto rounded-xl border border-line bg-white px-4 py-1 shadow">
      <summary>Rétegek és szűrés</summary>
      <Failure>{error?.message}</Failure>
      <fieldset className="mb-3"><legend className="font-semibold">{comparing ? 'Változás' : 'Rétegek'}</legend>
        {Object.entries(looks).map(([key, look]) => <label key={key} className="flex min-h-8 items-center gap-2">
          {!comparing && <input type="checkbox" className="size-5" checked={!hidden.includes(key)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== key) : [...hidden, key])} />}
          <Sign look={look} />{look.label}</label>)}</fieldset>
      <p className="mb-3 text-sm text-muted">Az ellenőrzött helyszíneken kívül minden pont nem ellenőrzött lakossági bejelentés. A lila négyzet érzékeny helyet jelöl, amelynek csak a tágabb környéke nyilvános.</p>
      {config && <><Field label="Típus"><select className={input} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Minden típus</option>
        {Object.entries(config.categories).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select></Field>
        <Field label="Ellenőrzési állapot"><select className={input} value={status} onChange={(e) => setStatus(e.target.value as Status | '')}><option value="">Minden állapot</option>
          {Object.entries(config.statuses).filter(([k]) => k !== 'rejected').map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field></>}
      <fieldset><legend className="font-semibold">{comparing ? 'Első időszak' : 'Időszak'}</legend><PeriodFields value={period} onChange={setPeriod} /></fieldset>
      <Check checked={comparing} onChange={(e) => setComparing(e.target.checked)}>Vízborítás összehasonlítása egy másik időszakkal</Check>
      {comparing && <fieldset><legend className="font-semibold">Második időszak</legend><PeriodFields value={other} onChange={setOther} /></fieldset>}
      <p role="status" className="mb-2 font-semibold">{comparing ? `${sites.length} helyszínről van adat mindkét időszakból a vízről.` : `${sites.length} helyszín látható.`}</p>
      <details><summary>Helyszínek listája</summary><div className="space-y-2 pb-2">
        {sites.slice(-100).reverse().map((s) => <LineButton key={s.site_id} onClick={() => open(s.site_id)}>
          <strong className="block">{config?.categories[s.category].label}</strong>
          <span className="text-sm text-muted">{s.site_code}, {day(s.observed_at)}, {s.count} megfigyelés. {config?.statuses[s.status]}</span></LineButton>)}</div></details>
    </details>}
  </main>;
}
