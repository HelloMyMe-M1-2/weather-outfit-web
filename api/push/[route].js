const pushApi = 'https://hmm-weather-qa.bloomingglint4.chatgpt.site/api/push/';
const routes = {
  config: ['GET'],
  notice: ['GET'],
  settings: ['GET', 'PUT', 'PATCH', 'DELETE'],
  test: ['POST'],
};
const noStore = { 'Cache-Control': 'no-store' };

function failure(status, error) {
  return Response.json({ error }, { status, headers: noStore });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return failure(403, 'origin');

    const route = /^\/api\/push\/([a-z]+)$/.exec(url.pathname)?.[1];
    if (!route || !Object.hasOwn(routes, route)) return failure(404, 'not_found');
    if (!routes[route].includes(request.method)) return failure(405, 'method_not_allowed');

    const target = new URL(route, pushApi);
    const noticeId = url.searchParams.get('id');
    if (route === 'notice' && noticeId) target.searchParams.set('id', noticeId);

    const headers = new Headers({ Accept: 'application/json' });
    for (const name of ['Authorization', 'Content-Type']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    try {
      const upstream = await fetch(target, {
        method: request.method, headers, body: request.body, duplex: 'half',
        redirect: 'error', signal: AbortSignal.timeout(19_000),
      });
      const contentType = upstream.headers.get('Content-Type');
      if (!contentType?.startsWith('application/json')) {
        await upstream.body?.cancel();
        return failure(502, 'upstream_unavailable');
      }
      return new Response(upstream.body, { status: upstream.status, headers: { ...noStore, 'Content-Type': contentType } });
    } catch {
      return failure(502, 'upstream_unavailable');
    }
  },
};
