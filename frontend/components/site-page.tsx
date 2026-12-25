'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useApi, useConfig, when } from '@/lib/api';
import type { Site } from '@/lib/types';
import { PlaceMap } from './map';
import { ChangeTable, PhotoCompare, Photos, answerFacts } from './observation';
import { Badge, Facts, Failure, Notice, Page, Panel, button } from './ui';

export function SitePage() {
  const [id, setId] = useState<number>();
  useEffect(() => setId(Number(new URLSearchParams(location.search).get('id')) || 0), []); // the page is one file for every site
  const { data: config, error: failed } = useConfig();
  const { data: site, error } = useApi<Site>(id === undefined ? null : `/api/sites/${id}`);
  const last = site?.observations[0], place = useMemo(() => last && { lat: last.lat, lng: last.lng }, [last]);
  if (error || failed) return <Page title="Helyszín"><Failure>{(error ?? failed)!.message}</Failure><Link href="/terkep/">Vissza a térképre</Link></Page>;
  if (!site || !config || !last || !place) return <Page title="Helyszín">Betöltés…</Page>;
  const all = site.observations;
  return <main className="mx-auto w-full max-w-4xl px-4 py-6">
    <p className="text-muted">{site.code}, {all.length} megfigyelés</p>
    <div className="mb-2 flex flex-wrap items-center gap-3"><h1 className="text-3xl">{config.categories[last.category].label}</h1><Badge status={last.status} config={config} /></div>
    {!all.some((o) => o.status === 'verified') && <Notice>Ezt lakossági felhasználók jelentették be, szakértő még nem igazolta. Ne tekintsd tudományosan megerősített ténynek.</Notice>}
    {last.sensitive ? <Notice>Érzékeny természetvédelmi adat. Nyilvánosan csak egy kb. 10 km-es terület ismert, a leírás és a képek nem láthatók.</Notice>
      : <><PlaceMap place={place} /><p><Link className={button(true)} href={`/bejelentes/?${new URLSearchParams({ site: String(site.id), code: site.code, lat: String(last.lat), lng: String(last.lng) })}`}>Új megfigyelés ugyanitt</Link></p></>}
    {all.length > 1 && <section className="my-6"><h2 className="mb-2">Mi változott?</h2><ChangeTable config={config} of={all} /></section>}
    <PhotoCompare config={config} of={all} />
    <h2 className="mt-6 mb-2">Megfigyelések</h2>
    <div className="space-y-4">{all.map((o) => <Panel key={o.id}>
      <div className="mb-2 flex flex-wrap items-center gap-3"><h3 className="text-lg">{when(o.observed_at)}</h3><Badge status={o.status} config={config} /></div>
      <Photos config={config} of={o.photos} />
      {o.hidden_photos > 0 && <p className="mb-2 text-sm text-muted">{o.hidden_photos} fénykép nem nyilvános{o.sensitive ? '' : ', amíg szakértő nem ellenőrzi'}.</p>}
      {o.description && <p className="mb-3 wrap-anywhere whitespace-pre-wrap">{o.description}</p>}
      <Facts of={[['Típus', config.categories[o.category].label], ['A bejelentő szerinti típus', o.reported_category !== o.category && config.categories[o.reported_category].label], ...answerFacts(config, o.answers),
        ['Bejelentő', o.observer], ['Beküldés ideje', when(o.created_at)], ['Koordináták', o.sensitive ? 'nem nyilvános' : `${o.lat.toFixed(5)}, ${o.lng.toFixed(5)}`],
        ['Helymeghatározás hibája', o.sensitive ? '' : o.accuracy == null ? 'kézzel megadott hely' : `kb. ${Math.round(o.accuracy)} m`]]} />
      {o.status === 'verified' && <div className="rounded-lg bg-verified-soft p-4"><h3 className="mb-2">Szakértői értékelés</h3>
        <Facts of={[['Élőhelytípus', o.habitat && config.habitats[o.habitat]], ['Ökológiai állapot', o.condition && config.conditions[o.condition]], ['Indoklás', o.reasoning], ['Vízrajzi értékelés', o.hydrology], ['Ökológiai értékelés', o.ecology], ['Értékelés ideje', o.decided_at && when(o.decided_at)]]} />
        <p className="text-sm">Az ellenőrzés a megfigyelésre vonatkozik. Nem jóváhagyás vízügyi beavatkozásra.</p></div>}
    </Panel>)}</div>
  </main>;
}
