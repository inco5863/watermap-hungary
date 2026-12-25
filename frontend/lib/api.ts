import { useCallback, useEffect, useState } from 'react';
import { SERVER } from './server';
import type { Config } from './types';

/** status 0 means that the server could not be reached at all. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T = unknown>(path: string, options: { json?: unknown; body?: FormData } = {}): Promise<T> {
  const init: RequestInit = options.json !== undefined ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.json) }
    : options.body ? { method: 'POST', body: options.body } : {};
  let response: Response;
  try { response = await fetch(SERVER + path, init); } catch { throw new ApiError('Nincs kapcsolat a szerverrel.', 0); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error ?? 'Váratlan hiba történt. Próbáld meg újra.', response.status);
  return data as T;
}

/** Loads something when the page opens. `reload` loads it again. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: ApiError }>({ path: null });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!path) return;
    let current = true;
    api<T>(path).then((data) => current && setState({ path, data }), (error) => current && setState({ path, error }));
    return () => { current = false; };
  }, [path, round]);
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { ...(state.path === path ? state : { data: undefined, error: undefined }), reload };
}

/** The questions and names. The last copy is kept, so the report form opens without a connection. */
export function useConfig() {
  const { data, error } = useApi<Config>('/api/config');
  const [kept, setKept] = useState<Config>();
  useEffect(() => {
    try {
      if (data) localStorage.setItem('watermap-config', JSON.stringify(data));
      else if (error?.status === 0) setKept(JSON.parse(localStorage.getItem('watermap-config') ?? 'null') ?? undefined);
    } catch { /* private mode */ }
  }, [data, error]);
  return { data: data ?? kept, error: data ?? kept ? undefined : error };
}

export const when = (iso: string) => new Date(iso).toLocaleString('hu-HU', { dateStyle: 'medium', timeStyle: 'short' });
export const day = (iso: string) => new Date(iso).toLocaleDateString('hu-HU', { dateStyle: 'medium' });
