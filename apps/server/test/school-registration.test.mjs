import assert from 'node:assert/strict';
import { test } from 'node:test';

Object.assign(process.env, {
  NODE_ENV: 'test', STORAGE_DRIVER: 'memory', REDIS_URL: '', DATABASE_URL: '',
  REQUIRE_EMAIL_VERIFICATION: 'true', SMTP_ENABLED: 'false', SMTP_PASS: '',
  WEB_ORIGIN: 'https://hifive.example.org',
});
const { createApp } = await import('../dist/app.js');
const { renderEmailTemplate } = await import('../dist/mail/templates.js');
const { store } = await import('../dist/db/store.js');
const app = createApp();
async function auth(path, body) {
  const res = await app.request('/api/v1/auth/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: process.env.WEB_ORIGIN },
    body: JSON.stringify(body),
  });
  assert.equal(res.headers.get('access-control-allow-origin'), process.env.WEB_ORIGIN);
  return { status: res.status, data: (await res.json()).data };
}
const student = { username: 'campus_demo', password: 'test-only123', email: 'campus.test@gdhfi.com' };

test('school domain is enforced on registration and sending codes', async () => {
  const before = store.emailCodes.length;
  for (const email of ['test@example.org', 'test@sub.gdhfi.com', 'test@gdhfi.com.invalid', 'test@notgdhfi.com']) {
    assert.equal((await auth('send-code', { email })).status, 400);
    assert.equal((await auth('register', { ...student, email })).status, 400);
  }
  assert.equal(store.emailCodes.length, before);
});

test('a school account needs its own OTP, with case-insensitive domain matching', async () => {
  const { data } = await auth('send-code', { email: student.email.toUpperCase() });
  assert.match(data.devPreviewCode, /^\d{6}$/);
  assert.equal((await auth('register', student)).status, 400);
  assert.equal((await auth('register', { ...student, email: 'different@gdhfi.com', code: data.devPreviewCode })).status, 400);
  assert.equal((await auth('register', { ...student, code: data.devPreviewCode })).status, 201);
  assert.equal((await auth('register', { ...student, code: data.devPreviewCode })).status, 409);
});

test('bilingual OTP messages escape values and include a plain text fallback', () => {
  for (const language of ['zh-CN', 'en']) for (const key of ['verify_register', 'reset_password']) {
    const mail = renderEmailTemplate(key, { language, code: '001234', email: '<test>@gdhfi.com' });
    assert.ok(mail.html.includes('001234') && mail.text.includes('001234'));
    assert.ok(mail.html.includes('&lt;test&gt;') && !mail.html.includes('<test>'));
    assert.match(mail.text, /10 (分钟|minutes)/);
  }
});

test('only a super admin can provision external users without a registration OTP', async () => {
  const { signAccessToken } = await import('../dist/security/jwt.js');
  const input = { email: 'Outside+1@Example.org', password: 'local-test-only-123' };
  async function create(role, body = input) {
    const actor = store.users.find(u => u.role === role);
    const headers = { 'Content-Type': 'application/json' };
    if (role) {
      assert.ok(actor);
      headers.Authorization = 'Bearer ' + await signAccessToken({ sub: actor.id, role, email: actor.email, username: actor.username });
    }
    return app.request('/api/v1/admin/users', { method: 'POST', headers, body: JSON.stringify(body) });
  }
  assert.equal((await create()).status, 401);
  assert.equal((await create('user')).status, 403);
  assert.equal((await create('super_admin', { ...input, password: 'short' })).status, 400);
  assert.equal((await create('super_admin', { ...input, role: 'admin' })).status, 400);
  const res = await create('super_admin');
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('set-cookie'), null);
  const { data } = await res.json();
  assert.equal(data.role, 'user');
  assert.equal(data.email, input.email.toLowerCase());
  assert.ok(!('passwordHash' in data));
  assert.ok(!JSON.stringify(store.auditLogs).includes(input.password));
  assert.equal((await create('super_admin', { ...input, email: data.email })).status, 409);
  assert.equal((await auth('login', { identifier: input.email, password: input.password })).status, 200);
  const other = await create('super_admin', { ...input, email: 'outside+1@example.net' });
  assert.equal(other.status, 201);
  assert.notEqual((await other.json()).data.username, data.username);
});
