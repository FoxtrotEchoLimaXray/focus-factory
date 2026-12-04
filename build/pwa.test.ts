import { describe, expect, it } from 'vitest';
import { CACHE_PREFIX, precacheList, serviceWorkerSource } from './pwa';

describe('precacheList', () => {
  it('always includes index.html, drops maps and the worker, sorts and dedupes', () => {
    expect(
      precacheList([
        'assets/app-1.js',
        'assets/app-1.js.map',
        'sw.js',
        'icons\\a.png',
        'index.html',
      ]),
    ).toEqual(['assets/app-1.js', 'icons/a.png', 'index.html']);
  });
});

/** Run the generated worker against fake browser APIs. */
function loadWorker(files: string[], version = 'v1') {
  const handlers: Record<string, (e: unknown) => void> = {};
  const stores = new Map<string, Map<string, string>>();
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return { addAll: async (urls: string[]) => urls.forEach((u) => store.set(u, `body:${u}`)) };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    // Like a server sending "Vary: Origin": CORS requests carry an Origin header the
    // precache requests did not, so they only match with ignoreVary.
    match: async (
      req: string | { url: string; mode?: string },
      opts?: { ignoreVary?: boolean },
    ) => {
      const url = typeof req === 'string' ? req : req.url;
      if (typeof req !== 'string' && req.mode === 'cors' && !opts?.ignoreVary) return undefined;
      for (const store of stores.values()) {
        for (const [k, v] of store) if (new URL(k, 'https://x.test/app/').href === url) return v;
      }
      return undefined;
    },
  };
  const self = {
    registration: { scope: 'https://x.test/app/' },
    location: { origin: 'https://x.test' },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
  };
  const fetch = async () => 'network';
  new Function('self', 'caches', 'fetch', serviceWorkerSource(files, version))(self, caches, fetch);

  const run = async (type: string, event: Record<string, unknown> = {}) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]({
      ...event,
      waitUntil: (p: Promise<unknown>) => (done = p),
      respondWith: (p: Promise<unknown>) => (done = p),
    });
    return done;
  };
  return { run, stores };
}

describe('generated service worker', () => {
  it('precaches every file on install', async () => {
    const w = loadWorker(['index.html', 'assets/a.js']);
    await w.run('install');
    expect([...w.stores.get(CACHE_PREFIX + 'v1')!.keys()]).toEqual([
      './index.html',
      './assets/a.js',
    ]);
  });

  it('deletes caches from older builds on activate', async () => {
    const w = loadWorker(['index.html'], 'v2');
    w.stores.set(CACHE_PREFIX + 'v1', new Map());
    w.stores.set('someone-else', new Map());
    await w.run('install');
    await w.run('activate');
    expect([...w.stores.keys()].sort()).toEqual([CACHE_PREFIX + 'v2', 'someone-else']);
  });

  it('serves the app offline: navigations get index.html, assets come from cache', async () => {
    const w = loadWorker(['index.html', 'assets/a.js']);
    await w.run('install');
    const nav = await w.run('fetch', {
      request: { method: 'GET', mode: 'navigate', url: 'https://x.test/app/?x=1' },
    });
    expect(nav).toBe('body:./index.html');
    const asset = await w.run('fetch', {
      request: { method: 'GET', mode: 'cors', url: 'https://x.test/app/assets/a.js' },
    });
    expect(asset).toBe('body:./assets/a.js');
    const missing = await w.run('fetch', {
      request: { method: 'GET', mode: 'cors', url: 'https://x.test/app/other.js' },
    });
    expect(missing).toBe('network');
  });
});
