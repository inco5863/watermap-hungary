'use client';
import { useState } from 'react';
import { day } from '@/lib/api';
import { photoUrl } from '@/lib/server';
import { answerLabel } from '@/lib/survey';
import type { Answers, Config, Photo, PhotoKind } from '@/lib/types';
import { Field, input } from './ui';

type Dated = { id: number; observed_at: string; category: string; answers: Answers; photos: Photo[] };

export const answerFacts = (config: Config, answers: Answers): [string, string][] =>
  config.questions.filter((q) => answers[q.id] !== undefined).map((q) => [q.text, answerLabel(q, answers[q.id])]);

export function Photos({ config, of }: { config: Config; of: Photo[] }) {
  if (!of.length) return null;
  return <div className="my-3 flex flex-wrap gap-3">{of.map((p) => <figure key={p.id}>
    <a href={photoUrl(p.id)} target="_blank"><img src={photoUrl(p.id)} alt={`${config.photo_kinds[p.kind].label}, ${day(p.taken_at)}`} loading="lazy" className="h-36 max-w-full rounded-lg object-cover" /></a>
    <figcaption className="text-sm text-muted">{config.photo_kinds[p.kind].label}, {day(p.taken_at)}</figcaption></figure>)}</div>;
}

const COMPARED: [id: string, label: string][] = [['water', 'Víz'], ['extent', 'Kiterjedés'], ['vegetation', 'Növényzet'], ['soil', 'Talaj'], ['drying', 'Kiszáradás jelei']];
/** How water and vegetation changed at one site, newest first. */
export function ChangeTable({ config, of }: { config: Config; of: Dated[] }) {
  if (of.length < 2) return null;
  const shown = COMPARED.filter(([id]) => of.some((o) => o.answers[id] !== undefined)), question = (id: string) => config.questions.find((q) => q.id === id)!;
  return <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Időpont</th><th className="p-2">Típus</th>{shown.map(([id, label]) => <th key={id} className="p-2">{label}</th>)}</tr></thead>
    <tbody>{of.map((o) => <tr key={o.id} className="border-t border-line align-top"><th className="p-2 whitespace-nowrap">{day(o.observed_at)}</th><td className="p-2">{config.categories[o.category].label}</td>
      {shown.map(([id]) => <td key={id} className="p-2">{o.answers[id] === undefined ? '–' : answerLabel(question(id), o.answers[id])}</td>)}</tr>)}</tbody></table></div>;
}

/** Two photos of the same kind from two dates, side by side. */
export function PhotoCompare({ config, of }: { config: Config; of: Dated[] }) {
  const byKind = (Object.keys(config.photo_kinds) as PhotoKind[]).map((kind) => ({ kind, all: of.flatMap((o) => o.photos.filter((p) => p.kind === kind)).sort((a, b) => a.taken_at.localeCompare(b.taken_at)) })).filter((k) => k.all.length > 1);
  const [kind, setKind] = useState<PhotoKind>(), [picked, setPicked] = useState<{ a?: number; b?: number }>({});
  const current = byKind.find((k) => k.kind === kind) ?? byKind[0];
  if (!current) return null;
  const { all } = current, sides = [all.find((p) => p.id === picked.a) ?? all[0], all.find((p) => p.id === picked.b) ?? all.at(-1)!];
  return <section className="my-6"><h2 className="mb-2">Fényképek összehasonlítása</h2>
    {byKind.length > 1 && <Field label="Mit mutasson?"><select className={input} value={current.kind} onChange={(e) => setKind(e.target.value as PhotoKind)}>{byKind.map((k) => <option key={k.kind} value={k.kind}>{config.photo_kinds[k.kind].label}</option>)}</select></Field>}
    <div className="grid grid-cols-2 gap-3">{sides.map((p, i) => <div key={i}>
      <label className="block text-sm font-semibold">{i ? 'Később' : 'Korábban'}<select className={input} value={p.id} onChange={(e) => setPicked({ ...picked, [i ? 'b' : 'a']: Number(e.target.value) })}>{all.map((x) => <option key={x.id} value={x.id}>{day(x.taken_at)}</option>)}</select></label>
      <img src={photoUrl(p.id)} alt={`${config.photo_kinds[p.kind].label}, ${day(p.taken_at)}`} className="mt-2 aspect-4/3 w-full rounded-lg object-cover" /></div>)}</div>
  </section>;
}
