/**
 * Minimal offline support without extra dependencies: at build time, list
 * every emitted file and write a service worker that precaches them.
 * New builds get a new cache name, so old files are cleaned up on activation.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

export const CACHE_PREFIX = 'focus-factory-';

/** Files to precache: sorted, unique, without source maps or the worker itself. */
export function precacheList(files: string[]): string[] {
  const keep = files
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => !f.endsWith('.map') && f !== 'sw.js');
  return [...new Set(['index.html', ...keep])].sort();
}

/** The service worker source. Paths are relative to the worker's scope. */
export function serviceWorkerSource(files: string[], version: string): string {
  return `// Generated at build time by build/pwa.ts. Do not edit.
const CACHE = ${JSON.stringify(CACHE_PREFIX + version)};
const FILES = ${JSON.stringify(files.map((f) => './' + f))};
const INDEX = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(${JSON.stringify(CACHE_PREFIX)}) && k !== CACHE)
          .map((k) => caches.delete(k)),
      ),
    ),
  );
});

// Cache first: the app is fully static, and a new version arrives as a new
// worker with a new cache (it takes over the next time the app is opened).
// ignoreVary: some servers (vite preview) send "Vary: Origin", and module scripts
// are requested with an Origin header that the precache requests lacked, so a
// strict match would miss every script when offline.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match(INDEX, { ignoreVary: true }).then((hit) => hit || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)));
});
`;
}

function listFiles(dir: string): string[] {
  let out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    out = statSync(full).isDirectory() ? out.concat(listFiles(full)) : out.concat(full);
  }
  return out;
}

export function serviceWorkerPlugin(): Plugin {
  let publicDir = '';
  return {
    name: 'focus-factory:service-worker',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_options, bundle) {
      const publicFiles = publicDir ? listFiles(publicDir) : [];
      const files = precacheList([
        ...Object.keys(bundle),
        ...publicFiles.map((f) => relative(publicDir, f)),
      ]);
      // Version changes whenever any file name (content-hashed) or public file changes.
      const hash = createHash('sha256').update(files.join('\n'));
      for (const f of publicFiles) hash.update(readFileSync(f));
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: serviceWorkerSource(files, hash.digest('hex').slice(0, 12)),
      });
    },
  };
}
