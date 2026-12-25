import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { REPORTS, SITES } from '../demo/data.ts';
import { drawing } from '../lib/drawing.ts';
import { compareSites, sitesFor } from '../lib/sites.ts';
import { questionsFor } from '../lib/survey.ts';
import type { MapObservation } from '../lib/types.ts';

const { questions, photo_kinds } = JSON.parse(readFileSync(new URL('../../backend/app/vocabulary.json', import.meta.url), 'utf8'));

test('the next question depends on the earlier answers', () => {
  const ids = (a: Record<string, string>, revisit = false) => questionsFor(questions, a, revisit).list.map((q) => q.id);
  assert.ok(ids({ water: 'open' }).includes('extent') && !ids({ water: 'open' }).includes('soil'));
  assert.ok(!ids({ water: 'dry' }).includes('extent') && ids({ water: 'dry' }).includes('drying'));
  assert.ok(!ids({ vegetation: 'crops' }).includes('tussocks') && ids({}).includes('tussocks'));
  assert.ok(ids({ memory: 'old' }).includes('season') && !ids({ memory: 'never' }).includes('season'));
  assert.equal(ids({}, true)[0], 'change');
  assert.deepEqual(questionsFor(questions, { water: 'dry', extent: 'small' }, false).answers, { water: 'dry' });
});

test('every answer and photo has a complete drawing', () => {
  const scenes = [...questions.flatMap((q: { options: object }) => Object.values(q.options)), ...Object.values(photo_kinds)] as { scene: object }[];
  for (const { scene } of scenes) assert.doesNotMatch(decodeURIComponent(drawing(scene)), /undefined|NaN/);
});

test('sites are grouped, filtered and compared over time', () => {
  const o = (id: number, site_id: number, observed_at: string, water: string, extra = {}): MapObservation => ({ id, site_id, site_code: `WM-${site_id}`, lat: 47, lng: 19, status: 'unverified', sensitive: false, category: 'drying', observed_at, water, memory: null, ...extra });
  const list = [o(1, 1, '2025-04-01', 'open'), o(2, 2, '2025-05-01', 'dry', { status: 'verified' }), o(3, 1, '2026-04-01', 'dry')], all = { category: '', status: '', period: ['', ''] } as const;
  const filter = { ...all, period: ['', ''] as [string, string] };
  assert.deepEqual(sitesFor(list, filter).map((s) => [s.site_id, s.count, s.kind]), [[1, 2, 'drying'], [2, 1, 'verified']]);
  assert.deepEqual(sitesFor(list, { ...filter, status: 'verified' }).map((s) => s.site_id), [2]);
  assert.deepEqual(compareSites(list, { ...filter, period: ['2025-01-01', '2025-12-31'] }, ['2026-01-01', '']).map((s) => [s.site_id, s.kind]), [[1, 'drier']]);
  assert.deepEqual(compareSites(list, filter, ['', '']), []); // the same observation is not a change
});

test('the invented reports of the demo could be sent with the real form', () => {
  const [ring] = JSON.parse(readFileSync(new URL('../public/hungary.json', import.meta.url), 'utf8')).coordinates as [number, number][][];
  const inside = (x: number, y: number) => ring.reduce((r, [a, b], i) => { const [c, d] = ring[(i + 1) % ring.length]; return (b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a ? !r : r; }, false);
  for (const s of SITES) assert.ok(inside(s.lng, s.lat), JSON.stringify(s));
  for (const r of REPORTS) {
    assert.deepEqual(questionsFor(questions, r.answers, 'change' in r.answers).answers, r.answers, r.description);
    for (const [id, a] of Object.entries(r.answers)) for (const v of [a].flat()) assert.ok(v === 'unknown' || v in questions.find((q: { id: string }) => q.id === id).options, `${id}: ${v}`);
  }
});
