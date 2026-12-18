import { Merchant, TestApp, createProduct, createTestApp, placeOrder, registerMerchant } from './helpers';

describe('order names, open-parcel delivery and printing', () => {
  let t: TestApp;
  let m: Merchant;
  let other: Merchant;
  let variantId: string;

  beforeAll(async () => {
    t = await createTestApp();
    m = await registerMerchant(t, 'names');
    other = await registerMerchant(t, 'names-other');
    variantId = (await createProduct(m, { variants: [{ title: 'Default', pricePaisa: 250_000, stock: 50 }] })).variants[0].id;
  });

  afterAll(() => t.app.close());

  it('names orders "#1001" by default', async () => {
    const o = await placeOrder(t, m, variantId, { phone: '0345 7300001' });
    const d = (await m.agent.get(`/admin/orders/${o.id}`).expect(200)).body;
    expect(d.name).toBe(`#${o.number}`);
    expect(d.openParcel).toBe(false);
    expect(d.deliveryLabel).toBe('Cash on Delivery');
  });

  it('uses the store prefix and delivery option on new orders only', async () => {
    const first = await placeOrder(t, m, variantId, { phone: '0345 7300002' });
    const settings = (await m.agent.get('/admin/settings').expect(200)).body;
    await m.agent.put('/admin/settings').send({ ...settings, orderPrefix: '#MC 1' }).expect(400);
    const saved = (
      await m.agent
        .put('/admin/settings')
        .send({ ...settings, orderPrefix: '#MC', orderSuffix: '-PK', allowOpenParcel: true, deliveryLabel: 'Check Before Payment (Allow to Open Parcel)' })
        .expect(200)
    ).body;
    expect(saved).toMatchObject({ orderPrefix: '#MC', orderSuffix: '-PK', allowOpenParcel: true });
    // Screens that do not send the new fields leave them alone.
    const { orderPrefix: _p, orderSuffix: _s, allowOpenParcel: _a, deliveryLabel: _d, ...older } = saved;
    expect((await m.agent.put('/admin/settings').send(older).expect(200)).body.orderPrefix).toBe('#MC');

    const store = (await t.http().get('/storefront/store').set('Host', m.host).expect(200)).body;
    expect(store).toMatchObject({ allowOpenParcel: true, deliveryLabel: 'Check Before Payment (Allow to Open Parcel)' });

    const o = await placeOrder(t, m, variantId, { phone: '0345 7300003' });
    const pub = (await t.http().get(`/storefront/orders/${o.token}`).set('Host', m.host).expect(200)).body;
    expect(pub).toMatchObject({ name: `#MC${o.number}-PK`, openParcel: true, deliveryLabel: 'Check Before Payment (Allow to Open Parcel)' });
    expect(pub.whatsappConfirmUrl ?? '').not.toContain('##');

    // The earlier order keeps its name.
    expect((await m.agent.get(`/admin/orders/${first.id}`).expect(200)).body.name).toBe(`#${first.number}`);

    // Search finds it by the full name, with or without "#".
    for (const q of [`#MC${o.number}-PK`, `mc${o.number}-pk`]) {
      const found = (await m.agent.get(`/admin/orders?q=${encodeURIComponent(q)}`).expect(200)).body.map((x: any) => x.id);
      expect(found).toEqual([o.id]);
    }
  });

  it('returns orders with items and store details for printing, only from this store', async () => {
    const a = await placeOrder(t, m, variantId, { phone: '0345 7300004', notes: 'Ring the bell' });
    const b = await placeOrder(t, m, variantId, { phone: '0345 7300005' });
    const mine = await placeOrder(t, other, (await createProduct(other, { variants: [{ title: 'Default', pricePaisa: 100_000, stock: 5 }] })).variants[0].id, { phone: '0345 7300006' });
    const res = (await m.agent.post('/admin/orders/print').send({ orderIds: [b.id, a.id, mine.id] }).expect(200)).body;
    expect(res.store.name).toBeTruthy();
    expect(res.orders.map((o: any) => o.id)).toEqual([a.id, b.id]);
    expect(res.orders[0]).toMatchObject({ notes: 'Ring the bell', openParcel: true, items: [{ quantity: 1, unitPricePaisa: 250_000 }] });
    await m.agent.post('/admin/orders/print').send({ orderIds: [] }).expect(400);
    await t.http().post('/admin/orders/print').send({ orderIds: [a.id] }).expect(401);
  });
});
