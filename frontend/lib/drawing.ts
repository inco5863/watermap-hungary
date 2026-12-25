/** Small drawings that show what an answer looks like, built from the `scene` of each answer in vocabulary.json. */
import type { Scene } from './types';

const SOIL: Record<string, string> = { dry: '#cfb083', mud: '#77604a', cracked: '#cdb58f', salty: '#c9bda8', green: '#8fae66', bed: '#cfb083' };
const line = (d: string, color: string, width = 2) => `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`;
const pool = (x: number, y: number, rx: number, ry: number) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#4d9db3"/><path d="M${x - rx * 0.5} ${y}h${rx * 0.6}" stroke="#bfe3ea" stroke-width="2"/>`;
const blades = (x: number, y: number, h: number, color: string) => line(`M${x} ${y}q-2 ${-h / 2} -7 ${-h}M${x} ${y}q0 ${-h / 2} 1 ${-h * 1.15}M${x} ${y}q2 ${-h / 2} 8 ${-h * 0.9}`, color);
const spread = (n: number, fn: (x: number, i: number) => string) => Array.from({ length: n }, (_, i) => fn(8 + (i * 144) / (n - 1), i)).join('');

const PLANTS: Record<string, () => string> = {
  grass: () => spread(12, (x, i) => blades(x, 58 + ((i * 17) % 36), 9, '#4c7a34')),
  reeds: () => spread(17, (x, i) => line(`M${x} ${74 + (i % 3) * 8}V${22 + ((i * 7) % 16)}`, '#4f7d3a', 2.5) + `<ellipse cx="${x}" cy="${24 + ((i * 7) % 16)}" rx="2.6" ry="8" fill="#6b4526"/>`),
  deadreeds: () => spread(15, (x, i) => line(`M${x} 84V${40 + ((i * 7) % 14)}l${i % 2 ? 11 : -9} ${8 + (i % 3) * 4}`, '#a58a55', 2.5)),
  trees: () => [28, 74, 128].map((x, i) => `<path d="M${x - 3} 66h6V40h-6z" fill="#6b4c32"/><circle cx="${x}" cy="${32 - i * 2}" r="${17 - i}" fill="#3f7040"/>`).join(''),
  crops: () => Array.from({ length: 6 }, (_, r) => line(`M${80 + (r - 2.5) * 10} 44L${80 + (r - 2.5) * 46} 100`, '#8a6a3f', 4)).join('') + spread(11, (x, i) => blades(x, 60 + ((i * 13) % 34), 8, '#7ba23f')),
  tussocks: () => [[32, 70], [80, 84], [126, 68]].map(([x, y]) => `<path d="M${x - 17} ${y}q17 -22 34 0z" fill="#6d5a3a"/>${[-9, 0, 9].map((d) => blades(x + d, y - 8, 20, '#4c7a34')).join('')}`).join(''),
};

export function drawing({ soil, water, plants, shells, waterline, rain, close }: Scene): string {
  const ground = SOIL[soil ?? ''] ?? (plants === 'crops' ? '#b08d5b' : SOIL.green);
  const parts = [`<rect width="160" height="100" fill="#dcebf0"/><path d="M0 42q40 -7 80 -2t80 -1v61H0z" fill="${ground}"/>`];
  if (plants === 'trees' && waterline) parts.push(PLANTS.trees(), '<path d="M0 56h160" stroke="#5d4a35" stroke-width="3" stroke-dasharray="9 5"/>');
  if (soil === 'cracked') parts.push(line('M10 60l22 8 14 -10 24 12 20 -11 26 9 34 -12M32 68l-8 26M70 70l6 26M116 67l-10 28M76 82l34 3M26 84l48 -2M132 62l12 34', '#7d6444'));
  if (soil === 'salty') parts.push([[34, 62, 24, 6], [104, 58, 30, 6], [70, 82, 40, 9], [136, 86, 18, 6]].map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#fdfcf8"/>`).join(''));
  if (soil === 'mud') parts.push([[40, 66, 20, 5], [108, 80, 26, 6]].map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#5b4838"/>`).join(''));
  if (soil === 'bed') parts.push('<path d="M40 41q30 26 -10 59h100q-44 -30 -20 -60z" fill="#a98b62"/>', line('M62 60l20 6 18 -7M54 82l30 4 24 -5', '#7d6444'));
  if (water === 'open') parts.push(pool(80, 70, 72, 21));
  if (water === 'patches') parts.push(pool(38, 62, 24, 7), pool(112, 68, 32, 9), pool(60, 86, 26, 7));
  if (water === 'small') parts.push(pool(84, 78, 26, 8));
  if (plants && !waterline) parts.push(PLANTS[plants]());
  if (shells) parts.push([[36, 66], [70, 78], [104, 64], [130, 84], [52, 90]].map(([x, y]) => `<path d="M${x - 8} ${y}a8 8 0 0 1 16 0z" fill="#fff8ea" stroke="#7d6444" stroke-width="1.5"/>${line(`M${x} ${y}v-7M${x} ${y}l-5 -5M${x} ${y}l5 -5`, '#7d6444', 1)}`).join(''));
  if (rain) parts.push(line('M20 6l-4 12M50 10l-4 12M80 5l-4 12M112 10l-4 12M142 6l-4 12M34 24l-4 10M96 24l-4 10', '#3f7f96'));
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${close ? '40 48 80 50' : '0 0 160 100'}">${parts.join('')}</svg>`)}`;
}
