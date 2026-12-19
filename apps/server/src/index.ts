import { serve } from '@hono/node-server';
import { DEFAULT_PLATFORM_NAME } from '@hfi/shared';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { closePostgresPool } from './db/index.js';
import { loadStore, saveStore } from './db/persistence.js';
import { runtimeStore } from './runtime/store.js';

await loadStore();
const app = createApp();

const server = serve(
  {
    fetch: app.fetch,
    hostname: process.env.HFI_BIND_HOST || (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
    port: env.PORT,
  },
  (info) => {
    console.info(`[${DEFAULT_PLATFORM_NAME} Server] Listening on http://127.0.0.1:${info.port}`);
    console.info(`[${DEFAULT_PLATFORM_NAME} Server] Storage=${env.STORAGE_DRIVER}, Runtime=${runtimeStore.mode}`);
  },
);

async function shutdown(signal: string) {
  console.info(`[${DEFAULT_PLATFORM_NAME} Server] Received ${signal}, closing gracefully...`);
  await new Promise<void>(resolve => server.close(() => resolve()));
  await saveStore();
  await runtimeStore.close();
  await closePostgresPool();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
