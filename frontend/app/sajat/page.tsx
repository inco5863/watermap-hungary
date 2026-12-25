import type { Metadata } from 'next';
import { OwnReports } from '@/components/own-reports';
import { Page } from '@/components/ui';

export const metadata: Metadata = { title: 'Saját bejelentéseim' };
export default function Own() {
  return <Page title="Saját bejelentéseim" lead="Ezt a listát csak ez a készülék ismeri. Itt törölheted a nevedet, vagy visszavonhatod a bejelentésedet."><OwnReports /></Page>;
}
