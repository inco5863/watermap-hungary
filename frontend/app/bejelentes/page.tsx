import type { Metadata } from 'next';
import { ReportForm } from '@/components/report-form';

export const metadata: Metadata = { title: 'Új megfigyelés' };
export default function Page() { return <ReportForm />; }
