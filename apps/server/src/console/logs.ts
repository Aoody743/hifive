import { Hono } from 'hono';
import { HFI_ERROR_CODES } from '@hfi/shared';
import { store } from '../db/store.js';
import { jsonErr, jsonOk, requireAuth, type AuthContextVariables } from './middleware.js';

export const logsRouter = new Hono<{ Variables: AuthContextVariables }>();

logsRouter.get('/logs', requireAuth, (c) => {
  const user = c.get('user');
  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const model = c.req.query('model')?.trim();
  const status = c.req.query('status')?.trim();
  const q = c.req.query('q')?.trim().toLowerCase();
  const page = Math.max(1, Number(c.req.query('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(c.req.query('pageSize') || 20)));

  let list = isAdmin && c.req.query('scope') !== 'mine'
    ? store.requestLogs
    : store.requestLogs.filter((item) => item.userId === user.id);

  if (model && model !== 'all') {
    list = list.filter((item) => item.publicModelId === model);
  }
  if (status && status !== 'all') {
    if (status === '2xx') list = list.filter((i) => i.httpStatus >= 200 && i.httpStatus < 300);
    else if (status === '4xx') list = list.filter((i) => i.httpStatus >= 400 && i.httpStatus < 500);
    else if (status === '5xx') list = list.filter((i) => i.httpStatus >= 500);
  }
  if (q) {
    list = list.filter(
      (i) =>
        i.traceId.toLowerCase().includes(q) ||
        i.publicModelId.toLowerCase().includes(q) ||
        i.keyPrefix.toLowerCase().includes(q) ||
        (i.resolvedModelId || '').toLowerCase().includes(q),
    );
  }

  const total = list.length;
  const start = (page - 1) * pageSize;
  const rows = list.slice(start, start + pageSize);

  return jsonOk(c, rows, { page, pageSize, total });
});

logsRouter.get('/logs/:id', requireAuth, (c) => {
  const user = c.get('user');
  const isAdmin = user.role === 'super_admin' || user.role === 'admin';
  const id = Number(c.req.param('id'));
  const entry = store.requestLogs.find((item) => item.id === id);
  if (!entry) return jsonErr(c, 404, HFI_ERROR_CODES.VALIDATION_ERROR, '日志不存在');
  if (!isAdmin && entry.userId !== user.id) {
    return jsonErr(c, 403, HFI_ERROR_CODES.FORBIDDEN, '无权查看他人请求日志');
  }
  return jsonOk(c, entry);
});
