import type { ComponentProps, ReactNode } from 'react';
import type { Config, Status } from '@/lib/types';

const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 font-semibold no-underline disabled:cursor-wait disabled:opacity-60';
export const button = (primary = false) => `${BUTTON} ${primary ? 'border-water bg-water text-white hover:bg-water-dark' : 'border-line bg-white text-ink hover:border-edge'}`;
export function Button({ primary, className = '', type = 'button', ...props }: ComponentProps<'button'> & { primary?: boolean }) {
  return <button type={type} className={`${button(primary)} ${className}`} {...props} />;
}
export const LineButton = ({ className = '', ...props }: ComponentProps<'button'>) =>
  <button type="button" className={`block min-h-11 w-full rounded-lg border border-line bg-white px-4 py-2 text-left hover:border-edge ${className}`} {...props} />;

export const input = 'mt-1 block min-h-11 w-full rounded-lg border border-edge bg-white px-3 py-2 font-normal';
export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return <label className="mb-4 block font-semibold">{label}{children}{hint && <span className="text-sm font-normal text-muted">{hint}</span>}</label>;
}
export function Check({ children, ...props }: ComponentProps<'input'>) {
  return <label className="mb-4 flex items-start gap-3"><input type="checkbox" className="mt-1 size-5 shrink-0" {...props} /><span>{children}</span></label>;
}
export const Notice = ({ children }: { children: ReactNode }) => <p className="my-3 rounded-lg bg-open-soft px-4 py-3">{children}</p>;
export const Failure = ({ children }: { children?: ReactNode }) => <p role="alert" className="my-2 font-semibold text-bad empty:hidden">{children}</p>;
export const Panel = ({ className = '', ...props }: ComponentProps<'section'>) => <section className={`min-w-0 rounded-xl border border-line bg-white p-4 ${className}`} {...props} />;
export const Page = ({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) =>
  <main className="mx-auto w-full max-w-3xl px-4 py-8"><h1 className="mb-2 text-3xl">{title}</h1>{lead && <p className="mb-6 text-lg text-muted">{lead}</p>}{children}</main>;

const TONE: Record<Status, string> = { unverified: 'bg-open-soft text-open', in_review: 'bg-water-soft text-water', field_check: 'bg-ai-soft text-ai', verified: 'bg-verified-soft text-verified', rejected: 'bg-bad-soft text-bad' };
export const Badge = ({ status, config }: { status: Status; config: Config }) => <span className={`inline-block rounded-md px-2 py-0.5 text-sm font-semibold ${TONE[status]}`}>{config.statuses[status]}</span>;

/** A list of names and values. Empty values are left out. */
export function Facts({ of }: { of: [string, ReactNode][] }) {
  return <dl className="mb-3">{of.filter(([, v]) => v).map(([k, v]) => <div key={k} className="mb-2"><dt className="text-sm text-muted">{k}</dt><dd className="wrap-anywhere whitespace-pre-wrap">{v}</dd></div>)}</dl>;
}
