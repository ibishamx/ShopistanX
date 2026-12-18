import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { Auth, MerchantAuth, MerchantGuard } from '../auth/auth.guard';
import { normalizePkMobile } from '../common/phone';
import { normalizeTags, parse } from '../common/util';
import { readTheme } from '../settings/defaults';
import { Db } from '../db/db.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { CANCEL_REASONS, OrdersService, callSchema, manualOrderSchema } from './orders.service';

const tagList = z.array(z.string().trim().max(40)).max(30);

const shipSchema = z.object({
  courierName: z.string().trim().min(2, 'Enter the courier name').max(60),
  trackingNumber: z.string().trim().min(3, 'Enter the tracking number').max(80),
});

const FILTERS: Record<string, Prisma.OrderWhereInput | (() => Prisma.OrderWhereInput)> = {
  // The calling queue: pending orders, unless a call-back time is still ahead.
  to_call: () => ({ status: 'PENDING', OR: [{ callbackAt: null }, { callbackAt: { lte: new Date() } }] }),
  call_back: { status: 'PENDING', callbackAt: { not: null } },
  no_answer: { status: 'PENDING', lastCallOutcome: { in: ['no_answer', 'number_off', 'invalid_number'] } },
  held: { status: 'PENDING', onHold: true },
  pending: { status: 'PENDING' },
  confirmed: { status: 'CONFIRMED', fulfillmentStatus: 'UNFULFILLED' },
  shipped: { fulfillmentStatus: 'SHIPPED' },
  delivered: { fulfillmentStatus: 'DELIVERED' },
  returned: { fulfillmentStatus: 'RETURNED' },
  cancelled: { status: 'CANCELLED' },
};

@Controller('admin/orders')
@UseGuards(MerchantGuard)
export class OrdersController {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly whatsapp: WhatsappService,
  ) {}

  /** Orders can only be assigned to people on this store's team. */
  private async assertMember(auth: MerchantAuth, userId: string | null) {
    if (!userId) return;
    const m = await this.db.app.membership.findUnique({ where: { userId_tenantId: { userId, tenantId: auth.tenantId } } });
    if (!m) throw new NotFoundException('That person is not on your team');
  }

  /** Search by order number, customer name, phone, tracking number or email; filter by stage and tag. */
  @Get()
  list(
    @Auth() auth: MerchantAuth,
    @Query('filter') filter?: string,
    @Query('q') q?: string,
    @Query('tag') tag?: string,
    @Query('assigned') assigned?: string,
  ) {
    const term = (q ?? '').trim().slice(0, 100);
    const f = FILTERS[filter ?? ''];
    const stage = typeof f === 'function' ? f() : f ?? {};
    const assignedWhere: Prisma.OrderWhereInput =
      assigned === 'me' ? { assignedToId: auth.userId } : assigned === 'none' ? { assignedToId: null } : assigned && /^[0-9a-f-]{36}$/i.test(assigned) ? { assignedToId: assigned } : {};
    const where: Prisma.OrderWhereInput = { AND: [stage, assignedWhere, tag ? { tags: { has: tag } } : {}, term ? searchWhere(term) : {}] };
    // The calling queues work oldest first; everything else newest first.
    const oldestFirst = filter === 'to_call' || filter === 'no_answer';
    const orderBy: Prisma.OrderOrderByWithRelationInput[] =
      filter === 'call_back' ? [{ callbackAt: 'asc' }] : [{ createdAt: oldestFirst ? 'asc' : 'desc' }];
    return this.db.tenant(auth.tenantId, (tx) =>
      tx.order.findMany({ where, orderBy, take: 200, include: { items: { select: { quantity: true } } } }),
    );
  }

  /** Reasons offered when cancelling, so they can be counted. */
  @Get('cancel-reasons')
  cancelReasons() {
    return CANCEL_REASONS;
  }

  /** Assigns orders to a team member (or nobody) for confirmation calls. */
  @Post('bulk-assign')
  @HttpCode(200)
  async bulkAssign(@Auth() auth: MerchantAuth, @Body() body: unknown) {
    const input = parse(z.object({ orderIds: z.array(z.string().uuid()).min(1).max(250), userId: z.string().uuid().nullable() }), body);
    await this.assertMember(auth, input.userId);
    return this.db.tenant(auth.tenantId, async (tx) => {
      const { count } = await tx.order.updateMany({ where: { id: { in: input.orderIds } }, data: { assignedToId: input.userId } });
      return { updated: count };
    });
  }

  /** Orders with their items and the store's details, for packing slips, invoices and labels. */
  @Post('print')
  @HttpCode(200)
  async print(@Auth() auth: MerchantAuth, @Body() body: unknown) {
    const input = parse(z.object({ orderIds: z.array(z.string().uuid()).min(1).max(250) }), body);
    const [tenant, data] = await Promise.all([
      this.db.app.tenant.findUniqueOrThrow({ where: { id: auth.tenantId } }),
      this.db.tenant(auth.tenantId, async (tx) => ({
        settings: await tx.storeSettings.findUniqueOrThrow({ where: { tenantId: auth.tenantId } }),
        orders: await tx.order.findMany({ where: { id: { in: input.orderIds } }, include: { items: true }, orderBy: { number: 'asc' } }),
      })),
    ]);
    return {
      store: {
        name: tenant.name,
        logoUrl: readTheme(data.settings.theme).logoUrl || null,
        supportPhone: data.settings.supportPhone,
        whatsappNumber: data.settings.whatsappNumber,
      },
      orders: data.orders.map((o) => ({
        id: o.id,
        name: o.name,
        createdAt: o.createdAt,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        customerName: o.customerName,
        phone: o.phone,
        addressLine: o.addressLine,
        landmark: o.landmark,
        city: o.city,
        notes: o.notes,
        subtotalPaisa: o.subtotalPaisa,
        shippingPaisa: o.shippingPaisa,
        discountPaisa: o.discountPaisa,
        totalPaisa: o.totalPaisa,
        deliveryLabel: o.deliveryLabel,
        openParcel: o.openParcel,
        courierName: o.courierName,
        trackingNumber: o.trackingNumber,
        items: o.items.map((i) => ({ title: i.title, variantTitle: i.variantTitle, sku: i.sku, quantity: i.quantity, unitPricePaisa: i.unitPricePaisa })),
      })),
    };
  }

  /** Every tag used on orders, for filters and suggestions. */
  @Get('tags')
  async tags(@Auth() auth: MerchantAuth) {
    const rows = await this.db.tenant(auth.tenantId, (tx) =>
      tx.$queryRaw<{ tag: string; count: bigint }[]>`SELECT unnest(tags) AS tag, COUNT(*) AS count FROM orders GROUP BY 1 ORDER BY 1`,
    );
    return rows.map((r) => ({ tag: r.tag, count: Number(r.count) }));
  }

  /** An order the merchant enters for a sale agreed on WhatsApp, Instagram, the phone… */
  @Post()
  async create(@Auth() auth: MerchantAuth, @Body() body: unknown) {
    const input = parse(manualOrderSchema, body);
    const order = await this.orders.createManualOrder(auth.tenantId, { ...input, tags: normalizeTags(input.tags) });
    return { id: order.id, number: order.number, name: order.name };
  }

  /** Adds and removes tags on many orders at once. */
  @Post('bulk-tags')
  @HttpCode(200)
  async bulkTags(@Auth() auth: MerchantAuth, @Body() body: unknown) {
    const input = parse(z.object({ orderIds: z.array(z.string().uuid()).min(1).max(250), add: tagList.default([]), remove: tagList.default([]) }), body);
    const add = normalizeTags(input.add);
    const remove = new Set(input.remove.map((t) => t.trim().toLowerCase()));
    return this.db.tenant(auth.tenantId, async (tx) => {
      const orders = await tx.order.findMany({ where: { id: { in: input.orderIds } }, select: { id: true, tags: true } });
      for (const o of orders) {
        const tags = normalizeTags([...o.tags.filter((t) => !remove.has(t.toLowerCase())), ...add]).slice(0, 30);
        await tx.order.update({ where: { id: o.id }, data: { tags } });
      }
      return { updated: orders.length };
    });
  }

  @Get(':id')
  async get(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(auth.tenantId, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: {
          items: true,
          calls: { orderBy: { createdAt: 'asc' } },
          events: { orderBy: { createdAt: 'asc' } },
          notifications: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (!order) throw new NotFoundException('Order not found');
      const previous = await tx.order.groupBy({
        by: ['status', 'fulfillmentStatus'],
        where: { customerId: order.customerId, id: { not: id } },
        _count: true,
      });
      const history = { total: 0, delivered: 0, returned: 0, cancelled: 0 };
      for (const row of previous) {
        history.total += row._count;
        if (row.fulfillmentStatus === 'DELIVERED') history.delivered += row._count;
        if (row.fulfillmentStatus === 'RETURNED') history.returned += row._count;
        if (row.status === OrderStatus.CANCELLED) history.cancelled += row._count;
      }
      return { ...order, customerHistory: history, whatsapp: await this.whatsapp.orderLinks(tx, order) };
    });
  }

  @Put(':id/assign')
  async assign(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { userId } = parse(z.object({ userId: z.string().uuid().nullable() }), body);
    await this.assertMember(auth, userId);
    return this.db.tenant(auth.tenantId, async (tx) => {
      await this.orders.findOrThrow(tx, { id });
      return tx.order.update({ where: { id }, data: { assignedToId: userId }, select: { id: true, assignedToId: true } });
    });
  }

  /** Records a confirmation call: confirmed, no answer, call back later, cancelled with a reason… */
  @Post(':id/calls')
  async call(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const input = parse(callSchema, body);
    const user = await this.db.app.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { id: true, name: true } });
    return this.db.tenant(auth.tenantId, async (tx) => this.orders.logCall(tx, await this.orders.findOrThrow(tx, { id }), user, input));
  }

  @Put(':id/tags')
  tagsUpdate(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { tags } = parse(z.object({ tags: tagList }), body);
    return this.db.tenant(auth.tenantId, async (tx) => {
      await this.orders.findOrThrow(tx, { id });
      return tx.order.update({ where: { id }, data: { tags: normalizeTags(tags) }, select: { id: true, tags: true } });
    });
  }

  @Put(':id/note')
  noteUpdate(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { note } = parse(z.object({ note: z.string().max(2000) }), body);
    return this.db.tenant(auth.tenantId, async (tx) => {
      await this.orders.findOrThrow(tx, { id });
      return tx.order.update({ where: { id }, data: { merchantNote: note.trim() || null }, select: { id: true, merchantNote: true } });
    });
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(auth.tenantId, async (tx) =>
      this.orders.confirm(tx, await this.orders.findOrThrow(tx, { id }), 'merchant', 'merchant'),
    );
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { reason } = parse(z.object({ reason: z.string().trim().max(200).optional() }), body ?? {});
    return this.db.tenant(auth.tenantId, async (tx) =>
      this.orders.cancel(tx, await this.orders.findOrThrow(tx, { id }), 'merchant', 'by merchant', reason),
    );
  }

  @Post(':id/ship')
  @HttpCode(200)
  ship(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const input = parse(shipSchema, body);
    return this.db.tenant(auth.tenantId, async (tx) =>
      this.orders.ship(tx, await this.orders.findOrThrow(tx, { id }), input.courierName, input.trackingNumber),
    );
  }

  @Post(':id/deliver')
  @HttpCode(200)
  deliver(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(auth.tenantId, async (tx) => this.orders.deliver(tx, await this.orders.findOrThrow(tx, { id })));
  }

  @Post(':id/return')
  @HttpCode(200)
  markReturned(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.tenant(auth.tenantId, async (tx) => this.orders.markReturned(tx, await this.orders.findOrThrow(tx, { id })));
  }

  /** Sends (or re-sends) the WhatsApp confirmation template through the merchant's Cloud API account. */
  @Post(':id/whatsapp-confirmation')
  @HttpCode(200)
  async sendWhatsapp(@Auth() auth: MerchantAuth, @Param('id', ParseUUIDPipe) id: string) {
    const notificationId = await this.db.tenant(auth.tenantId, async (tx) =>
      this.whatsapp.queueOrderConfirmation(tx, await this.orders.findOrThrow(tx, { id }), { manual: true }),
    );
    return this.whatsapp.process(auth.tenantId, notificationId!);
  }
}

function searchWhere(term: string): Prisma.OrderWhereInput {
  const or: Prisma.OrderWhereInput[] = [
    { customerName: { contains: term, mode: 'insensitive' } },
    { trackingNumber: { contains: term, mode: 'insensitive' } },
    { email: { contains: term, mode: 'insensitive' } },
    { city: { equals: term, mode: 'insensitive' } },
  ];
  const number = /^#?(\d{1,9})$/.exec(term);
  if (number) or.push({ number: Number(number[1]) });
  // "#MC1001" or "MC1001": match the stored name, with or without the leading "#".
  if (/\d/.test(term) && /^#?[\w-]{2,40}$/.test(term)) {
    or.push({ name: { equals: term, mode: 'insensitive' } }, { name: { equals: `#${term.replace(/^#/, '')}`, mode: 'insensitive' } });
  }
  const digits = term.replace(/[^\d]/g, '');
  if (digits.length >= 4 && /^[\d\s+()-]+$/.test(term)) {
    // Phones are stored as 92XXXXXXXXXX; "0300 123" and "300123" should both match.
    const full = normalizePkMobile(term);
    or.push({ phone: { contains: full ?? digits.replace(/^0/, '') } });
  }
  return { OR: or };
}

