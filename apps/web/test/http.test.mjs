import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticatedFetch, getStoredToken, setStoredToken } from '../src/lib/http.ts';

function mockStorage(t, initial = {}) {
  const data = new Map(Object.entries(initial));
  const storage = {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: k => data.delete(k),
  };
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
    else delete globalThis.localStorage;
  });
  return storage;
}

test('a 401 refreshes the token once and retries the original request body', async t => {
  mockStorage(t, { hfi_access_token: 'expired-token' });
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push({ url: String(url), auth: new Headers(options.headers).get('authorization'), body: options.body });
    if (String(url).endsWith('/api/v1/auth/refresh')) {
      return Response.json({ ok: true, data: { accessToken: 'fresh-token' } });
    }
    if (options.headers.get('authorization') !== 'Bearer fresh-token') {
      return Response.json({ ok: false }, { status: 401 });
    }
    return Response.json({ ok: true, reply: 'done' });
  });

  const res = await authenticatedFetch('/api/v1/playground/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'test' }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).reply, 'done');
  assert.equal(seen.length, 3);
  assert.match(seen[1].url, /\/api\/v1\/auth\/refresh$/);
  assert.equal(seen[2].auth, 'Bearer fresh-token');
  assert.equal(seen[2].body, JSON.stringify({ model: 'test' }));
  assert.equal(getStoredToken(), 'fresh-token');
});

test('concurrent 401s share a single token refresh', async t => {
  mockStorage(t, { hfi_access_token: 'expired-token' });
  let refreshes = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).endsWith('/api/v1/auth/refresh')) {
      refreshes++;
      await new Promise(r => setTimeout(r, 20));
      setStoredToken('fresh-token');
      return Response.json({ ok: true, data: { accessToken: 'fresh-token' } });
    }
    const auth = new Headers(options.headers).get('authorization');
    return auth === 'Bearer fresh-token'
      ? Response.json({ ok: true })
      : Response.json({ ok: false }, { status: 401 });
  });

  const [a, b] = await Promise.all([
    authenticatedFetch('/api/v1/playground/chat', { method: 'POST', body: 'a' }),
    authenticatedFetch('/api/v1/playground/chat', { method: 'POST', body: 'b' }),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(refreshes, 1);
  assert.equal(getStoredToken(), 'fresh-token');
});

test('a failed refresh returns the 401 and clears the stale token', async t => {
  mockStorage(t, { hfi_access_token: 'expired-token' });
  t.mock.method(globalThis, 'fetch', async url =>
    String(url).endsWith('/api/v1/auth/refresh')
      ? Response.json({ ok: false }, { status: 401 })
      : Response.json({ ok: false }, { status: 401 }));

  const res = await authenticatedFetch('/api/v1/playground/chat', { method: 'POST', body: '{}' });
  assert.equal(res.status, 401);
  assert.equal(getStoredToken(), null);
});
