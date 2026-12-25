'use client';
import { useState, type ReactNode } from 'react';
import { Button, Check, Failure, Field, input } from './ui';

export const CONFIDENCE = { low: 'alacsony', medium: 'közepes', high: 'magas' };

/** A form that shows its own error, blocks double sending, and keeps what was typed when sending fails. */
export function Form({ button, send, children }: { button: string; send: (fields: Record<string, string>) => Promise<unknown>; children: ReactNode }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <form onSubmit={async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setError(''); setBusy(true);
    try { await send(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]))); form.reset(); } catch (x) { setError((x as Error).message); }
    setBusy(false);
  }}>{children}<Failure>{error}</Failure><Button primary type="submit" disabled={busy}>{button}</Button></form>;
}
export const Text = ({ name, label, hint, required = true, rows = 3 }: { name: string; label: string; hint?: string; required?: boolean; rows?: number }) =>
  <Field label={label} hint={hint}><textarea name={name} rows={rows} required={required} maxLength={4000} className={input} /></Field>;
export const Choice = ({ name, label, options, required = true, empty = 'Válassz…' }: { name: string; label: string; options: Record<string, string>; required?: boolean; empty?: string }) =>
  <Field label={label}><select name={name} required={required} className={input} defaultValue=""><option value="">{empty}</option>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>;
export const Confirm = () => <Check name="confirmed" value="yes" required>Személyesen megvizsgáltam, és ez az én szakmai döntésem.</Check>;
