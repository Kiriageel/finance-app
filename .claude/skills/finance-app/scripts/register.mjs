import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
  clear: () => store.clear()
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, writable: true, configurable: true });
