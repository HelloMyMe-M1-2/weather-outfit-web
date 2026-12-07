import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { pushApi } from '../server/push.ts';
import type { PushEnv } from '../server/push.ts';
import { dateKey, shiftDay } from '../src/weather.ts';

const base = 'https://hmm.example';
const browserToken = randomBytes(32).toString('base64url');
const dispatchToken = randomBytes(32).toString('base64url');
const browserKey = createECDH('prime256v1');
const provider = 'https://web.push.apple.com/test-subscription';
const settings = {
  time: '07:30', location: 'mangwon',
  subscription: { endpoint: provider, keys: { p256dh: browserKey.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') } },
  profile: { daily: { departure: '08:00', returnTime: '18:00' }, warmth: 0 },
};

function request(path: string, method = 'GET', token = browserToken, body?: unknown) {
  return new Request(`${base}/api/push/${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function fixtures(now: Date) {
  const day = dateKey(now);
  const time = [shiftDay(day, -1), day, shiftDay(day, 1)].flatMap((date) => Array.from({ length: 24 }, (_, hour) =>
    `${date}T${String(hour).padStart(2, '0')}:00`));
  return {
    location: 'mangwon',
    fetchedAt: now.toISOString(),
    hours: time.map((key) => ({
      time: key, feelsLike: 2, code: key === `${day}T08:00` ? 61 : 0, rainChance: null, wind: null, humidity: null, sunshine: null,
    })),
  };
}

test('registers, tests and schedules one personalized push with a saved outfit snapshot', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(await readFile(new URL('../drizzle/0000_push.sql', import.meta.url), 'utf8'));
  const DB: NonNullable<PushEnv['DB']> = {
    prepare(query) {
      const statement = db.prepare(query);
      let bindings: Parameters<typeof statement.run> = [];
      return {
        bind(...values) { bindings = values; return this; },
        async first<T>() { return (statement.get(...bindings) ?? null) as T | null; },
        async all<T>() { return { results: statement.all(...bindings) as T[] }; },
        async run() { return { meta: { changes: Number(statement.run(...bindings).changes) } }; },
      };
    },
  };
  const vapid = createECDH('prime256v1');
  vapid.generateKeys();
  const env = {
    DB, PUSH_PUBLIC_KEY: vapid.getPublicKey().toString('base64url'),
    PUSH_PRIVATE_KEY: Buffer.from(vapid.getPrivateKey().toString('hex').padStart(64, '0'), 'hex').toString('base64url'),
    PUSH_SUBJECT: base, PUSH_DISPATCH_KEY: dispatchToken,
  };
  const day = dateKey(new Date());
  const registered = new Date(`${day}T06:55:00+09:00`);
  const scheduled = new Date(`${day}T07:37:00+09:00`);
  let messages = 0;
  let responseCode = 201;
  t.mock.method(globalThis, 'fetch', async (url: URL | string, init?: RequestInit) => {
    assert.equal(url, provider);
    assert.equal(init?.redirect, 'manual');
    const headers = new Headers(init?.headers);
    assert.match(headers.get('Authorization') ?? '', /^vapid t=.+, k=.+$/);
    assert.equal(headers.get('Content-Encoding'), 'aes128gcm');
    messages++;
    return new Response(null, { status: responseCode });
  });

  const invalid = { ...settings, subscription: { ...settings.subscription, endpoint: 'https://web.push.apple.com.evil.example/a' } };
  assert.equal((await pushApi(request('settings', 'PUT', browserToken, invalid), env, registered)).status, 400);
  assert.equal((await pushApi(request('dispatch', 'POST'), env, scheduled)).status, 401);
  assert.equal((await pushApi(request('settings', 'PUT', browserToken, settings), env, registered)).status, 200);
  assert.equal((await pushApi(request('settings', 'PUT', dispatchToken, settings), env, registered)).status, 409);
  assert.deepEqual(await (await pushApi(request('settings'), env, registered)).json(), { time: '07:30', location: 'mangwon' });

  assert.equal((await pushApi(request('test', 'POST', browserToken, { forecast: { ...fixtures(registered), location: 'busan' } }), env, registered)).status, 400);
  const morningTest = () => request('test', 'POST', browserToken, { forecast: fixtures(registered) });
  assert.deepEqual(await (await pushApi(morningTest(), env, registered)).json(), { accepted: true });
  assert.equal((await pushApi(morningTest(), env, registered)).status, 429);
  const noticeId = db.prepare('SELECT id FROM push_notices').get()?.id;
  const notice = await (await pushApi(request(`notice?id=${noticeId}`), env, registered)).json();
  assert.equal(notice.location, 'mangwon');
  assert.equal(notice.outfit.asset, 'winter-rain');
  assert.equal(notice.outfit.headline, '패딩에 우산까지');
  assert.equal(notice.periods[0].feelsLike, 2);

  assert.deepEqual(await (await pushApi(request('dispatch', 'GET', dispatchToken), env, scheduled)).json(), { locations: ['mangwon'] });
  assert.deepEqual(await (await pushApi(request('dispatch', 'POST', dispatchToken, { forecasts: { mangwon: fixtures(registered) } }), env, scheduled)).json(),
    { sent: 0, failed: 1, scanned: 1 });
  const run = () => pushApi(request('dispatch', 'POST', dispatchToken, { forecasts: { mangwon: fixtures(scheduled) } }), env, scheduled);
  await Promise.all([run(), run()]);
  await run();
  assert.equal(messages, 2);
  assert.equal((await pushApi(request(`notice?id=${noticeId}`), env, new Date(scheduled.getTime() + 2 * 86_400_000))).status, 404);

  responseCode = 410;
  assert.equal((await pushApi(request('test', 'POST', browserToken, { forecast: fixtures(scheduled) }), env, scheduled)).status, 410);
  assert.equal(await (await pushApi(request('settings'), env, scheduled)).json(), null);
  assert.equal((await pushApi(request('settings', 'PUT', browserToken, settings), env, scheduled)).status, 200);
  await run();
  assert.equal(messages, 3);
  await pushApi(request('settings', 'DELETE'), env, scheduled);
  assert.equal(await (await pushApi(request('settings'), env, scheduled)).json(), null);
});

test('the generated service worker shows push content and opens its same-origin recommendation', async () => {
  // Generate the worker from the real script with a minimal shell in a test directory.
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const root = await mkdtemp(join(tmpdir(), 'hmm-service-worker-'));
  try {
    await Promise.all(['scripts', 'dist/assets', 'dist/icons'].map((path) => mkdir(join(root, path), { recursive: true })));
    await Promise.all(['index.html', 'manifest.webmanifest', 'icons/hmm.svg', 'icons/hmm-192.png', 'icons/hmm-512.png']
      .map((path) => writeFile(join(root, 'dist', path), path)));
    await writeFile(join(root, 'scripts/build.mjs'), await readFile(new URL('../scripts/build-service-worker.mjs', import.meta.url)));
    execFileSync(process.execPath, [join(root, 'scripts/build.mjs')]);
    const handlers = new Map<string, (event: unknown) => void>();
    let shown: { title: string; options: { body: string; data: string } } | undefined;
    let opened: string | undefined;
    runInNewContext(await readFile(join(root, 'dist/sw.js'), 'utf8'), {
      URL, self: {
        location: { origin: base },
        addEventListener: (name: string, handler: (event: unknown) => void) => handlers.set(name, handler),
        registration: { showNotification: (title: string, options: { body: string; data: string }) => { shown = { title, options }; } },
        clients: { matchAll: async () => [], openWindow: async (url: string) => { opened = url; } },
      },
    });
    const url = '/?notice=a526e283-cd5a-4db4-b985-b875a8e10df0';
    handlers.get('push')?.({ data: { json: () => ({ title: 'HMM', body: '패딩에 우산까지', url }) }, waitUntil() {} });
    assert.equal(shown?.options.body, '패딩에 우산까지');
    let done: Promise<unknown> | undefined;
    const click = (data: string) => handlers.get('notificationclick')?.({
      notification: { close() {}, data }, waitUntil: (promise: Promise<unknown>) => { done = promise; },
    });
    click(shown!.options.data);
    await done;
    assert.equal(opened, base + url);
    click('https://other.example/');
    await done;
    assert.equal(opened, base + '/');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
