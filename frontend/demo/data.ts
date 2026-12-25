/** Invented example data. The places are arbitrary points, nothing here describes a real site, person or measurement. */
import type { Answers, Status } from '@/lib/types';

export const SITES: { lat: number; lng: number; sensitive?: true }[] = [
  { lat: 46.8123, lng: 19.4312 }, { lat: 47.4461, lng: 20.8874 }, { lat: 46.5217, lng: 17.8433 }, { lat: 47.9034, lng: 21.7341 }, { lat: 47.2816, lng: 17.2254 },
  { lat: 46.6348, lng: 20.6127 }, { lat: 47.6127, lng: 19.9218, sensitive: true }, { lat: 46.2371, lng: 18.4746 }, { lat: 47.1289, lng: 18.7165 }, { lat: 47.7342, lng: 20.4419 },
  { lat: 46.9465, lng: 16.8021 }, { lat: 47.0938, lng: 21.3276 }, { lat: 46.4152, lng: 19.1093 },
];

export type Seed = {
  site: number; days: number; category: string; answers: Answers; description: string; observer?: string; photos?: 0 | 1 | 2 | 3; accuracy?: number | null;
  status?: Status; habitat?: string; condition?: string; text?: [reasoning: string, hydrology?: string, ecology?: string, task?: string];
};
/** `days`: how long ago. The first site shows a place that several people returned to. */
export const REPORTS: Seed[] = [
  { site: 1, days: 610, category: 'existing', answers: { water: 'open', extent: 'large', vegetation: 'reeds', tussocks: 'no', memory: 'recent', season: 'most' }, description: 'Nádas szélű, összefüggő víz. Sok béka szólt.', observer: 'Minta Anna',
    status: 'verified', habitat: 'reedbed', condition: 'good', text: ['A képek és a válaszok egybevágnak, a nádas és a nyílt víz jól felismerhető.', 'Tavaszi, összefüggő vízborítás látszik.', 'Zárt, egészséges nádszegély.'] },
  { site: 1, days: 245, category: 'existing', answers: { change: 'drier', water: 'patches', extent: 'medium', vegetation: 'reeds', tussocks: 'no', soil: 'mud', drying: ['waterline'], memory: 'recent', season: 'spring' }, description: 'A víz már csak foltokban áll, a parton látszik a régi vízszint.', observer: 'Minta Béla',
    status: 'verified', habitat: 'reedbed', condition: 'moderate', text: ['A korábbi képpel összevetve a vízborítás csökkenése látható.', 'A vízborítás foltokra szakadt, a csökkenés oka a képekből nem állapítható meg.', 'A nádas még összefüggő, a szegélye ritkul.'] },
  { site: 1, days: 6, category: 'drying', answers: { change: 'drier', water: 'dry', vegetation: 'reeds', tussocks: 'no', soil: 'cracked', drying: ['dead_reeds', 'waterline'], memory: 'recent', season: 'spring' }, description: 'Idén először teljesen száraz. A meder repedezett, a nád egy része elszáradt.', observer: 'Minta Anna' },
  { site: 2, days: 5, category: 'former', answers: { water: 'dry', vegetation: 'grass', tussocks: 'yes', soil: 'salty', drying: ['bed'], memory: 'old', season: 'gone' }, description: 'A nagyapám szerint itt régen kacsáztak. Fehéres foltok vannak a talajon.', photos: 2 },
  { site: 3, days: 34, category: 'channel', answers: { water: 'patches', extent: 'small', vegetation: 'grass', tussocks: 'no', soil: 'mud', memory: 'recent', season: 'rain' }, description: 'Mély árok húzódik a rét szélén, eső után gyorsan elviszi a vizet.', status: 'field_check',
    text: ['A képekből nem dönthető el, hogy az árok jelenleg is működik-e.', '', '', 'Az árok mélységének és lejtésének felmérése csapadékos időszakban.'] },
  { site: 4, days: 3, category: 'retention', answers: { water: 'moist', vegetation: 'grass', tussocks: 'yes', soil: 'mud', drying: ['none'], memory: 'recent', season: 'spring' }, description: 'Lapos mélyedés a legelőn, tavasszal hetekig megáll benne a víz.', observer: 'Minta Csilla' },
  { site: 5, days: 120, category: 'temporary', answers: { water: 'patches', extent: 'medium', vegetation: 'crops', soil: 'mud', memory: 'recent', season: 'spring' }, description: 'Vetésben álló víz, minden tavasszal ugyanitt.', status: 'verified', habitat: 'temporary', condition: 'undetermined',
    text: ['Az időszakos vízállás a képeken egyértelmű.', 'Rendszeres tavaszi vízállás, tartósságáról nincs mérés.', 'Szántóföldi környezet, az élőhelyi érték a képekből nem ítélhető meg.'] },
  { site: 5, days: 9, category: 'temporary', answers: { change: 'drier', water: 'moist', vegetation: 'crops', soil: 'firm', memory: 'recent', season: 'spring' }, description: 'Most nincs víz, de a talaj még nyirkos.', photos: 1 },
  { site: 6, days: 18, category: 'degraded', answers: { water: 'dry', vegetation: 'bare', soil: 'firm', drying: ['shells', 'bed'], memory: 'old', season: 'gone' }, description: 'Üres meder, csigahéjakkal és építési törmelékkel.', status: 'in_review', text: [''] },
  { site: 7, days: 12, category: 'biodiversity', answers: { water: 'patches', extent: 'small', vegetation: 'grass', tussocks: 'yes' }, description: 'Ritkának tűnő virág nagyobb foltban. A pontos hely nem nyilvános.', observer: 'Minta Dávid' },
  { site: 8, days: 2, category: 'restoration', answers: { water: 'dry', vegetation: 'grass', tussocks: 'no', soil: 'cracked', drying: ['bed'], memory: 'old', season: 'gone' }, description: 'Régi, feltöltődött meder. Jó lenne, ha szakember megnézné.', photos: 2 },
  { site: 9, days: 75, category: 'existing', answers: { water: 'open', extent: 'medium', vegetation: 'trees', memory: 'recent', season: 'most' }, description: 'Fákkal körülvett, csendes tó.', observer: 'Minta Emese', status: 'verified', habitat: 'open_water', condition: 'good',
    text: ['A nyílt vízfelület és a fás szegély a képeken felismerhető.', 'A képek készítésekor telt meder.', 'Természetközeli, fás part.'] },
  { site: 10, days: 1, category: 'drying', answers: { water: 'moist', vegetation: 'reeds', tussocks: 'yes', soil: 'mud', drying: ['dead_reeds'], memory: 'recent', season: 'most' }, description: 'A nádas közepén eltűnt a víz, a szélén még nedves.' },
  { site: 11, days: 50, category: 'unsure', answers: { water: 'unknown', vegetation: 'trees' }, description: '', photos: 0, accuracy: null, status: 'rejected', text: ['Kép és leírás nélkül a megfigyelés nem értékelhető.'] },
  { site: 12, days: 4, category: 'temporary', answers: { water: 'patches', extent: 'large', vegetation: 'grass', tussocks: 'no', soil: 'mud', memory: 'never' }, description: 'A nagy eső után tóvá állt össze a legelő mély része.' },
  { site: 13, days: 200, category: 'existing', answers: { water: 'open', extent: 'large', vegetation: 'reeds', tussocks: 'yes', memory: 'recent', season: 'most' }, description: 'Gyékényes, zsombékos tópart.', status: 'verified', habitat: 'sedge', condition: 'good',
    text: ['A zsombékos szerkezet a közeli képen jól látszik.', 'Tartós vízborításra utaló növényzet.', 'Fajgazdagnak tűnő szegély, faji szintű adat nincs.'] },
  { site: 13, days: 8, category: 'existing', answers: { change: 'same', water: 'open', extent: 'large', vegetation: 'reeds', tussocks: 'yes', memory: 'recent', season: 'most' }, description: 'Ugyanolyan szép, mint tavasszal.', observer: 'Minta Ferenc' },
];
