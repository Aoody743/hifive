import type { Context, Next } from 'hono';
import { HFI_ERROR_CODES, type UserRole } from '@hfi/shared';
import { store, type UserRecord } from '../db/store.js';
import { verifyAccessToken } from '../security/jwt.js';

export interface AuthContextVariables {
  user: UserRecord;
}

export function jsonOk<T>(c: Context, data: T, meta?: { page?: number; pageSize?: number; total?: number }, status = 200) {
  return c.json({ ok: true, data, ...(meta ? { meta } : {}) }, status as 200);
}

export function jsonErr(c: Context, status: number, code: string, message: string, details?: unknown) {
  return c.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    status as 400,
  );
}

export function clientIpOf(c: Context): string {
  return c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
}

export function recordAudit(c: Context, actor: UserRecord, action: string, targetType: string, targetId: string, diffSummary: Record<string, unknown> = {}) {
  store.auditLogs.unshift({
    id: store.nextAuditId(),
    actorId: actor.id,
    actorEmail: actor.email,
    action,
    targetType,
    targetId,
    diffSummary,
    ipAddress: clientIpOf(c),
    createdAt: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) store.auditLogs.length = 500;
}

export async function requireAuth(c: Context<{ Variables: AuthContextVariables }>, next: Next) {
  const auth = c.req.header('authorization');
  const token = auth && auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'Missing access token');
  }
  const claims = await verifyAccessToken(token);
  if (!claims) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'Access token invalid or expired');
  }
  const user = store.users.find((u) => u.id === claims.sub && u.status === 'active');
  if (!user) {
    return jsonErr(c, 401, HFI_ERROR_CODES.UNAUTHORIZED, 'User not found or suspended');
  }
  c.set('user', user);
  await next();
}

export function requireRole(...roles: UserRole[]) {
  return async (c: Context<{ Variables: AuthContextVariables }>, next: Next) => {
    const user = c.get('user');
    if (!user || !roles.includes(user.role)) {
      return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, 'Insufficient role permissions');
    }
    await next();
  };
}
