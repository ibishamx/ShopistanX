import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { sha256 } from '../common/crypto';
import { Db } from '../db/db.service';

export const SESSION_COOKIE = 'sx_session';

export type StaffRole = 'owner' | 'staff';

export interface MerchantAuth {
  sessionId: string;
  userId: string;
  tenantId: string;
  role: StaffRole;
}

const OWNER_ONLY = 'shopistan:owner-only';
/** Route (or controller) only store owners may use: settings, WhatsApp, staff, payments. */
export const OwnerOnly = () => SetMetadata(OWNER_ONLY, true);

/**
 * Merchant Admin requests. The tenant comes from the server-side session,
 * never from anything the client sends.
 */
@Injectable()
export class MerchantGuard implements CanActivate {
  constructor(
    private readonly db: Db,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { auth?: MerchantAuth }>();
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException('Not signed in');

    const session = await this.db.app.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { tenant: true },
    });
    if (!session || session.expiresAt < new Date()) throw new UnauthorizedException('Session expired');

    // The membership is re-checked on every request so removing a user takes effect at once.
    const membership = await this.db.app.membership.findUnique({
      where: { userId_tenantId: { userId: session.userId, tenantId: session.tenantId } },
    });
    if (!membership) throw new UnauthorizedException('No access to this store');

    if (session.tenant.status === 'SUSPENDED' || session.tenant.status === 'DEACTIVATED') {
      throw new ForbiddenException({
        code: 'STORE_SUSPENDED',
        message: 'This store has been suspended. Please contact Shopistan support.',
      });
    }

    const role: StaffRole = membership.role === 'owner' ? 'owner' : 'staff';
    const ownerOnly = this.reflector.getAllAndOverride<boolean>(OWNER_ONLY, [context.getHandler(), context.getClass()]);
    if (ownerOnly && role !== 'owner') {
      throw new ForbiddenException({ code: 'OWNER_ONLY', message: 'Only the store owner can do this.' });
    }

    req.auth = { sessionId: session.id, userId: session.userId, tenantId: session.tenantId, role };
    return true;
  }
}

export const Auth = createParamDecorator((_: unknown, context: ExecutionContext): MerchantAuth => {
  return context.switchToHttp().getRequest().auth;
});
