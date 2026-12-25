import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WaterMap Hungary', short_name: 'WaterMap', description: 'Vizes élőhelyek közösségi megfigyelése', lang: 'hu', start_url: '/', display: 'standalone',
    background_color: '#f4f6f1', theme_color: '#0b6374',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    shortcuts: [{ name: 'Új megfigyelés', url: '/bejelentes/' }, { name: 'Térkép', url: '/terkep/' }, { name: 'Szakértői felület', url: '/szakertoi/' }],
  };
}
