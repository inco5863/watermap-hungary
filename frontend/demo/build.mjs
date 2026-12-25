// Builds the demo into one HTML file: npm run demo. It needs no server, so any static host or a double click opens it.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';

const here = (path) => new URL(path, import.meta.url).pathname;
const bundle = async (entry, options) => (await build({ entryPoints: [entry], bundle: true, minify: true, write: false, legalComments: 'inline', ...options })).outputFiles[0].text;
const worker = await bundle(here('../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'), { format: 'iife' });
const script = await bundle(here('main.tsx'), {
  format: 'iife', target: 'es2022', jsx: 'automatic', tsconfig: here('../tsconfig.json'),
  alias: { 'next/link': here('next.tsx'), 'next/navigation': here('next.tsx'), '@/lib/server': here('server.ts') },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SERVER': '""', 'location.search': 'demoSearch', 'navigator.serviceWorker': 'undefined', WORKER_CODE: JSON.stringify(worker) },
});
const css = here('../app/globals.css');
const { css: style } = await postcss([tailwind({ optimize: true })]).process(await readFile(css), { from: css });
const icon = (await readFile(here('../public/icon-192.png'))).toString('base64');
const html = `<!DOCTYPE html>
<html lang="hu"><head><meta charset="utf-8"><title>WaterMap Hungary bemutató</title>
<meta name="claude:search" content="A WaterMap Hungary, a magyarországi vizes élőhelyek közösségi térképének kipróbálható bemutatója kitalált adatokkal. Térkép, lépésenkénti bejelentő űrlap és szakértői ellenőrző felület. Citizen science wetland map demo.">
<meta name="description" content="Kipróbálható bemutató kitalált adatokkal: közösségi térkép Magyarország vizes élőhelyeiről.">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0b6374"><link rel="icon" href="data:image/png;base64,${icon}">
<style>:root{color-scheme:light}${style}</style></head>
<body><div id="app" class="flex min-h-dvh flex-col"></div><script>${script.replaceAll('</script', '<\\/script')}</script></body></html>
`;
await mkdir(here('../demo-out'), { recursive: true });
await writeFile(here('../demo-out/index.html'), html);
console.log(`demo-out/index.html, ${(html.length / 1e6).toFixed(1)} MB`);
