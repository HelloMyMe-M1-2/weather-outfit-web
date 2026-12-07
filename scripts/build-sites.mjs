import { cp, mkdir, readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const output = new URL('../dist/', import.meta.url);
const assets = {};
for (const entry of await readdir(output, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = relative(fileURLToPath(output), join(entry.parentPath, entry.name)).split(sep).join('/');
  assets[`/${path}`] = {
    data: (await readFile(new URL(path, output))).toString('base64'),
    immutable: /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:css|js)$/.test(path),
  };
}

await build({
  entryPoints: ['server/site.ts'],
  outfile: 'dist/server/index.js',
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  plugins: [{
    name: 'hmm-build-assets',
    setup(plugin) {
      plugin.onResolve({ filter: /^hmm-build-assets$/ }, () => ({ path: 'assets', namespace: 'hmm' }));
      plugin.onLoad({ filter: /.*/, namespace: 'hmm' }, () => ({ contents: `export const assets = ${JSON.stringify(assets)};`, loader: 'js' }));
    },
  }],
});

const hosting = new URL('.openai/', output);
await mkdir(hosting, { recursive: true });
await cp(new URL('../.openai/hosting.json', import.meta.url), new URL('hosting.json', hosting));
await cp(new URL('../drizzle/', import.meta.url), new URL('drizzle/', hosting), { recursive: true });
