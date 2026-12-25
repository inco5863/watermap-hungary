/** The demo: the real pages of the app, with invented data and a server that lives in the browser. */
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Data from '@/app/adatok/page';
import Privacy from '@/app/adatvedelem/page';
import Report from '@/app/bejelentes/page';
import Site from '@/app/helyszin/page';
import NotFound from '@/app/not-found';
import Home from '@/app/page';
import Own from '@/app/sajat/page';
import Expert from '@/app/szakertoi/page';
import Map from '@/app/terkep/page';
import { Background, Footer, Header } from '@/components/chrome';
import { setOwnReports } from '@/lib/device';
import { answer } from './api';
import Link, { useHash, usePathname } from './next';

const PAGES: Record<string, () => React.ReactNode> = { '/': Home, '/terkep/': Map, '/bejelentes/': Report, '/helyszin/': Site, '/sajat/': Own, '/adatok/': Data, '/adatvedelem/': Privacy, '/szakertoi/': Expert };

function Demo() {
  const hash = useHash(), path = usePathname(), Page = PAGES[path] ?? NotFound;
  const [message, setMessage] = useState('');
  useEffect(() => {
    setMessage('');
    const click = (e: MouseEvent) => { // files and large pictures come from the real server only
      const href = (e.target as Element).closest?.('a')?.getAttribute('href') ?? '';
      if (/^(\/api\/|data:|blob:)/.test(href)) { e.preventDefault(); setMessage('A letöltés és a kép megnyitása a bemutatóban nem működik.'); }
    };
    addEventListener('click', click);
    return () => removeEventListener('click', click);
  }, [hash]);
  return <>
    <aside className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 bg-ink px-4 py-2 text-sm text-white [&_a]:font-semibold [&_a]:text-white">
      <span className="grow"><strong>Bemutató, minden adat kitalált.</strong><span className="max-sm:hidden"> Amit itt beküldesz, nem jut el sehová, és újratöltéskor eltűnik.</span></span>
      <Link href="/terkep/">Lakossági térkép</Link><Link href="/szakertoi/">Szakértői felület</Link>
      <span role="status" className="w-full font-semibold empty:hidden">{message}</span>
    </aside>
    <Header /><Background /><Page key={hash} /><Footer />
  </>;
}

const real = window.fetch;
window.fetch = async (input, init) => typeof input === 'string' && input.startsWith('/api/') ? answer(input, init) : real(input, init);
setOwnReports([]); // reports of an earlier visit are gone with the page
createRoot(document.getElementById('app')!).render(<Demo />);
