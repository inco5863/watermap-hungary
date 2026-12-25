/** Takes the place of lib/server.ts in the demo. */
import hungary from '@/public/hungary.json';
import waters from '@/public/waters.json';
import { photoUrl } from './api';

export const SERVER = '';
export { photoUrl };
declare const WORKER_CODE: string; // put in by build.mjs
export const MAP_WORKER = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'text/javascript' }));
export { hungary as OUTLINE, waters as WATERS };
export const PLACE_ZOOM = 8; // an invented report must not point at somebody's real field
