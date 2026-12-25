import type { Metadata } from 'next';
import { SERVER } from '@/lib/server';
import { Notice, Page, Panel, button } from '@/components/ui';

export const metadata: Metadata = { title: 'Adatok letöltése' };
const FORMATS = [['csv', 'CSV', 'Táblázatkezelőbe'], ['geojson', 'GeoJSON', 'Webes térképhez, programozáshoz'], ['gpkg', 'GeoPackage', 'QGIS és más térinformatikai programba']];

const Downloads = ({ verified }: { verified: boolean }) => <ul className="space-y-3">{FORMATS.map(([format, label, use]) => <li key={format} className="flex flex-wrap items-center gap-3">
  <a className={`${button()} w-36`} href={`${SERVER}/api/export?format=${format}${verified ? '&verified=true' : ''}`} download>{label}</a><span className="text-muted">{use}</span></li>)}</ul>;

export default function Data() {
  return <Page title="Adatok letöltése" lead="A nyilvános megfigyelések szabadon letölthetők kutatáshoz, oktatáshoz és természetvédelmi munkához.">
    <Notice>Minden sorban szerepel, hogy szakértő ellenőrizte-e. A nem ellenőrzött megfigyelés nem tudományosan igazolt adat, ezt a felhasználáskor is jelezd.</Notice>
    <div className="grid gap-4 sm:grid-cols-2">
      <Panel><h2 className="mb-3">Szakértőileg ellenőrzött adatok</h2><Downloads verified /></Panel>
      <Panel><h2 className="mb-3">Minden megfigyelés</h2><Downloads verified={false} /></Panel>
    </div>
    <h2 className="mt-8 mb-2">Mit tartalmaz?</h2>
    <ul className="list-disc space-y-1 pl-5"><li>Az eredeti válaszokat, a megfigyelés és a beküldés idejét, a koordináták pontosságát</li><li>A szakértő által megadott típust, élőhelytípust, ökológiai állapotot és indoklást</li>
      <li>Az érzékeny helyeknél csak kb. 10 km pontosságú koordinátát, leírás nélkül</li><li>Szabad szöveget és nevet csak ellenőrzött, nem érzékeny megfigyelésnél</li></ul>
    <h2 className="mt-6 mb-2">Licenc</h2>
    <p>Az adatok a <a href="https://creativecommons.org/licenses/by/4.0/deed.hu">CC BY 4.0</a> licenc szerint használhatók. Forrásként ezt írd: „WaterMap Hungary, közösségi megfigyelések, letöltve: [dátum]”.</p>
  </Page>;
}
