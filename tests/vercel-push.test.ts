import assert from 'node:assert/strict';
import { test } from 'node:test';
import proxy from '../api/push/[route].js';

const origin = 'https://weather-outfit-web.vercel.app';
const upstream = 'https://hmm-weather-qa.bloomingglint4.chatgpt.site/api/push';

test('the Vercel proxy forwards a same-origin subscription and keeps its response uncached', async (t) => {
  const profile = { location: 'mangwon', time: '07:30' };
  const call = t.mock.method(globalThis, 'fetch', async (target: URL, options: RequestInit) => {
    assert.equal(target.href, upstream + '/settings');
    assert.equal(options.method, 'PUT');
    const headers = new Headers(options.headers);
    assert.equal(headers.get('Authorization'), 'Bearer device-token');
    assert.equal(headers.get('Origin'), null);
    assert.equal(headers.get('Cookie'), null);
    assert.deepEqual(await new Response(options.body).json(), profile);
    return Response.json(profile, { status: 200, headers: { 'Set-Cookie': 'upstream=1' } });
  });

  const result = await proxy.fetch(new Request(origin + '/api/push/settings', {
    method: 'PUT',
    headers: {
      Origin: origin, Authorization: 'Bearer device-token',
      'Content-Type': 'application/json', Cookie: 'frontend=1',
    },
    body: JSON.stringify(profile),
  }));

  assert.equal(call.mock.callCount(), 1);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  assert.equal(result.headers.get('Set-Cookie'), null);
  assert.deepEqual(await result.json(), profile);
});

test('the Vercel proxy blocks cross-origin writes and keeps dispatch on the backend', async (t) => {
  const call = t.mock.method(globalThis, 'fetch');
  const crossOrigin = await proxy.fetch(new Request(origin + '/api/push/settings', {
    method: 'DELETE', headers: { Origin: 'https://other.example' },
  }));
  assert.equal(crossOrigin.status, 403);
  const dispatch = await proxy.fetch(new Request(origin + '/api/push/dispatch'));
  assert.equal(dispatch.status, 404);
  const method = await proxy.fetch(new Request(origin + '/api/push/test'));
  assert.equal(method.status, 405);
  assert.equal(call.mock.callCount(), 0);
});

test('the Vercel proxy forwards only the notice id and preserves API errors', async (t) => {
  t.mock.method(globalThis, 'fetch', async (target: URL) => {
    assert.equal(target.href, upstream + '/notice?id=example');
    return Response.json({ error: 'not_found' }, { status: 404 });
  });
  const result = await proxy.fetch(new Request(origin + '/api/push/notice?id=example&ignored=1'));
  assert.equal(result.status, 404);
  assert.deepEqual(await result.json(), { error: 'not_found' });
});
