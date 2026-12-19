import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityReturnContext, navigateActivity, parseActivityRoute, returnFromActivity } from '../src/lib/router.ts';

function browser(pathname, initialState = null) {
  let state = initialState;
  const calls = [];
  const location = { pathname, search: '' };
  const setUrl = url => {
    const next = new URL(url, 'http://localhost');
    location.pathname = next.pathname;
    location.search = next.search;
  };
  const history = {
    get state() { return state; },
    pushState(next, _, url) { state = next; setUrl(url); calls.push(['push', url]); },
    replaceState(next, _, url) { state = next; setUrl(url); calls.push(['replace', url]); },
    back() { calls.push(['back']); },
  };
  return { window: { location, history }, calls };
}

function mockBrowser(t, fake) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fake.window });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  });
}

test('dynamic activity paths are parsed without accepting malformed escapes or extra routes', () => {
  assert.deepEqual(parseActivityRoute('/activities/a%20b/attempts/c'), { activityId: 'a b', attemptId: 'c' });
  assert.deepEqual(parseActivityRoute('/activities/a/'), { activityId: 'a' });
  for (const path of ['/activities/%ZZ', '/activities/a/answers', '//activities/a', '/chat']) {
    assert.equal(parseActivityRoute(path), null);
  }
});

test('opening and changing attempts retain the source chat without extra back-stack entries', t => {
  const fake = browser('/chat');
  mockBrowser(t, fake);
  navigateActivity('a/b', undefined, { chatId: 'chat-1' });
  assert.equal(fake.window.location.pathname, '/activities/a%2Fb');
  assert.deepEqual(activityReturnContext(), { path: '/chat', query: '', chatId: 'chat-1' });
  navigateActivity('a/b', 'attempt-1');
  navigateActivity('a/b', 'attempt-2');
  assert.deepEqual(fake.calls.map(call => call[0]), ['push', 'replace', 'replace']);
  assert.equal(activityReturnContext().chatId, 'chat-1');
  returnFromActivity();
  assert.deepEqual(fake.calls.at(-1), ['back']);
});

test('a direct deep link exits to learning and cannot redirect outside the app', t => {
  const fake = browser('/activities/a');
  mockBrowser(t, fake);
  navigateActivity('a', 'attempt-1');
  assert.deepEqual(activityReturnContext(), { path: '/', query: '' });
  returnFromActivity();
  assert.deepEqual(fake.calls.at(-1), ['replace', '/']);

  fake.window.history.replaceState({ activityReturnTo: 'https://example.com', activityChatId: 123 }, '', '/activities/a');
  assert.deepEqual(activityReturnContext(), { path: '/', query: '' });
  fake.window.history.replaceState({ activityReturnTo: '/notes?course=y9-general-english' }, '', '/activities/a');
  assert.deepEqual(activityReturnContext(), { path: '/notes', query: '?course=y9-general-english' });
});
