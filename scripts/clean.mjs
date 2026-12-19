import { rmSync } from 'node:fs';

// Only reproducible build outputs. Never remove course sources, credentials or runtime data.
for (const output of ['apps/server/dist', 'apps/web/dist', 'packages/shared/dist', 'packages/shared/src/generated']) {
  rmSync(new URL('../' + output, import.meta.url), { recursive: true, force: true });
}
