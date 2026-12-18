import { Merchant, TestApp, createProduct, createTestApp, placeOrder, registerMerchant } from './helpers';

describe('confirmation desk: staff, calls, assignment, cancel reasons', () => {
  let t: TestApp;
  let owner: Merchant;
  let other: Merchant;
  let agent: ReturnType<TestApp['agent']>;
  let agentId: string;
  let variantId: string;
  let phoneSeq = 7_100_000 + Math.floor(Math.random() * 100_000);
  const phone = () => `0345 ${++phoneSeq}`;
  const order = () => placeOrder(t, owner, variantId, { phone: phone() });
  const detail = async (id: string) => (await owner.agent.get(`/admin/orders/${id}`).expect(200)).body;
  const agentEmail = `ali-${Date.now()}@example.com`;

  beforeAll(async () => {
    t = await createTestApp();
    owner = await registerMerchant(t, 'desk');
    other = await registerMerchant(t, 'desk-other');
    variantId = (await createProduct(owner, { variants: [{ title: 'Default', pricePaisa: 300_000, stock: 50 }] })).variants[0].id;
  });

  afterAll(() => t.app.close());

  it('lets the owner add a staff member who can sign in', async () => {
    await owner.agent.post('/admin/staff').send({ name: 'Ali', email: agentEmail }).expect(400); // new login needs a password
    const res = await owner.agent.post('/admin/staff').send({ name: 'Ali', email: agentEmail, password: 'ali-password-1' }).expect(201);
    expect(res.body.existingLogin).toBe(false);
    agentId = res.body.id;
    await owner.agent.post('/admin/staff').send({ name: 'Ali', email: agentEmail, password: 'x-password-1' }).expect(409);

    agent = t.agent();
    await agent.post('/auth/login').send({ email: agentEmail, password: 'ali-password-1' }).expect(200);
    const me = (await agent.get('/auth/me').expect(200)).body;
    expect(me).toMatchObject({ user: { role: 'staff' }, store: { id: owner.tenantId } });
    const team = (await agent.get('/admin/staff').expect(200)).body;
    expect(team.map((p: any) => p.role).sort()).toEqual(['owner', 'staff']);
  });

  it('keeps settings, WhatsApp, payments and staff to owners', async () => {
    const settings = (await agent.get('/admin/settings').expect(200)).body;
    expect((await agent.put('/admin/settings').send(settings).expect(403)).body.code).toBe('OWNER_ONLY');
    await agent.put('/admin/whatsapp').send({ phoneNumberId: '123456', accessToken: 'x'.repeat(30), templateName: 'a', templateLanguage: 'en', autoSend: true }).expect(403);
    await agent.post('/admin/staff').send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'sneaky-pass-1' }).expect(403);
    await agent.delete(`/admin/staff/${agentId}`).expect(403);
    await agent.post('/admin/reconciliation/settlements').send({ courierName: 'PostEx', reference: 'x', lines: [{ trackingNumber: 'A', amountPaisa: 1 }] }).expect(403);
    // Staff do the daily work.
    await agent.get('/admin/orders').expect(200);
    await agent.get('/admin/products').expect(200);
  });

  it('assigns orders only to people on the team', async () => {
    const o = await order();
    await owner.agent.put(`/admin/orders/${o.id}/assign`).send({ userId: agentId }).expect(200);
    expect((await agent.get('/admin/orders?assigned=me').expect(200)).body.map((x: any) => x.id)).toContain(o.id);
    const otherOwnerId = (await other.agent.get('/auth/me')).body.user.id;
    await owner.agent.put(`/admin/orders/${o.id}/assign`).send({ userId: otherOwnerId }).expect(404);
    const o2 = await order();
    const bulk = await owner.agent.post('/admin/orders/bulk-assign').send({ orderIds: [o.id, o2.id], userId: null }).expect(200);
    expect(bulk.body.updated).toBe(2);
    expect((await owner.agent.get('/admin/orders?assigned=none').expect(200)).body.map((x: any) => x.id)).toEqual(expect.arrayContaining([o.id, o2.id]));
  });

  it('logs unanswered calls and keeps the order in the queue', async () => {
    const o = await order();
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'no_answer' }).expect(201);
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'number_off', note: 'Tried twice' }).expect(201);
    const d = await detail(o.id);
    expect(d).toMatchObject({ status: 'PENDING', callAttempts: 2, lastCallOutcome: 'number_off', assignedToId: agentId });
    expect(d.calls.map((c: any) => [c.userName, c.outcome])).toEqual([['Ali', 'no_answer'], ['Ali', 'number_off']]);
    expect(d.events.at(-1).message).toBe('Ali: Number switched off (Tried twice)');
    const noAnswer = (await owner.agent.get('/admin/orders?filter=no_answer').expect(200)).body.map((x: any) => x.id);
    expect(noAnswer).toContain(o.id);
  });

  it('moves call-backs out of the queue until they are due', async () => {
    const o = await order();
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'call_back' }).expect(400);
    const later = new Date(Date.now() + 3 * 3_600_000).toISOString();
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'call_back', callbackAt: later, note: 'After Maghrib' }).expect(201);
    expect((await owner.agent.get('/admin/orders?filter=to_call').expect(200)).body.map((x: any) => x.id)).not.toContain(o.id);
    expect((await owner.agent.get('/admin/orders?filter=call_back').expect(200)).body.map((x: any) => x.id)).toContain(o.id);
    const due = new Date(Date.now() - 60_000).toISOString();
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'call_back', callbackAt: due }).expect(201);
    expect((await owner.agent.get('/admin/orders?filter=to_call').expect(200)).body.map((x: any) => x.id)).toContain(o.id);
  });

  it('confirms an order from a call', async () => {
    const o = await order();
    const res = await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'confirmed' }).expect(201);
    expect(res.body).toMatchObject({ status: 'CONFIRMED', confirmedVia: 'phone_call', callbackAt: null });
  });

  it('cancels with a reason, restores stock, and counts reasons', async () => {
    const before = (await owner.agent.get('/admin/products')).body[0].variants[0].stock;
    const o = await order();
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'cancelled' }).expect(400);
    const res = await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'cancelled', cancelReason: 'Did not like colour or design' }).expect(201);
    expect(res.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Did not like colour or design' });
    expect((await owner.agent.get('/admin/products')).body[0].variants[0].stock).toBe(before);
    await agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'no_answer' }).expect(409);

    const o2 = await order();
    await owner.agent.post(`/admin/orders/${o2.id}/cancel`).send({ reason: 'Price too high / no budget' }).expect(200);
    expect((await detail(o2.id)).cancelReason).toBe('Price too high / no budget');

    const team = (await owner.agent.get('/admin/analytics/team?days=7').expect(200)).body;
    expect(team.people[0]).toMatchObject({ name: 'Ali', confirmed: 1, cancelled: 1, callBack: 2, noAnswer: 2, calls: 6 });
    expect(team.cancelReasons).toEqual(expect.arrayContaining([{ reason: 'Did not like colour or design', count: 1 }, { reason: 'Price too high / no budget', count: 1 }]));
    expect((await owner.agent.get('/admin/orders/cancel-reasons').expect(200)).body).toContain('Changed mind');
  });

  it('keeps other stores out', async () => {
    const o = await order();
    await other.agent.post(`/admin/orders/${o.id}/calls`).send({ outcome: 'confirmed' }).expect(404);
    await other.agent.put(`/admin/orders/${o.id}/assign`).send({ userId: null }).expect(404);
    expect((await other.agent.get('/admin/staff').expect(200)).body).toHaveLength(1);
    expect((await other.agent.get('/admin/analytics/team').expect(200)).body.people).toEqual([]);
  });

  it('changes passwords and protects the last owner', async () => {
    await agent.post('/auth/password').send({ current: 'wrong', next: 'new-password-1' }).expect(401);
    await agent.post('/auth/password').send({ current: 'ali-password-1', next: 'new-password-1' }).expect(200);
    await t.http().post('/auth/login').send({ email: agentEmail, password: 'new-password-1' }).expect(200);
    const ownerId = (await owner.agent.get('/auth/me')).body.user.id;
    await owner.agent.put(`/admin/staff/${ownerId}/role`).send({ role: 'staff' }).expect(400);
    await owner.agent.delete(`/admin/staff/${ownerId}`).expect(400);
  });

  it('signs a removed staff member out of the store at once', async () => {
    await owner.agent.delete(`/admin/staff/${agentId}`).expect(200);
    await agent.get('/admin/orders').expect(401);
    expect((await owner.agent.get('/admin/staff').expect(200)).body).toHaveLength(1);
  });
});
