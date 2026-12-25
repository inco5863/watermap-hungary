import type { Metadata } from 'next';
import { MapPage } from '@/components/map-page';

export const metadata: Metadata = { title: 'Térkép' };
export default function Page() { return <MapPage />; }
