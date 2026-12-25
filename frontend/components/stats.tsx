'use client';
import { useApi } from '@/lib/api';

/** Real numbers from the database. Nothing is shown when they cannot be loaded. */
export function Stats() {
  const { data } = useApi<{ observations: number; sites: number; verified: number }>('/api/stats');
  if (!data) return <p className="mt-6 min-h-6" />;
  return <p className="mt-6 min-h-6 text-muted">{data.observations
    ? `Eddig ${data.observations.toLocaleString('hu-HU')} megfigyelés érkezett ${data.sites.toLocaleString('hu-HU')} helyszínről, ebből ${data.verified.toLocaleString('hu-HU')} szakértőileg ellenőrzött.`
    : 'Még nincs egyetlen megfigyelés sem. Legyen a tiéd az első!'}</p>;
}
