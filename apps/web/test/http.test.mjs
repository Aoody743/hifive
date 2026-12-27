import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticatedFetch, getStoredToken, setStoredToken } from '../src/lib/http.ts';

import { mockStorage, token } from './authFixture.mjs';

const expired = token('A');
const fresh = token('A', 2);

test('a 401 refreshes the token once and retries the original request body', async t => {
  mockStorage(t, { hfi_access_token: expired });
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push({ url: String(url), auth: new Headers(options.headers).get('authorization'), body: options.body });
    if (String(url).endsWith('/api/v1/auth/refresh')) {
      return Response.json({ ok: true, data: { accessToken: fresh } });
    }
    if (options.headers.get('authorization') !== `Bearer ${fresh}`) {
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
  assert.equal(seen[2].auth, `Bearer ${fresh}`);
  assert.equal(seen[2].body, JSON.stringify({ model: 'test' }));
  assert.equal(getStoredToken(), fresh);
});

test('concurrent 401s share a single token refresh', async t => {
  mockStorage(t, { hfi_access_token: expired });
  let refreshes = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).endsWith('/api/v1/auth/refresh')) {
      refreshes++;
      await new Promise(r => setTimeout(r, 20));
      return Response.json({ ok: true, data: { accessToken: fresh } });
    }
    const auth = new Headers(options.headers).get('authorization');
    return auth === `Bearer ${fresh}`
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
  assert.equal(getStoredToken(), fresh);
});

test('a failed refresh returns the 401 and clears the stale token', async t => {
  mockStorage(t, { hfi_access_token: expired });
  t.mock.method(globalThis, 'fetch', async url =>
    String(url).endsWith('/api/v1/auth/refresh')
      ? Response.json({ ok: false }, { status: 401 })
      : Response.json({ ok: false }, { status: 401 }));

  const res = await authenticatedFetch('/api/v1/playground/chat', { method: 'POST', body: '{}' });
  assert.equal(res.status, 401);
  assert.equal(getStoredToken(), null);
});

const chat = () => authenticatedFetch('/api/v1/playground/chat', { method: 'POST', body: 'private' });

test('a switch before the 401 prevents both refresh and replay', async t => {
  mockStorage(t, { hfi_access_token: expired });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    setStoredToken(token('B'));
    return new Response(null, { status: 401 });
  });
  assert.equal((await chat()).status, 401);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(getStoredToken(), token('B'));
});

for (const [name, stored, result] of [
  ['logout during refresh', null, fresh],
  ['switch during refresh', token('B'), fresh],
  ['switch during rejected refresh', token('B'), null],
  ['refresh cookie belongs to another account', expired, token('B')],
]) {
  test(name + ' prevents replay and preserves session state', async t => {
    mockStorage(t, { hfi_access_token: expired });
    const fetch = t.mock.method(globalThis, 'fetch', async url => {
      if (url.endsWith('/auth/refresh')) {
        setStoredToken(stored);
        if (result) return Response.json({ ok: true, data: { accessToken: result } });
      }
      return new Response(null, { status: 401 });
    });
    assert.equal((await chat()).status, 401);
    assert.equal(fetch.mock.callCount(), 2);
    assert.equal(getStoredToken(), stored);
  });
}

test('a late 401 reuses a newer token for the same account', async t => {
  mockStorage(t, { hfi_access_token: expired });
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    seen.push([url, options.headers.get('Authorization')]);
    setStoredToken(fresh);
    return new Response(null, { status: seen.length === 1 ? 401 : 200 });
  });
  assert.equal((await chat()).status, 200);
  assert.deepEqual(seen, [expired, fresh].map(value => ['/api/v1/playground/chat', `Bearer ${value}`]));
});
