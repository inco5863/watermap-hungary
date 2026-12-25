'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SERVER } from '@/lib/server';
import { sendWaiting } from '@/lib/device';

const PAGES = [['/terkep/', 'Térkép'], ['/sajat/', 'Saját bejelentéseim'], ['/adatok/', 'Adatok']];

export function Header() {
  const path = usePathname();
  return <header className="border-b border-line bg-white pt-[env(safe-area-inset-top)]">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
      <Link href="/" className="text-lg font-bold text-ink no-underline">WaterMap <span className="text-water">Hungary</span></Link>
      <nav aria-label="Fő menü" className="flex flex-wrap gap-x-5 gap-y-1 sm:ml-auto">
        {PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className="py-1.5 text-ink no-underline hover:underline aria-[current]:font-bold aria-[current]:text-water">{label}</Link>)}
      </nav>
    </div>
  </header>;
}

export function Footer() {
  const path = usePathname();
  if (path === '/terkep/') return null; // the map fills the screen
  return <footer className="mt-auto border-t border-line px-4 py-6 text-sm text-muted">
    <p className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2"><span>A lakosság megfigyel. Az AI segít. A szakértő ellenőriz. Az ember dönt.</span>{SERVER ? <a href={`${SERVER}/szakertoi/`}>Szakértői belépés</a> : <Link href="/szakertoi/">Szakértői belépés</Link>}<Link href="/adatvedelem/">Adatvédelem</Link><a href="https://github.com/inco5863/watermap-hungary">Forráskód (AGPL-3.0)</a></p>
  </footer>;
}

/** Makes the app installable, and sends the reports that were made without a connection. */
export function Background() {
  const [sent, setSent] = useState(0);
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && !SERVER) navigator.serviceWorker?.register('/sw.js').catch(() => {});
    const work = () => { sendWaiting().then((n) => n && setSent(n), () => {}); };
    work();
    window.addEventListener('online', work);
    return () => window.removeEventListener('online', work);
  }, []);
  return <p role="status" className="bg-verified-soft px-4 py-2 text-verified empty:hidden">{sent > 0 && `Elküldtük a telefonon várakozó bejelentést (${sent} db). Köszönjük!`}</p>;
}
