'use client';

import { Button, Card, Input, Notice, api } from '@shopistan/ui';
import { useState } from 'react';
import { PageHeader } from '@/components/page';
import { useApi } from '@/lib/use-api';

export default function AccountPage() {
  const { data: me } = useApi('/auth/me');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [notice, setNotice] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api('/auth/password', { body: { current, next } });
      setNotice({ tone: 'green', text: 'Password changed. Other devices have been signed out.' });
      setCurrent('');
      setNext('');
    } catch (err: any) {
      setNotice({ tone: 'red', text: err.message });
    }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Account" />
      <Card title={me ? `${me.user.name} · ${me.user.email}` : 'Your login'}>
        <form onSubmit={submit} className="max-w-sm space-y-4">
          {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
          <Input label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          <Input label="New password" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} hint="At least 8 characters" />
          <Button type="submit" busy={busy}>Change password</Button>
        </form>
      </Card>
    </>
  );
}
