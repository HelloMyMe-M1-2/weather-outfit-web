import { pushApi } from './push.ts';
import type { PushEnv } from './push.ts';
import { assets } from 'hmm-build-assets';

const types: Record<string, string> = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml',
  webp: 'image/webp', woff2: 'font/woff2',
};

export default {
  async fetch(request: Request, env: PushEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/push/')) {
      try { return await pushApi(request, env); }
      catch {
        console.error('HMM push API unavailable');
        return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    const path = pathname === '/' ? '/index.html' : pathname;
    const asset = assets[path];
    if (!asset || !Object.hasOwn(assets, path)) return new Response('Not found', { status: 404 });
    const headers = {
      'Content-Type': types[path.split('.').at(-1) ?? ''] ?? 'application/octet-stream',
      'Cache-Control': asset.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    const body = request.method === 'HEAD' ? null : Uint8Array.from(atob(asset.data), (character) => character.charCodeAt(0));
    return new Response(body, { headers });
  },
};
