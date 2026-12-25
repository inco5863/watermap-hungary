import Link from 'next/link';
import { Page } from '@/components/ui';

export default function NotFound() { return <Page title="Nincs ilyen oldal"><Link href="/">Vissza a kezdőoldalra</Link></Page>; }
