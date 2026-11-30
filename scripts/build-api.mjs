import { build } from 'esbuild';

await build({
  entryPoints: ['server/vercelEntry.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: 'api/_bundle.mjs',
  packages: 'external',
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});

console.log('[build-api] Bundled api/_bundle.mjs');
