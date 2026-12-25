'use client';
import { useState } from 'react';
import { api, useApi } from '@/lib/api';
import type { Config, User } from '@/lib/types';
import { Form } from './expert-form';
import { Button, Check, Failure, Field, Notice, Panel, input } from './ui';

const ROLES = { expert: 'Szakértő', moderator: 'Moderátor, csak elrejt vagy töröl', admin: 'Adminisztrátor, nem dönthet' };

export function Admin({ config }: { config: Config }) {
  const { data: users, reload } = useApi<(User & { username: string; active: boolean })[]>('/api/admin/users');
  const { data: ai, reload: reloadAi } = useApi<{ enabled: Record<string, boolean>; has_key: boolean }>('/api/admin/ai');
  const [created, setCreated] = useState<{ username: string; password: string }>(), [error, setError] = useState('');
  const change = (path: string, json: unknown, after: () => void) => { setError(''); api(path, { json }).then(after, (e) => setError(e.message)); };
  return <><Failure>{error}</Failure><div className="grid items-start gap-5 md:grid-cols-2">
    <Panel><h2 className="mb-2">AI-modulok</h2><p className="mb-3">Bármelyik kikapcsolható. A bejelentés és a szakértői ellenőrzés nélkülük is működik.</p>
      {ai && !ai.has_key && <Notice>A Claude AI-hoz nincs beállítva ANTHROPIC_API_KEY, ezért az azt használó modulok nem adnak javaslatot.</Notice>}
      {ai && Object.entries(config.ai_modules).map(([key, m]) => <Check key={key} checked={ai.enabled[key]} onChange={(e) => change('/api/admin/ai', { [key]: e.target.checked }, reloadAi)}><strong>{m.label}</strong><br />
        <span className="text-sm text-muted">{m.about} {m.cloud ? 'Az Anthropic szolgáltatását használja, költséggel jár.' : 'A saját szerveren fut.'}</span></Check>)}</Panel>
    <Panel><h2 className="mb-2">Új fiók</h2>{created && <Notice>{created.username} jelszava: <strong>{created.password}</strong>. Csak most látható, add át biztonságosan.</Notice>}
      <Form button="Fiók létrehozása" send={async (f) => { setCreated(await api('/api/admin/users', { json: f })); reload(); }}>
        <Field label="Teljes név"><input name="name" required minLength={3} className={input} /></Field><Field label="Szervezet, szakterület"><input name="organization" className={input} /></Field>
        <Field label="Felhasználónév"><input name="username" required minLength={3} autoComplete="off" className={input} /></Field>
        <Field label="Szerepkör"><select name="role" className={input}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></Form></Panel>
    <Panel className="overflow-x-auto md:col-span-2"><h2 className="mb-2">Fiókok</h2><table className="w-full text-left"><thead><tr>{['Név', 'Szervezet', 'Szerepkör', 'Állapot', ''].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
      <tbody>{users?.map((u) => <tr key={u.id} className="border-t border-line"><td className="p-2">{u.name}</td><td className="p-2">{u.organization}</td><td className="p-2">{ROLES[u.role].split(',')[0]}</td><td className="p-2">{u.active ? 'Aktív' : 'Letiltva'}</td>
        <td className="p-2"><Button onClick={() => change(`/api/admin/users/${u.id}`, { active: !u.active }, reload)}>{u.active ? 'Letiltás' : 'Engedélyezés'}</Button></td></tr>)}</tbody></table></Panel>
  </div></>;
}
