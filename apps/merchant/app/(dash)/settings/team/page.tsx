'use client';

import { Badge, Button, Card, Field, Input, Notice, api, inputClass } from '@shopistan/ui';
import { useState } from 'react';
import { LoadError, Loading, PageHeader } from '@/components/page';
import { useApi } from '@/lib/use-api';

export default function TeamPage() {
  const { data: team, error, loading, reload } = useApi<any[]>('/admin/staff');
  const { data: me } = useApi('/auth/me');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'staff' });
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const owner = me?.user.role === 'owner';

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy('add');
    setNotice(null);
    try {
      const res = await api('/admin/staff', { body: { ...form, password: form.password || undefined } });
      setNotice({
        tone: 'green',
        text: res.existingLogin
          ? `${form.name} already has a Shopistan login, so they sign in with their own password and can now open this store.`
          : `${form.name} can now sign in at this address with ${form.email} and the password you set. Ask them to change it under Account.`,
      });
      setForm({ name: '', email: '', password: '', role: 'staff' });
      await reload();
    } catch (err: any) {
      setNotice({ tone: 'red', text: err.message });
    }
    setBusy(null);
  }

  async function change(path: string, method: string, body: unknown, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(path);
    setNotice(null);
    try {
      await api(path, { method, body });
      await reload();
    } catch (err: any) {
      setNotice({ tone: 'red', text: err.message });
    }
    setBusy(null);
  }

  if (loading) return <Loading />;
  if (error || !team) return <LoadError error={error!} />;

  return (
    <>
      <PageHeader title="Team" />
      <div className="space-y-5">
        {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
        <Card title={`${team.length} ${team.length === 1 ? 'person' : 'people'}`}>
          <ul className="divide-y divide-line">
            {team.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{m.name}</span>{m.you && <span className="text-muted"> (you)</span>}
                  <span className="block text-sm text-muted">{m.email}</span>
                </span>
                <Badge tone={m.role === 'owner' ? 'blue' : 'gray'}>{m.role === 'owner' ? 'Owner' : 'Staff'}</Badge>
                {owner && !m.you && (
                  <>
                    <Button variant="ghost" busy={busy === `/admin/staff/${m.id}/role`} onClick={() => change(`/admin/staff/${m.id}/role`, 'PUT', { role: m.role === 'owner' ? 'staff' : 'owner' })}>
                      {m.role === 'owner' ? 'Make staff' : 'Make owner'}
                    </Button>
                    <Button variant="danger" busy={busy === `/admin/staff/${m.id}`} onClick={() => change(`/admin/staff/${m.id}`, 'DELETE', undefined, `Remove ${m.name}? They are signed out of this store straight away. Orders assigned to them stay as they are.`)}>
                      Remove
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="What staff can do">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li><strong>Staff</strong> call customers and log the result, confirm, cancel, ship and tag orders, create orders, and manage products and customers.</li>
            <li><strong>Owners</strong> can also change store settings, the storefront design, the COD form, order rules, WhatsApp, import courier payments and manage the team.</li>
          </ul>
        </Card>
        {owner && (
          <Card title="Add someone">
            <form onSubmit={add} className="grid gap-4 sm:grid-cols-2">
              <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ali" />
              <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Input label="Password for their login" type="text" autoComplete="new-password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} hint="At least 8 characters. Not needed if they already have a Shopistan login." />
              <Field label="Role">
                <select className={inputClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="staff">Staff</option>
                  <option value="owner">Owner</option>
                </select>
              </Field>
              <div className="sm:col-span-2"><Button type="submit" busy={busy === 'add'}>Add to team</Button></div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
