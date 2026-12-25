import Link from 'next/link';
import { Stats } from '@/components/stats';
import { button } from '@/components/ui';
import hungary from '@/public/hungary.json';

/** The outline of Hungary, filled with water lines. Drawn from the same border the server checks. */
function Country() {
  const ring = hungary.coordinates[0];
  const x = (lng: number) => ((lng - 16.05) * 88).toFixed(1), y = (lat: number) => ((48.65 - lat) * 130).toFixed(1);
  const waves = Array.from({ length: 24 }, (_, i) => `M-10 ${i * 17}` + 'q15 -7 30 0t30 0'.repeat(11));
  return <svg viewBox="0 0 608 382" className="w-full" role="img" aria-label="Magyarország körvonala vízvonalakkal kitöltve">
    <clipPath id="country"><path d={`M${ring.map(([lng, lat]) => `${x(lng)} ${y(lat)}`).join('L')}z`} /></clipPath>
    <g clipPath="url(#country)"><rect width="608" height="382" className="fill-water" />
      {waves.map((d, i) => <path key={i} d={d} fill="none" stroke="#9fd0d8" strokeWidth={i % 4 === 0 ? 2.5 : 1} opacity={0.35 + (i % 5) * 0.12} />)}</g>
  </svg>;
}

const ROLES = [
  ['A lakosság megfigyel', 'Lefényképezed a helyet, és néhány egyszerű kérdésre válaszolsz. Szaktudás és regisztráció nem kell.'],
  ['Az AI segít', 'Jelzi a hiányzó adatokat és a hasonló bejelentéseket. Csak előzetes javaslatot ad, és nélküle is minden működik.'],
  ['A szakértő ellenőriz', 'Hidrológus, ökológus vagy természetvédelmi szakember nézi át a bejelentést, és dönt a hitelességéről.'],
  ['Az ember dönt', 'Az ellenőrzött megfigyelés sem engedély beavatkozásra. Arról mindig az illetékes emberek és hatóságok döntenek.'],
];

export default function Home() {
  return <main>
    <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
      <div>
        <h1 className="text-4xl leading-tight sm:text-5xl">Mutasd meg, hol van víz, és hol hiányzik</h1>
        <p className="mt-4 max-w-prose text-lg">A WaterMap Hungary közösségi térkép a mocsarakról, lápokról, nedves rétekről és azokról a helyekről, ahol régen víz állt. A megfigyeléseid segítik a szakembereket abban, hogy megőrizzék és helyreállítsák őket.</p>
        <p className="mt-6 flex flex-wrap gap-3"><Link href="/bejelentes/" className={button(true)}>Új megfigyelés</Link><Link href="/terkep/" className={button()}>Térkép megnyitása</Link></p>
        <Stats />
      </div>
      <Country />
    </section>
    <section className="border-y border-line bg-white">
      <div className="mx-auto grid max-w-6xl gap-x-8 gap-y-6 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map(([title, text]) => <div key={title}><h2 className="mb-1 text-lg">{title}</h2><p>{text}</p></div>)}
      </div>
    </section>
    <section className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2">
      <div>
        <h2 className="mb-2">Mit érdemes jelenteni?</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Meglévő mocsarat, lápot, nádast, tavat vagy nedves rétet</li>
          <li>Kiszáradó vagy leromlott vizes helyet</li>
          <li>Területet, amelyet régen víz borított</li>
          <li>Eső vagy hóolvadás után megálló vizet</li>
          <li>Vízelvezető csatornát, régi medret, mélyedést</li>
          <li>Érdekes növényt vagy állatot (a pontos helye nem lesz nyilvános)</li>
        </ul>
        <p className="mt-3">Ha hónapokkal vagy évekkel később visszatérsz ugyanoda, látszani fog, mi változott.</p>
      </div>
      <div className="rounded-xl bg-open-soft p-5">
        <h2 className="mb-2">Vigyázz magadra és az élőhelyre</h2>
        <p>Csak szabadon látogatható, biztonságos helyről fényképezz. Ne menj vízbe, jégre, magánterületre vagy fokozottan védett területre, és ne zavard az állatokat. Távolabbról is értékes a megfigyelés, és bármelyik kép kihagyható.</p>
      </div>
    </section>
  </main>;
}
