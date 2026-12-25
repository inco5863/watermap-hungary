import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Background, Footer, Header } from '@/components/chrome';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'WaterMap Hungary', template: '%s | WaterMap Hungary' },
  description: 'Közösségi térkép Magyarország vizes élőhelyeiről és a természetes vízvisszatartás lehetőségeiről.',
};
export const viewport: Viewport = { themeColor: '#0b6374', viewportFit: 'cover' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="hu"><body className="flex min-h-dvh flex-col"><Header /><Background />{children}<Footer /></body></html>;
}
