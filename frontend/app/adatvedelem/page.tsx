import type { Metadata } from 'next';
import Link from 'next/link';
import { Controller } from '@/components/controller';
import { Page } from '@/components/ui';

export const metadata: Metadata = { title: 'Adatvédelem' };
export default function Privacy() {
  return <Page title="Adatvédelmi tájékoztató">
    <div className="space-y-3 [&_h2]:mt-6 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <Controller />
      <h2>Milyen adatot kezelünk?</h2>
      <ul>
        <li><strong>A megfigyelés adatait:</strong> hely, időpont, válaszok, típus, valamint a leírás és a képek, ha megadod őket.</li>
        <li><strong>A nevedet,</strong> ha megadod. Regisztráció nincs, e-mail-címet és telefonszámot nem kérünk.</li>
        <li><strong>A képek rejtett adatait</strong> (például a készülék típusát), ha a képben benne vannak. Ezeket csak szakértő láthatja, a nyilvános másolatból kihagyjuk.</li>
        <li><strong>A szakértők, moderátorok és adminisztrátorok</strong> nevét, szervezetét és döntéseit.</li>
      </ul>
      <p>Az alkalmazás nem menti el az IP-címedet, nem használ követő sütit, és nem mér látogatottságot. Egyetlen sütit használ, azt is csak a szakértői bejelentkezéshez.</p>
      <h2>Mire használjuk?</h2>
      <p>A magyarországi vizes élőhelyek megfigyelésére, kutatására és védelmére. A megfigyelés adatait, a nevedet és a képeidet a hozzájárulásod alapján kezeljük, amelyet bármikor visszavonhatsz.</p>
      <h2>Mi lesz nyilvános?</h2>
      <ul>
        <li>Beküldés után azonnal: a hely, az időpont, a típus és a válaszok.</li>
        <li>Szakértői ellenőrzés után: a leírás, a képek és a neved is.</li>
        <li>Érzékeny helynél: csak egy kb. 10 km-es terület, az időpont, a típus és a válaszok.</li>
      </ul>
      <p>A nyilvános adatok letölthetők. Amit valaki már letöltött, azt nem tudjuk visszahívni.</p>
      <h2>Kinek adjuk át?</h2>
      <ul>
        <li>A háttértérképet az OpenStreetMap kiszolgálója küldi, ezért a térkép megnyitásakor látja az IP-címedet.</li>
        <li>Ha be van kapcsolva a felhő alapú AI-támogatás, az Anthropic megkapja a válaszokat, a leírást és a képeket. A nevedet és a pontos helyet nem. Az űrlap küldés előtt jelzi, ha ez be van kapcsolva.</li>
      </ul>
      <h2>Meddig őrizzük?</h2>
      <p>A megfigyeléseket hosszú távú ökológiai kutatáshoz őrizzük meg. A nevedet, a leírást és a képeket addig, amíg nem kéred a törlésüket.</p>
      <h2>Hogyan törölheted?</h2>
      <p>A <Link href="/sajat/">Saját bejelentéseim</Link> oldalon, fiók és indoklás nélkül. Visszavonáskor a neved, a leírás, a képek és az ezekből készült AI-szövegek végleg törlődnek. A hely és a válaszok név nélkül, nem nyilvánosan megmaradnak. Ha már nincs meg a törlési kódod, írj az adatkezelőnek.</p>
      <h2>Milyen jogaid vannak?</h2>
      <p>Tájékoztatást, hozzáférést, helyesbítést, törlést, korlátozást és adathordozást kérhetsz az adatkezelőtől. Panaszt a <a href="https://www.naih.hu">Nemzeti Adatvédelmi és Információszabadság Hatóságnál</a> tehetsz.</p>
      <h2>Ha nem vagy még 16 éves</h2>
      <p>A nevedet és képet csak a szülőd vagy a gyámod hozzájárulásával adj meg.</p>
    </div>
  </Page>;
}
