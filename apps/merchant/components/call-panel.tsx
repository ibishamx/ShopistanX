'use client';

import { Button, Card, Field, Notice, api, dateTime, inputClass, pkPhone } from '@shopistan/ui';
import { useState } from 'react';
import { useApi } from '@/lib/use-api';

export const OUTCOMES: { value: string; label: string; tone: string }[] = [
  { value: 'confirmed', label: 'Confirmed', tone: 'bg-emerald-600 text-white hover:bg-emerald-700' },
  { value: 'no_answer', label: 'No answer', tone: 'border border-line bg-white hover:bg-canvas' },
  { value: 'number_off', label: 'Number off', tone: 'border border-line bg-white hover:bg-canvas' },
  { value: 'call_back', label: 'Call back later', tone: 'border border-line bg-white hover:bg-canvas' },
  { value: 'wants_picture', label: 'Wants pictures', tone: 'border border-line bg-white hover:bg-canvas' },
  { value: 'invalid_number', label: 'Wrong number', tone: 'border border-line bg-white hover:bg-canvas' },
  { value: 'cancelled', label: 'Cancelled', tone: 'border border-red-200 bg-white text-red-700 hover:bg-red-50' },
];

export const OUTCOME_TEXT: Record<string, string> = {
  confirmed: 'Confirmed',
  no_answer: 'No answer',
  number_off: 'Number off',
  invalid_number: 'Wrong number',
  call_back: 'Call back',
  wants_picture: 'Wants pictures',
  cancelled: 'Cancelled',
};

/** "In 2 hours" style default for a call-back, in the browser's local time for a datetime-local input. */
function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CancelReasonSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const { data: reasons } = useApi<string[]>('/admin/orders/cancel-reasons');
  return (
    <select id={id} aria-label="Reason for cancelling" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">Choose a reason</option>
      {reasons?.map((r) => <option key={r} value={r}>{r}</option>)}
    </select>
  );
}

/** Logs one confirmation call; the order updates from the outcome. */
export function CallPanel({ order, onDone }: { order: any; onDone: () => Promise<void> }) {
  const [outcome, setOutcome] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [callbackAt, setCallbackAt] = useState(localInput(new Date(Date.now() + 2 * 3_600_000)));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(chosen: string) {
    setError(null);
    if (chosen === 'cancelled' && !reason) return setError('Choose why the customer cancelled.');
    setBusy(true);
    try {
      await api(`/admin/orders/${order.id}/calls`, {
        body: {
          outcome: chosen,
          note: note.trim() || undefined,
          callbackAt: chosen === 'call_back' ? new Date(callbackAt).toISOString() : undefined,
          cancelReason: chosen === 'cancelled' ? reason : undefined,
        },
      });
      setOutcome(null);
      setNote('');
      setReason('');
      await onDone();
    } catch (e: any) {
      setError(e.message);
    }
    setBusy(false);
  }

  const needsMore = outcome === 'call_back' || outcome === 'cancelled';

  return (
    <Card title="Call the customer" action={<span className="text-xs text-muted">{order.callAttempts ? `${order.callAttempts} call${order.callAttempts === 1 ? '' : 's'} so far` : 'Not called yet'}</span>}>
      <a href={`tel:+${order.phone}`} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-base font-medium text-brand-700 hover:bg-canvas">
        <span aria-hidden>📞</span> {pkPhone(order.phone)}
      </a>
      {order.callbackAt && new Date(order.callbackAt) > new Date() && (
        <p className="mt-2 text-sm text-amber-800">Call back {dateTime(order.callbackAt)}</p>
      )}
      <p className="mb-2 mt-4 text-sm font-medium">How did the call go?</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Call outcome">
        {OUTCOMES.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={busy}
            aria-pressed={outcome === o.value}
            onClick={() => {
              setOutcome(o.value);
              if (o.value !== 'call_back' && o.value !== 'cancelled') save(o.value);
            }}
            className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 ${o.tone} ${outcome === o.value ? 'ring-2 ring-brand-600 ring-offset-1' : ''}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <Field label="Note (optional)">
          <input className={inputClass} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Asked for the maroon one" />
        </Field>
      </div>
      {needsMore && (
        <div className="mt-3 rounded-lg bg-canvas p-3">
          {outcome === 'call_back' && (
            <Field label="Call back at">
              <input type="datetime-local" className={inputClass} value={callbackAt} onChange={(e) => setCallbackAt(e.target.value)} />
            </Field>
          )}
          {outcome === 'cancelled' && (
            <Field label="Why did they cancel?">
              <CancelReasonSelect value={reason} onChange={setReason} />
            </Field>
          )}
          <div className="mt-3 flex gap-2">
            <Button busy={busy} onClick={() => save(outcome!)}>{outcome === 'call_back' ? 'Save call-back' : 'Cancel order'}</Button>
            <Button variant="ghost" onClick={() => setOutcome(null)}>Back</Button>
          </div>
        </div>
      )}
      {error && <div className="mt-3"><Notice>{error}</Notice></div>}
      {order.calls?.length > 0 && (
        <ol className="mt-4 space-y-1.5 border-t border-line pt-3 text-sm">
          {order.calls.map((c: any) => (
            <li key={c.id} className="flex flex-wrap gap-x-2">
              <span className="font-medium">{OUTCOME_TEXT[c.outcome] ?? c.outcome}</span>
              <span className="text-muted">· {c.userName} · {dateTime(c.createdAt)}</span>
              {c.note && <span className="w-full text-xs text-muted">“{c.note}”</span>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Who on the team is responsible for confirming this order. */
export function AssignSelect({ orderId, value, onChange }: { orderId: string; value: string | null; onChange?: () => void }) {
  const { data: team } = useApi<any[]>('/admin/staff');
  const [current, setCurrent] = useState(value ?? '');
  const [saved, setSaved] = useState(false);
  return (
    <Field label="Assigned to">
      <select
        className={inputClass}
        value={current}
        onChange={async (e) => {
          setCurrent(e.target.value);
          setSaved(false);
          await api(`/admin/orders/${orderId}/assign`, { method: 'PUT', body: { userId: e.target.value || null } });
          setSaved(true);
          onChange?.();
        }}
      >
        <option value="">Nobody</option>
        {team?.map((m) => <option key={m.id} value={m.id}>{m.name}{m.you ? ' (you)' : ''}</option>)}
      </select>
      {saved && <span role="status" className="mt-1 block text-xs text-muted">Saved</span>}
    </Field>
  );
}
