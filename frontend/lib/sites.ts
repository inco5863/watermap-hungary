/** Turns the list of observations into the points on the map: filtering, layers, comparison of two periods. */
import type { MapObservation, Status } from './types';

export type Look = { label: string; color: string; sign: string };
export const LAYERS: Record<string, Look> = {
  verified: { label: 'Szakértőileg ellenőrzött helyszínek', color: '#17693a', sign: '✓' },
  existing: { label: 'Meglévő vizes élőhelyek', color: '#0b6374', sign: '≈' },
  drying: { label: 'Kiszáradó és leromlott élőhelyek', color: '#b3540a', sign: '!' },
  former: { label: 'Korábbi vízborítási megfigyelések', color: '#5a4fa3', sign: '○' },
  restoration: { label: 'Potenciális helyreállítási területek', color: '#a12a6b', sign: '+' },
  other: { label: 'Egyéb lakossági megfigyelések', color: '#55685f', sign: '?' },
};
export const CHANGES: Record<string, Look> = {
  wetter: { label: 'Több víz', color: '#0b6374', sign: '▲' },
  drier: { label: 'Kevesebb víz', color: '#b3540a', sign: '▼' },
  same: { label: 'Hasonló', color: '#55685f', sign: '=' },
};
/** The expert's own map shows how far the review of each report is. */
export const STATUS_LOOKS: Record<string, Look> = {
  'status-unverified': { label: 'Nem ellenőrzött', color: '#8a4b00', sign: '!' },
  'status-in_review': { label: 'Ellenőrzés alatt', color: '#0b6374', sign: '…' },
  'status-field_check': { label: 'Terepi vizsgálat kell', color: '#5a3d8a', sign: '?' },
  'status-verified': { label: 'Ellenőrzött', color: '#17693a', sign: '✓' },
  'status-rejected': { label: 'Elutasított', color: '#a12622', sign: '×' },
};
const THEME: Record<string, string> = { existing: 'existing', drying: 'drying', degraded: 'drying', former: 'former', retention: 'restoration', restoration: 'restoration' };
const WETNESS: Record<string, number> = { dry: 0, moist: 1, patches: 2, open: 3 };

export type Period = [from: string, to: string];
export type Filter = { category: string; status: Status | ''; period: Period };
export type MapSite = MapObservation & { count: number; kind: string };

const inPeriod = (o: MapObservation, [from, to]: Period) => (!from || o.observed_at.slice(0, 10) >= from) && (!to || o.observed_at.slice(0, 10) <= to);
const bySite = (list: MapObservation[]) => {
  const groups = new Map<number, MapObservation[]>();
  for (const o of list) groups.get(o.site_id)?.push(o) ?? groups.set(o.site_id, [o]);
  return [...groups.values()];
};

/** The list arrives oldest first, so the last observation of a site is its newest. */
export function sitesFor(observations: MapObservation[], { category, status, period }: Filter): MapSite[] {
  return bySite(observations.filter((o) => (!category || o.category === category) && (!status || o.status === status) && inPeriod(o, period))).map((all) => {
    const last = all.at(-1)!;
    const kind = all.some((o) => o.status === 'verified') ? 'verified' : THEME[last.category] ?? (['recent', 'old'].includes(last.memory ?? '') ? 'former' : 'other');
    return { ...last, count: all.length, kind };
  });
}

/** Compares the newest answer about water in each period. Sites without an answer in both are left out. */
export function compareSites(observations: MapObservation[], { category, status, period }: Filter, other: Period): MapSite[] {
  return bySite(observations.filter((o) => o.water && o.water in WETNESS && (!category || o.category === category) && (!status || o.status === status))).flatMap((all) => {
    const a = all.findLast((o) => inPeriod(o, period)), b = all.findLast((o) => inPeriod(o, other));
    if (!a || !b || a === b) return [];
    const change = WETNESS[b.water!] - WETNESS[a.water!];
    return [{ ...b, count: all.length, kind: change > 0 ? 'wetter' : change < 0 ? 'drier' : 'same' }];
  });
}
