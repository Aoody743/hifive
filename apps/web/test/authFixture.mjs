export function token(sub, version = 1) {
  return `test.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.${version}`;
}

export function mockStorage(t, initial = {}) {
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
