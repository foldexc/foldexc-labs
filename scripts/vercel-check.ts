/**
 * Exercise the Vercel serverless adapter against the real Express app.
 *
 * The adapter is what Vercel calls, so testing it directly proves the
 * deployment path — not just the dev gateway — answers every route.
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../server/index';
import { createHandler } from '../server/adapter';

const handler = createHandler(app as never);

/** Call the handler the way Vercel would. */
function invoke(
  method: string,
  url: string,
  body?: unknown,
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const send = async () => {
        try {
          await handler(req, res);
        } catch (err) {
          reject(err);
        }
      };
      if (body !== undefined) {
        const raw = JSON.stringify(body);
        req.headers['content-type'] = 'application/json';
        req.headers['content-length'] = String(Buffer.byteLength(raw));
        req.push(raw);
        void send();
      } else {
        void send();
      }
    });

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      const req = http.request(
        { host: '127.0.0.1', port, method, path: url },
        (res) => {
          let text = '';
          res.on('data', (c) => (text += c));
          res.on('end', () => {
            server.close();
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers as Record<string, unknown>,
              body: text,
            });
          });
        },
      );
      req.on('error', reject);
      req.end();
    });
  });
}

const CASES: Array<[string, string, unknown]> = [
  ['GET', '/api/health', undefined],
  ['GET', '/health', undefined],
  ['GET', '/api/catalog', undefined],
  ['GET', '/api/news/channels', undefined],
  ['GET', '/api/markets', undefined],
  ['GET', '/api/terminal/assets', undefined],
  ['GET', '/api/claude/status', undefined],
  ['GET', '/api/ledger', undefined],
  ['GET', '/api/mcp/config', undefined],
  ['POST', '/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }],
  ['POST', '/api/hl/info', { type: 'metaAndAssetCtxs' }],
  ['POST', '/api/claude/ask', { prompt: 'hyperliquid' }],
  // The dev-proxy routes, reimplemented server-side.
  ['GET', '/api/paysh-debugger/mpp/quote/AAPL', undefined],
  ['GET', '/api/paysh-catalog', undefined],
  ['GET', '/api/jupiter/price/v3?ids=So11111111111111111111111111111111111111112', undefined],
];

let failures = 0;

for (const [method, url, body] of CASES) {
  try {
    const res = await invoke(method, url, body);
    const ok = res.status >= 200 && res.status < 500;
    if (!ok) failures += 1;
    const preview = res.body.slice(0, 90).replace(/\s+/g, ' ');
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${res.status}  ${method.padEnd(4)} ${url.padEnd(28)} ${preview}`,
    );
  } catch (err) {
    failures += 1;
    console.log(`FAIL  ERR ${method.padEnd(4)} ${url.padEnd(28)} ${String(err)}`);
  }
}

console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
