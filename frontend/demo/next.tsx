/** Takes the place of next/link and next/navigation in the demo: every page lives in one file, and the address is after the # sign. */
import { useSyncExternalStore, type ComponentProps } from 'react';

declare global { var demoSearch: string } // build.mjs makes the pages read this instead of location.search
const page = () => decodeURIComponent(location.hash.slice(1)).split('-');
const read = () => { const id = page()[1]; if (id) globalThis.demoSearch = `?id=${Number(id)}`; };
globalThis.demoSearch = '';
read();

export function go(href: string) {
  const { pathname, searchParams, search } = new URL(href, 'https://demo.invalid');
  globalThis.demoSearch = search;
  location.hash = [pathname.replaceAll('/', ''), searchParams.get('id')].filter(Boolean).join('-');
  scrollTo(0, 0);
}
const subscribe = (changed: () => void) => { const listen = () => { read(); changed(); }; addEventListener('hashchange', listen); return () => removeEventListener('hashchange', listen); };
export const useHash = () => useSyncExternalStore(subscribe, () => location.hash);
export const usePathname = () => { useHash(); return page()[0] ? `/${page()[0]}/` : '/'; };
export const useRouter = () => ({ push: go });
export default function Link({ href, target: _, ...props }: ComponentProps<'a'> & { href: string }) {
  return <a href={`#${href.split('?')[0].replaceAll('/', '')}`} onClick={(e) => { e.preventDefault(); go(href); }} {...props} />;
}
