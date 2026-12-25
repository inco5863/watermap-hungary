/** The phone apps carry their own pages, so they need the full address of the server. On the website it is empty. */
export const SERVER = process.env.NEXT_PUBLIC_SERVER ?? '';
export const photoUrl = (id: number) => `${SERVER}/api/photos/${id}`;
export const MAP_WORKER = '/vendor/maplibre-gl-worker.mjs';
/** The outline, rivers and lakes (Natural Earth, public domain) keep the map usable when the tile service is down. */
export const OUTLINE: string | GeoJSON.GeoJSON = '/hungary.json', WATERS: string | GeoJSON.GeoJSON = '/waters.json';
export const PLACE_ZOOM = 15;
