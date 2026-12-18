'use client';

import { ApiError, api, dateTime, landmarkText, pkPhone, rs } from '@shopistan/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { code128 } from '@/lib/code128';

type Kind = 'slip' | 'invoice' | 'label';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'label', label: 'Address labels' },
  { value: 'slip', label: 'Packing slips' },
  { value: 'invoice', label: 'Invoices' },
];

interface PrintItem { title: string; variantTitle: string; sku: string | null; quantity: number; unitPricePaisa: number }
interface PrintOrder {
  id: string;
  name: string;
  createdAt: string;
  paymentStatus: string;
  paymentMethod: string;
  customerName: string;
  phone: string;
  addressLine: string;
  landmark: string | null;
  city: string;
  notes: string | null;
  subtotalPaisa: number;
  shippingPaisa: number;
  discountPaisa: number;
  totalPaisa: number;
  deliveryLabel: string | null;
  openParcel: boolean;
  courierName: string | null;
  trackingNumber: string | null;
  items: PrintItem[];
}
interface PrintData {
  store: { name: string; logoUrl: string | null; supportPhone: string | null; whatsappNumber: string | null };
  orders: PrintOrder[];
}

export default function PrintPage() {
  return (
    <Suspense>
      <Print />
    </Suspense>
  );
}

function Print() {
  const params = useSearchParams();
  const ids = (params.get('ids') ?? '').split(',').filter(Boolean);
  const [kind, setKind] = useState<Kind>((['slip', 'invoice', 'label'].includes(params.get('type') ?? '') ? params.get('type') : 'label') as Kind);
  const [data, setData] = useState<PrintData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ids.length) return setError('No orders selected.');
    api<PrintData>('/admin/orders/print', { method: 'POST', body: { orderIds: ids } })
      .then(setData)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) window.location.href = '/login';
        else setError(e.message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const toCollect = (o: PrintOrder) => (o.paymentStatus === 'PAID' ? 0 : o.totalPaisa);

  return (
    <div className="print-root min-h-screen bg-canvas text-ink">
      {/* Label printers use 4×6 inch stock; slips and invoices print on A4. */}
      <style>{kind === 'label' ? '@page { size: 4in 6in; margin: 0.15in; }' : '@page { size: A4; margin: 12mm; }'}</style>
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3">
        <Link href="/orders" className="text-sm text-muted hover:text-ink">← Orders</Link>
        <div className="flex rounded-lg border border-line p-0.5" role="tablist">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              role="tab"
              aria-selected={kind === k.value}
              onClick={() => setKind(k.value)}
              className={`cursor-pointer rounded-md px-3 py-1 text-sm ${kind === k.value ? 'bg-brand-600 text-white' : 'hover:bg-canvas'}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted">{data ? `${data.orders.length} order${data.orders.length === 1 ? '' : 's'}` : ''}</span>
        <button type="button" onClick={() => window.print()} disabled={!data} className="ml-auto cursor-pointer rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          Print
        </button>
      </div>

      {error && <p className="p-6 text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="p-6 text-sm text-muted">Loading…</p>}

      {data && (
        <div className="print-pages mx-auto flex flex-col items-center gap-6 py-6">
          {data.orders.map((o) =>
            kind === 'label' ? (
              <Label key={o.id} o={o} store={data.store} collect={toCollect(o)} />
            ) : (
              <Document key={o.id} o={o} store={data.store} invoice={kind === 'invoice'} collect={toCollect(o)} />
            ),
          )}
        </div>
      )}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-root { background: white !important; }
          .print-pages { padding: 0 !important; gap: 0 !important; }
          .page { box-shadow: none !important; border: none !important; margin: 0 !important; break-after: page; }
          .page:last-child { break-after: auto; }
        }
      `}</style>
    </div>
  );
}

function Barcode({ value, height = 44 }: { value: string; height?: number }) {
  const code = code128(value);
  if (!code) return null;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${code.width} ${height}`} preserveAspectRatio="none" className="h-11 w-full max-w-[3.4in]" role="img" aria-label={`Barcode ${value}`}>
        {code.bars.map(([x, w], i) => (
          <rect key={i} x={x} y={0} width={w} height={height} fill="#000" />
        ))}
      </svg>
      <span className="mt-0.5 font-mono text-[11px] tracking-wider">{value}</span>
    </div>
  );
}

function address(o: PrintOrder) {
  return [o.addressLine, o.landmark ? landmarkText(o.landmark) : null].filter(Boolean).join(', ');
}

function Label({ o, store, collect }: { o: PrintOrder; store: PrintData['store']; collect: number }) {
  const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <section className="page flex h-[5.7in] w-[3.7in] flex-col border border-black bg-white p-3 text-[12px] leading-snug text-black shadow-sm">
      <div className="flex items-start justify-between gap-2 border-b border-black pb-2">
        <div>
          <p className="text-[10px] uppercase">From</p>
          <p className="font-semibold">{store.name}</p>
          {(store.supportPhone || store.whatsappNumber) && <p>{store.supportPhone || pkPhone(store.whatsappNumber!)}</p>}
        </div>
        <div className="text-right">
          <p className="text-base font-bold">{o.name}</p>
          <p className="text-[10px]">{dateTime(o.createdAt)}</p>
          {o.courierName && <p className="font-semibold">{o.courierName}</p>}
        </div>
      </div>

      <div className="border-b border-black py-2">
        <p className="text-[10px] uppercase">Deliver to</p>
        <p className="text-[15px] font-bold">{o.customerName}</p>
        <p className="text-[14px] font-semibold">{pkPhone(o.phone)}</p>
        <p className="mt-0.5">{address(o)}</p>
        <p className="text-[16px] font-bold uppercase">{o.city}</p>
      </div>

      <div className="flex items-center justify-between border-b border-black py-2">
        <div>
          <p className="text-[10px] uppercase">{collect ? 'Collect cash (COD)' : 'Payment'}</p>
          <p className="text-[20px] font-extrabold">{collect ? rs(collect) : 'PAID'}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase">Pieces</p>
          <p className="text-[18px] font-bold">{pieces}</p>
        </div>
      </div>

      {o.openParcel && (
        <p className="mt-2 border-2 border-black py-1 text-center text-[13px] font-extrabold uppercase">Allow to open parcel · Check before payment</p>
      )}

      <p className="mt-2 line-clamp-3 text-[11px]">
        {o.items.map((i) => `${i.title}${i.variantTitle !== 'Default' ? ` (${i.variantTitle})` : ''} ×${i.quantity}`).join(', ')}
      </p>
      {o.notes && <p className="mt-1 line-clamp-2 text-[11px] italic">Note: {o.notes}</p>}

      <div className="mt-auto space-y-2 pt-2">
        {o.trackingNumber && <Barcode value={o.trackingNumber} />}
        <Barcode value={o.name.replace(/^#/, '')} height={34} />
      </div>
    </section>
  );
}

function Document({ o, store, invoice, collect }: { o: PrintOrder; store: PrintData['store']; invoice: boolean; collect: number }) {
  return (
    <section className="page w-full max-w-[190mm] border border-line bg-white p-8 text-[13px] text-black shadow-sm">
      <header className="flex items-start justify-between gap-6 border-b border-line pb-4">
        <div>
          {store.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={store.logoUrl} alt={store.name} className="mb-1 max-h-12 max-w-[180px] object-contain" />
          ) : (
            <p className="text-lg font-bold">{store.name}</p>
          )}
          {store.supportPhone && <p className="text-muted">{store.supportPhone}</p>}
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold">{invoice ? 'Invoice' : 'Packing slip'}</p>
          <p className="font-medium">Order {o.name}</p>
          <p className="text-muted">{dateTime(o.createdAt)}</p>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-6 py-4">
        <div>
          <p className="text-xs font-semibold uppercase text-muted">Ship to</p>
          <p className="mt-1 font-semibold">{o.customerName}</p>
          <p>{pkPhone(o.phone)}</p>
          <p>{address(o)}</p>
          <p className="font-medium">{o.city}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase text-muted">Delivery</p>
          <p className="mt-1">{o.deliveryLabel ?? 'Cash on Delivery'}</p>
          {o.openParcel && <p className="font-semibold">Customer may open the parcel before paying</p>}
          {o.courierName && <p>{o.courierName}{o.trackingNumber ? ` · ${o.trackingNumber}` : ''}</p>}
        </div>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-black text-left text-xs uppercase">
            <th className="py-1.5 pr-2 font-semibold">Item</th>
            <th className="py-1.5 pr-2 font-semibold">SKU</th>
            <th className="py-1.5 pr-2 text-right font-semibold">Qty</th>
            {invoice && <th className="py-1.5 pr-2 text-right font-semibold">Price</th>}
            {invoice && <th className="py-1.5 text-right font-semibold">Total</th>}
            {!invoice && <th className="w-10 py-1.5 text-center font-semibold">✓</th>}
          </tr>
        </thead>
        <tbody>
          {o.items.map((i, idx) => (
            <tr key={idx} className="border-b border-line">
              <td className="py-2 pr-2">{i.title}{i.variantTitle !== 'Default' && <span className="text-muted"> · {i.variantTitle}</span>}</td>
              <td className="py-2 pr-2 font-mono text-xs">{i.sku ?? ''}</td>
              <td className="py-2 pr-2 text-right tabular-nums">{i.quantity}</td>
              {invoice && <td className="py-2 pr-2 text-right tabular-nums">{rs(i.unitPricePaisa)}</td>}
              {invoice && <td className="py-2 text-right tabular-nums">{rs(i.unitPricePaisa * i.quantity)}</td>}
              {!invoice && <td className="py-2 text-center"><span className="inline-block h-4 w-4 border border-black" /></td>}
            </tr>
          ))}
        </tbody>
      </table>

      {invoice && (
        <dl className="ml-auto mt-4 w-64 space-y-1">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rs(o.subtotalPaisa)}</dd></div>
          <div className="flex justify-between"><dt>Delivery</dt><dd className="tabular-nums">{o.shippingPaisa ? rs(o.shippingPaisa) : 'Free'}</dd></div>
          {o.discountPaisa > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="tabular-nums">− {rs(o.discountPaisa)}</dd></div>}
          <div className="flex justify-between border-t border-black pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{rs(o.totalPaisa)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>{collect ? 'To collect on delivery' : 'Paid'}</dt><dd className="tabular-nums">{rs(collect || o.totalPaisa)}</dd></div>
        </dl>
      )}

      {o.notes && <p className="mt-4 text-sm"><span className="font-semibold">Customer note:</span> {o.notes}</p>}
      <footer className="mt-8 border-t border-line pt-3 text-center text-xs text-muted">
        Thank you for shopping with {store.name}.{store.whatsappNumber ? ` Questions? WhatsApp ${pkPhone(store.whatsappNumber)}.` : ''}
      </footer>
    </section>
  );
}
