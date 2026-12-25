import type { Metadata } from 'next';
import { ExpertPage } from '@/components/expert-page';

export const metadata: Metadata = { title: 'Szakértői felület', robots: { index: false } };
export default function Page() { return <ExpertPage />; }
