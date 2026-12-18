import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { Auth, MerchantAuth, MerchantGuard, OwnerOnly } from '../auth/auth.guard';
import { hashPassword } from '../common/crypto';
import { parse } from '../common/util';
import { Db } from '../db/db.service';

const addSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200),
  password: z.string().min(8, 'The password must be at least 8 characters').max(200).optional(),
  role: z.enum(['owner', 'staff']).default('staff'),
});

/**
 * Store staff, such as the people who call customers to confirm orders.
 * Staff can work on orders, customers and products; only owners change
 * settings, WhatsApp, payments and staff.
 */
@Controller('admin/staff')
@UseGuards(MerchantGuard)
export class StaffController {
  constructor(private readonly db: Db) {}

  /** Everyone in the store; every member can see the list (it is used to assign orders). */
  @Get()
  async list(@Auth() auth: MerchantAuth) {
    const members = await this.db.app.membership.findMany({
      where: { tenantId: auth.tenantId },
      include: { user: { select: { id: true, name: true, email: true, createdAt: true } } },
      orderBy: { user: { createdAt: 'asc' } },
    });
    return members.map((m) => ({ ...m.user, role: m.role === 'owner' ? 'owner' : 'staff', you: m.userId === auth.userId }));
  }

  @Post()
  @OwnerOnly()
  async add(@Auth() auth: MerchantAuth, @Body() body: unknown) {
    const input = parse(addSchema, body);
    const existing = await this.db.app.user.findUnique({ where: { email: input.email } });
    if (existing) {
      const already = await this.db.app.membership.findUnique({ where: { userId_tenantId: { userId: existing.id, tenantId: auth.tenantId } } });
      if (already) throw new ConflictException({ field: 'email', message: 'This person is already on your team' });
    } else if (!input.password) {
      throw new BadRequestException({ field: 'password', message: 'Set a password for their new login' });
    }
    const user =
      existing ??
      (await this.db.app.user.create({ data: { email: input.email, name: input.name, passwordHash: hashPassword(input.password!) } }));
    await this.db.app.membership.create({ data: { userId: user.id, tenantId: auth.tenantId, role: input.role } });
    // An existing Shopistan login keeps its own password.
    return { id: user.id, existingLogin: !!existing };
  }

  @Put(':userId/role')
  @OwnerOnly()
  async setRole(@Auth() auth: MerchantAuth, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const { role } = parse(z.object({ role: z.enum(['owner', 'staff']) }), body);
    await this.assertNotLastOwner(auth, userId, role);
    const { count } = await this.db.app.membership.updateMany({ where: { userId, tenantId: auth.tenantId }, data: { role } });
    if (!count) throw new NotFoundException('Not on your team');
    return { ok: true };
  }

  @Delete(':userId')
  @OwnerOnly()
  async remove(@Auth() auth: MerchantAuth, @Param('userId', ParseUUIDPipe) userId: string) {
    if (userId === auth.userId) throw new BadRequestException('You cannot remove yourself');
    await this.assertNotLastOwner(auth, userId, null);
    const { count } = await this.db.app.membership.deleteMany({ where: { userId, tenantId: auth.tenantId } });
    if (!count) throw new NotFoundException('Not on your team');
    // Sign them out of this store straight away; their orders stay assigned for history.
    await this.db.app.session.deleteMany({ where: { userId, tenantId: auth.tenantId } });
    return { ok: true };
  }

  private async assertNotLastOwner(auth: MerchantAuth, userId: string, nextRole: string | null) {
    const target = await this.db.app.membership.findUnique({ where: { userId_tenantId: { userId, tenantId: auth.tenantId } } });
    if (!target || target.role !== 'owner' || nextRole === 'owner') return;
    const owners = await this.db.app.membership.count({ where: { tenantId: auth.tenantId, role: 'owner' } });
    if (owners <= 1) throw new BadRequestException('A store needs at least one owner');
  }
}
