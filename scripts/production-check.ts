/**
 * The production smoke test.
 *
 * It serves the *built* `dist/` folder and the serverless adapter on
 * one port, exactly as Vercel does, and then drives the real pages:
 * a direct refresh on `/news`, `/markets`, `/explore` and `/trade`,
 * and the gateway routes the SPA calls.
 */

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { app } from '../server/index';
import { createHandler } from '../server/adapter';

const handler = createHandler(app as never);
const DIST = path.resolve('dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

/** Serve `dist/`, falling back to `index.html` — the SPA rule. */
async function serveStatic(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = (req.url ?? '/').split('?')[0];
  const rel = url === '/' ? 'index.html' : url.replace(/^\//, '');
  const file = path.join(DIST, rel);

  if (existsSync(file) && !file.endsWith(path.sep)) {
    const body = await readFile(file);
    res.statusCode = 200;
    res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
    res.end(body);
    return;
  }

  const shell = await readFile(path.join(DIST, 'index.html'));
  res.statusCode = 200;
  res.setHeader('content-type', MIME['.html']);
  res.end(shell);
}

const server = http.createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api')) {
    void handler(req, res);
    return;
  }
  void serveStatic(req, res);
});

function get(port: number, path: string): Promise<{ status: number; body: string; type: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path }, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () =>
        resolve({
          status: res.statusCode ?? 0,
          body,
          type: String(res.headers['content-type'] ?? ''),
        }),
      );
    });
    req.on('error', reject);
  });
}

server.listen(0, '127.0.0.1', async () => {
  const { port } = server.address() as AddressInfo;
  let failures = 0;

  process.stdout.write('── SPA routes (direct refresh must not 404) ──\n');
  for (const route of ['/', '/news', '/markets', '/explore', '/trade', '/u/someone']) {
    const res = await get(port, route);
    const ok = res.status === 200 && res.body.includes('<div id="root">');
    if (!ok) failures += 1;
    process.stdout.write(
      `${ok ? 'PASS' : 'FAIL'}  ${res.status}  ${route.padEnd(12)} ${res.body.includes('<div id="root">') ? 'app shell' : res.body.slice(0, 60)}\n`,
    );
  }

  process.stdout.write('\n── Static assets ──\n');
  const html = await get(port, '/');
  const assetMatch = html.body.match(/src="(\/assets\/[^"]+\.js)"/);
  if (assetMatch) {
    const res = await get(port, assetMatch[1]);
    const ok = res.status === 200 && res.body.length > 1000;
    if (!ok) failures += 1;
    process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${res.status}  ${assetMatch[1]}\n`);
  } else {
    failures += 1;
    process.stdout.write('FAIL  no script tag found in index.html\n');
  }

  process.stdout.write('\n── Gateway routes (same origin) ──\n');
  for (const route of ['/api/health', '/api/catalog', '/api/markets', '/api/claude/status']) {
    const res = await get(port, route);
    const ok = res.status === 200 && res.body.startsWith('{');
    if (!ok) failures += 1;
    process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${res.status}  ${route.padEnd(24)} ${res.body.slice(0, 70)}\n`);
  }

  server.close();
  process.stdout.write(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`}\n`);
  process.exit(failures === 0 ? 0 : 1);
});
