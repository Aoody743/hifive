import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { DEFAULT_PLATFORM_NAME } from '@hfi/shared';
import { env } from './config/env.js';
import { authRouter } from './console/auth.js';
import { activitiesRouter } from './console/activities.js';
import { billingRouter } from './console/billing.js';
import { keysRouter } from './console/keys.js';
import { logsRouter } from './console/logs.js';
import { modelsRouter } from './console/models.js';
import { notesRouter } from './console/notes.js';
import { playgroundRouter } from './console/playground.js';
import { providersRouter } from './console/providers.js';
import { settingsRouter } from './console/settings.js';
import { statsRouter } from './console/stats.js';
import { store } from './db/store.js';
import { saveStore } from './db/persistence.js';
import { gatewayRouter } from './gateway/router.js';
import { runtimeStore } from './runtime/store.js';

export function createApp() {
  const app = new Hono();
  app.use('*', async (c, next) => {
    await next();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) await saveStore();
  });

  const allowedOrigins = new Set(
    [
      env.WEB_ORIGIN,
      env.PUBLIC_URL,
      'http://127.0.0.1:5173',
      'http://localhost:5173',
    ].filter(Boolean),
  );

  app.use(
    '/api/*',
    cors({
      origin: (origin) => (allowedOrigins.has(origin) ? origin : env.WEB_ORIGIN),
      credentials: true,
      exposeHeaders: ['Content-Disposition', 'x-hfi-trace-id', 'x-hfi-resolved-model'],
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );

  app.use(
    '/v1/*',
    cors({
      origin: '*',
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'x-api-key',
        'anthropic-version',
        'x-magpie-session',
        'x-hfi-session-id',
        'x-magpie-effort',
      ],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
    }),
  );

  app.get('/healthz', (c) => {
    return c.json({
      ok: true,
      service: 'hfi-server',
      storageDriver: env.STORAGE_DRIVER,
      runtimeMode: runtimeStore.mode,
      providers: store.providers.length,
      models: store.models.length,
      timestamp: new Date().toISOString(),
    });
  });

  // Data plane (/v1/*)
  app.route('/v1', gatewayRouter);

  // Control plane (/api/v1/*)
  const api = new Hono();
  api.route('/', authRouter);
  api.route('/', activitiesRouter);
  api.route('/', statsRouter);
  api.route('/', keysRouter);
  api.route('/', providersRouter);
  api.route('/', modelsRouter);
  api.route('/', notesRouter);
  api.route('/', logsRouter);
  api.route('/', billingRouter);
  api.route('/', playgroundRouter);
  api.route('/', settingsRouter);

  app.route('/api/v1', api);

  app.onError((err, c) => {
    console.error(`[${DEFAULT_PLATFORM_NAME} Server Error]`, err);
    return c.json(
      {
        ok: false,
        error: {
          code: 'hfi_internal_error',
          message: err.message || 'Internal server error',
        },
      },
      500,
    );
  });

  return app;
}
