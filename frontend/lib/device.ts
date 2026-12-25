/** What this phone or computer remembers: reports waiting for a connection, the unfinished report, and the own reports with their keys. */
import { api, ApiError } from './api';
import type { Answers, PhotoKind } from './types';

export type SiteRef = { id: number; code: string; lat: number; lng: number };
export type DraftPhoto = { file: Blob; taken_at: string; lat?: number; lng?: number };
export type Draft = {
  key: string; step: string; answers: Answers; photos: Partial<Record<PhotoKind, DraftPhoto>>; site: SiteRef | null;
  place: { lat: number; lng: number; accuracy: number | null } | null;
  category?: string; description: string; observer: string; observed_at: string; sensitive: boolean; licence_accepted: boolean;
};
export type Waiting = { draft: Draft; error?: string };
export type OwnReport = { id: number; key: string; site: SiteRef; category: string; observed_at: string };

// --- IndexedDB, because photos do not fit into localStorage ---
function store<T>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open('watermap', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('items');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('items', mode), request = action(tx.objectStore('items'));
      tx.oncomplete = () => { open.result.close(); done(request.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); fail(tx.error); };
    };
  });
}
export const loadDraft = () => store<Draft | undefined>('readonly', (s) => s.get('draft')).catch(() => undefined);
export const saveDraft = (draft: Draft) => store('readwrite', (s) => s.put(draft, 'draft')).catch(() => {});
export const clearDraft = () => store('readwrite', (s) => s.delete('draft')).catch(() => {});

export const listWaiting = () => store<Waiting[]>('readonly', (s) => s.getAll(IDBKeyRange.bound('waiting:', 'waiting:\uffff'))).catch(() => []);
export const removeWaiting = (key: string) => store('readwrite', (s) => s.delete(`waiting:${key}`));
const putWaiting = (item: Waiting) => store('readwrite', (s) => s.put(item, `waiting:${item.draft.key}`));

// --- own reports ---
const OWN = 'watermap-own-reports';
export function ownReports(): OwnReport[] {
  try { return JSON.parse(localStorage.getItem(OWN) ?? '[]'); } catch { return []; }
}
export function setOwnReports(list: OwnReport[]) {
  try { localStorage.setItem(OWN, JSON.stringify(list)); } catch { /* private mode: the person still sees the key on the screen */ }
}

// --- sending ---
export type Saved = { id: number; site_id: number; site_code: string };
async function post(d: Draft): Promise<Saved> {
  const { lat, lng, accuracy } = d.place!, form = new FormData();
  form.set('report', JSON.stringify({
    key: d.key, lat, lng, accuracy, site_id: d.site?.id ?? null, category: d.category, answers: d.answers, description: d.description, observer: d.observer,
    observed_at: new Date(d.observed_at).toISOString(), sensitive: d.sensitive, licence_accepted: d.licence_accepted,
    photos: Object.fromEntries(Object.entries(d.photos).map(([kind, p]) => [kind, { taken_at: p.taken_at, lat: p.lat ?? null, lng: p.lng ?? null }])),
  }));
  for (const [kind, p] of Object.entries(d.photos)) form.set(kind, p.file, kind);
  const saved = await api<Saved>('/api/observations', { body: form });
  const site = d.site ?? { id: saved.site_id, code: saved.site_code, lat, lng };
  setOwnReports([{ id: saved.id, key: d.key, site, category: d.category!, observed_at: d.observed_at }, ...ownReports().filter((r) => r.key !== d.key)]);
  return saved;
}
const temporary = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status >= 500);

/** Sends a report. Without a connection it is kept on the device and null is returned. */
export async function send(draft: Draft): Promise<Saved | null> {
  try { return await post(draft); } catch (e) {
    if (!temporary(e)) throw e;
    await putWaiting({ draft }).catch(() => { throw new Error('Nincs kapcsolat, és a készülék sem tudta elmenteni a bejelentést. Hagyd nyitva az oldalt, és próbáld újra később.'); });
    return null;
  }
}

/** Sends what is waiting. The key in each report stops the server saving one twice, and the lock stops two tabs racing. */
export async function sendWaiting(): Promise<number> {
  const work = async () => {
    let sent = 0;
    for (const { draft } of await listWaiting()) {
      try {
        await post(draft);
        await removeWaiting(draft.key);
        sent++;
      } catch (e) {
        if (temporary(e)) break;
        await putWaiting({ draft, error: (e as Error).message });
      }
    }
    return sent;
  };
  return navigator.locks ? navigator.locks.request('watermap-send', work) : work();
}
