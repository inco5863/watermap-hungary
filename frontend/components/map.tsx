'use client';
import type { FeatureCollection } from 'geojson';
import type * as MapLibre from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { MAP_WORKER, OUTLINE, PLACE_ZOOM, WATERS } from '@/lib/server';
import { CHANGES, LAYERS, STATUS_LOOKS, type Look } from '@/lib/sites';

type Point = { site_id: number; lat: number; lng: number; kind: string; sensitive: boolean };

const STYLE: MapLibre.StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap közreműködők</a>' },
    waters: { type: 'geojson', data: WATERS },
    country: { type: 'geojson', data: OUTLINE },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#e3ebe5' } },
    { id: 'rivers', type: 'line', source: 'waters', paint: { 'line-color': '#8fc3d0', 'line-width': 2 } },
    { id: 'lakes', type: 'fill', source: 'waters', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#8fc3d0' } },
    { id: 'osm', type: 'raster', source: 'osm' }, // covers the two above once its tiles arrive
    { id: 'country', type: 'line', source: 'country', paint: { 'line-color': '#0b6374', 'line-width': 2 } },
  ],
};
const HUNGARY: MapLibre.LngLatBoundsLike = [[16.09, 45.74], [22.88, 48.59]];

async function createMap(container: HTMLElement, left: number) {
  const lib = await import('maplibre-gl');
  lib.setWorkerUrl(MAP_WORKER);
  const map = new lib.Map({ container, style: STYLE, bounds: HUNGARY, fitBoundsOptions: { padding: { top: 12, right: 12, bottom: 12, left } }, maxZoom: 18, dragRotate: false, pitchWithRotate: false,
    locale: { 'NavigationControl.ZoomIn': 'Nagyítás', 'NavigationControl.ZoomOut': 'Kicsinyítés', 'AttributionControl.ToggleAttribution': 'Források', 'Map.Title': 'Térkép' } });
  map.touchZoomRotate.disableRotation();
  map.addControl(new lib.NavigationControl({ showCompass: false }), 'top-left');
  await new Promise((done) => map.once('style.load', done)); // sources and layers can only be added after this
  return { lib, map };
}

/** Creates the map once, and removes it with the page. `error` is set when this browser cannot show one. */
function useMap(left = 12) {
  const box = useRef<HTMLDivElement>(null);
  const [made, setMade] = useState<{ lib: typeof MapLibre; map: MapLibre.Map }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let map: MapLibre.Map | undefined, gone = false;
    createMap(box.current!, left).then((m) => { map = m.map; if (gone) map.remove(); else setMade(m); }).catch((e) => { console.error(e); setError(true); });
    return () => { gone = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { box, made, error };
}
const Broken = ({ children }: { children: string }) => <p className="absolute inset-x-4 top-20 rounded-lg bg-open-soft p-4">{children}</p>;

function drawIcon({ color, sign }: Look, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!, r = size / 2;
  c.beginPath(); c.arc(r, r, r - 3, 0, 7); c.fillStyle = color; c.fill();
  c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke();
  c.fillStyle = '#fff'; c.font = `bold ${size * 0.55}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(sign, r, r + 2);
  return c.getImageData(0, 0, size, size);
}
export const Sign = ({ look }: { look: Look }) => <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: look.color }}>{look.sign}</span>;

const points = (sites: Point[]): FeatureCollection => ({ type: 'FeatureCollection', features: sites.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: { id: s.site_id, kind: s.kind } })) });
/** A sensitive site is only known to be somewhere in its cell, so the whole cell is drawn. */
const cells = (sites: Point[]): FeatureCollection => ({ type: 'FeatureCollection', features: sites.filter((s) => s.sensitive).map(({ lat, lng }) => {
  const [w, e, n, t] = [lng - 0.05, lng + 0.05, lat - 0.05, lat + 0.05];
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, n], [e, n], [e, t], [w, t], [w, n]]] } };
}) });

export function SiteMap({ sites, onOpen, left }: { sites: Point[]; onOpen: (siteId: number) => void; left: number }) {
  const { box, made, error } = useMap(left);
  const [ready, setReady] = useState<MapLibre.Map>();
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    if (!made) return;
    const { map } = made;
    for (const [name, look] of Object.entries({ ...LAYERS, ...CHANGES, ...STATUS_LOOKS })) map.addImage(name, drawIcon(look, 52), { pixelRatio: 2 });
    map.addSource('cells', { type: 'geojson', data: cells([]) });
    map.addSource('sites', { type: 'geojson', data: points([]) });
    map.addLayer({ id: 'cells', type: 'fill', source: 'cells', paint: { 'fill-color': '#5a3d8a', 'fill-opacity': 0.15, 'fill-outline-color': '#5a3d8a' } });
    map.addLayer({ id: 'sites', type: 'symbol', source: 'sites', layout: { 'icon-image': ['get', 'kind'], 'icon-allow-overlap': true, 'symbol-sort-key': ['case', ['==', ['get', 'kind'], 'verified'], 1, 0] } });
    map.on('click', 'sites', (e) => open.current(e.features![0].properties.id));
    map.on('mouseenter', 'sites', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'sites', () => { map.getCanvas().style.cursor = ''; });
    setReady(map);
  }, [made]);
  useEffect(() => {
    if (!ready) return;
    ready.getSource<MapLibre.GeoJSONSource>('sites')!.setData(points(sites));
    ready.getSource<MapLibre.GeoJSONSource>('cells')!.setData(cells(sites));
  }, [ready, sites]);
  return <><div ref={box} className="absolute inset-0 bg-[#e3ebe5]" />{error && <Broken>A térkép ebben a böngészőben nem jeleníthető meg. A helyszínek listája és a bejelentés így is használható.</Broken>}</>;
}

/** A small map with one marker. Without onPick the place cannot be changed. */
export function PlaceMap({ place, onPick }: { place: { lat: number; lng: number } | null; onPick?: (lat: number, lng: number) => void }) {
  const { box, made, error } = useMap();
  const marker = useRef<MapLibre.Marker>(undefined), pick = useRef(onPick), picked = useRef(false);
  pick.current = onPick;
  useEffect(() => { made?.map.on('click', (e) => { picked.current = true; pick.current?.(e.lngLat.lat, e.lngLat.lng); }); }, [made]);
  useEffect(() => {
    if (!made) return;
    if (!place) { marker.current?.remove(); marker.current = undefined; return; }
    marker.current ??= new made.lib.Marker({ color: '#b3540a' }).setLngLat([place.lng, place.lat]).addTo(made.map);
    marker.current.setLngLat([place.lng, place.lat]);
    if (!picked.current) made.map.jumpTo({ center: [place.lng, place.lat], zoom: PLACE_ZOOM }); // the map stays still under a finger
    picked.current = false;
  }, [made, place]);
  return <div className="relative my-2 h-60 overflow-hidden rounded-lg border border-edge"><div ref={box} className="absolute inset-0 bg-[#e3ebe5]" />{error && <Broken>A térkép nem jeleníthető meg, de a saját helyzeted használható.</Broken>}</div>;
}
