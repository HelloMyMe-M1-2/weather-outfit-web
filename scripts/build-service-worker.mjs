import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const build = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', build), { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(fileURLToPath(build), join(entry.parentPath, entry.name)).split(sep).join('/'));
const paths = ['index.html', 'manifest.webmanifest', 'icons/hmm.svg', 'icons/hmm-192.png', 'icons/hmm-512.png', ...assets].sort();
const hash = createHash('sha256');
hash.update(await readFile(new URL(import.meta.url)));
for (const path of paths) hash.update(await readFile(new URL(path, build)));

await writeFile(new URL('sw.js', build), `
const prefix = 'hmm-shell-';
const cacheName = prefix + ${JSON.stringify(hash.digest('hex').slice(0, 16))};
const shell = ${JSON.stringify(paths.map((path) => path === 'index.html' ? '/' : `/${path}`))};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shell)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith(prefix) && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match('/')));
  } else if (shell.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.pathname)) ?? fetch(request)));
  }
});
self.addEventListener('push', (event) => {
  let data;
  try { data = event.data?.json(); } catch { /* Still show a notification. */ }
  event.waitUntil(self.registration.showNotification(data?.title ?? 'HMM · 오늘의 옷차림', {
    body: data?.body ?? '오늘 예보를 확인해 보세요.',
    icon: '/icons/hmm-192.png',
    data: data?.url,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL('/', self.location.origin);
  const path = event.notification.data;
  if (typeof path === 'string' && /^\\/\\?notice=[a-f\\d-]{36}$/.test(path)) {
    url.search = path.slice(1);
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const match = windows.find((client) => client.url === url.href);
    if (match) return match.focus();
    return self.clients.openWindow(url.href);
  })());
});
`);
