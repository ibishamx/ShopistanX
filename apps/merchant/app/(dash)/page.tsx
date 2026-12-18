'use client';

import { Card, rs } from '@shopistan/ui';
import Link from 'next/link';
import { LoadError, Loading, PageHeader } from '@/components/page';
import { useApi } from '@/lib/use-api';

function Stat({ label, value, href }: { label: string; value: string | number; href?: string }) {
  const body = (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
    </div>
  );
  return href ? <Link href={href} className="block hover:opacity-80">{body}</Link> : body;
}

export default function HomePage() {
  const { data: s, error, loading } = useApi('/admin/analytics/summary');
  const { data: me } = useApi('/auth/me');
  const { data: team } = useApi('/admin/analytics/team?days=7');
  if (loading) return <Loading />;
  if (error || !s) return <LoadError error={error!} />;

  const closed = s.delivered + s.returned;
  return (
    <>
      <PageHeader title="Home" />
      {s.products === 0 && (
        <Card className="mb-5">
          <p className="font-medium">Add your first product</p>
          <p className="mt-1 text-sm text-muted">Your store is live{me?.store.url ? ` at ${me.store.url.replace(/^https?:\/\//, '')}` : ''}. Add a product and customers can order it with Cash on Delivery straight away.</p>
          <Link href="/products/new" className="mt-3 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Add product</Link>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="To call now" value={team ? team.toCall : '—'} href="/orders?filter=to_call" />
        <Stat label="Needs confirmation" value={s.pending} href="/orders?filter=pending" />
        <Stat label="Held for review" value={s.held} href="/orders?filter=held" />
        <Stat label="Confirmed, to ship" value={s.toShip} href="/orders?filter=confirmed" />
        <Stat label="With courier" value={s.shipped} href="/orders?filter=shipped" />

        <Stat label="Booked sales" value={rs(s.bookedPaisa)} />
        <Stat label="Cash collected" value={rs(s.collectedPaisa)} />
        <Stat label="Delivery rate" value={closed ? `${Math.round((s.delivered / closed) * 100)}%` : '—'} />

      </div>
      {team && (team.people.length > 0 || team.cancelReasons.length > 0) && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card title="Confirmation calls, last 7 days">
            {team.people.length === 0 ? <p className="text-sm text-muted">No calls logged yet.</p> : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted"><tr><th className="pb-2 font-medium">Person</th><th className="pb-2 text-right font-medium">Calls</th><th className="pb-2 text-right font-medium">Confirmed</th><th className="pb-2 text-right font-medium">Cancelled</th><th className="pb-2 text-right font-medium">No answer</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {team.people.map((p: any) => (
                    <tr key={p.userId}><td className="py-2">{p.name}</td><td className="py-2 text-right tabular-nums">{p.calls}</td><td className="py-2 text-right tabular-nums">{p.confirmed}</td><td className="py-2 text-right tabular-nums">{p.cancelled}</td><td className="py-2 text-right tabular-nums">{p.noAnswer}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
            {team.callBackDue > 0 && <p className="mt-3 text-sm text-amber-800">{team.callBackDue} call-back{team.callBackDue === 1 ? ' is' : 's are'} due now.</p>}
          </Card>
          <Card title="Why orders were cancelled, last 7 days">
            {team.cancelReasons.length === 0 ? <p className="text-sm text-muted">No cancellations with a reason yet.</p> : (
              <ul className="divide-y divide-line text-sm">
                {team.cancelReasons.map((r: any) => (
                  <li key={r.reason} className="flex justify-between py-2"><span>{r.reason}</span><span className="tabular-nums text-muted">{r.count}</span></li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Top products">
          {s.topProducts.length ? (
            <ul className="divide-y divide-line text-sm">
              {s.topProducts.map((p: any) => (
                <li key={p.title} className="flex justify-between py-2">
                  <span>{p.title}</span>
                  <span className="text-muted">{p.quantity} sold</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Sales will appear here after your first order.</p>
          )}
        </Card>
        <Card title="Inventory">
          <p className="text-sm">{s.products} product{s.products === 1 ? '' : 's'}</p>
          <p className="mt-1 text-sm text-muted">{s.lowStock ? `${s.lowStock} variant${s.lowStock === 1 ? ' has' : 's have'} 3 or fewer in stock.` : 'No variants are running low.'}</p>
          <Link href="/products" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">Manage products</Link>
        </Card>
      </div>
    </>
  );
}
