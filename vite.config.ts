import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/**
 * The port the gateway is actually listening on.
 *
 * The gateway falls back to the next free port when its configured one
 * is taken, and writes the port it bound to `.foldexc-gateway-port`.
 * The proxy reads that file on every request so it always reaches the
 * live gateway — a fixed target would talk to the busy port and every
 * `/api` call would come back as a 502.
 */
function gatewayPort(fallback: number): number {
  const file = path.resolve(__dirname, '.foldexc-gateway-port');
  try {
    if (!existsSync(file)) return fallback;
    const port = Number(readFileSync(file, 'utf8').trim());
    return Number.isInteger(port) && port > 0 ? port : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Forwards `/api/*` to the local Express gateway.
 *
 * This replaces Vite's built-in `server.proxy` for the catch-all
 * `/api` route. The built-in proxy is powered by `http-proxy`, whose
 * outgoing request no longer exposes the resolved `options.target` on
 * modern Node (v22+/v26). The previous implementation rewrote that
 * property per request to follow the gateway's fallback port, which
 * threw `Cannot set properties of undefined (setting 'target')` and
 * took the whole dev server down.
 *
 * A hand-rolled forwarder gives us exactly what we need:
 *  - the target port is resolved per request, so the proxy follows the
 *    gateway when it moves to another port (no more 502s),
 *  - a connection failure is answered with a JSON body instead of an
 *    empty 502 from the proxy layer,
 *  - the request body is streamed through untouched.
 */
function gatewayProxy(fallbackPort: number): Plugin {
  return {
    name: 'foldexc:gateway-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith('/api')) {
          next();
          return;
        }

        // The upstream service proxies below (`/api/jupiter`,
        // `/api/paysh-debugger`, `/api/paysh-catalog`) are handled by
        // Vite itself. This plugin must not shadow them.
        const EXTERNAL_PREFIXES = ['/api/jupiter', '/api/paysh-debugger', '/api/paysh-catalog'];
        if (EXTERNAL_PREFIXES.some((prefix) => url.startsWith(prefix))) {
          next();
          return;
        }

        const port = gatewayPort(fallbackPort);

        const headers: Record<string, string | string[]> = { ...req.headers } as Record<
          string,
          string | string[]
        >;
        // The gateway is a local dev service; the browser must be allowed
        // to read the response from the Vite origin.
        delete headers['connection'];
        delete headers['host'];
        headers.host = `127.0.0.1:${port}`;
        headers['x-forwarded-for'] = req.socket.remoteAddress ?? '127.0.0.1';

        const upstream = http.request(
          {
            host: '127.0.0.1',
            port,
            method: req.method,
            path: url,
            headers,
          },
          (upstreamRes) => {
            res.statusCode = upstreamRes.statusCode ?? 502;

            // `IncomingMessage.headers` is a plain object on current
            // Node, but a `Headers` instance on some runtimes. Both
            // shapes are handled so the forwarder never throws and
            // takes the dev server down with it.
            const raw = upstreamRes.headers as unknown as
              | Headers
              | Record<string, string | string[] | undefined>;
            const entries: [string, string | string[] | undefined][] =
              raw instanceof Headers
                ? Array.from(raw.entries())
                : Object.entries(raw as Record<string, string | string[] | undefined>);

            for (const [key, value] of entries) {
              if (value === undefined) continue;
              if (key === 'transfer-encoding' || key === 'connection') continue;
              res.setHeader(key, value as string | string[]);
            }

            upstreamRes.pipe(res);
          },
        );

        upstream.on('error', (err) => {
          server.config.logger.error(
            `[foldexc] gateway unreachable on ${port}: ${err.message}`,
          );
          if (!res.headersSent) {
            res.statusCode = 502;
            res.setHeader('content-type', 'application/json');
          }
          res.end(
            JSON.stringify({
              error: 'gateway_unreachable',
              message: `The FOLDEXC gateway is not responding on port ${port}.`,
            }),
          );
        });

        req.pipe(upstream);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Ports are read from the environment so this project can run side by
  // side with another one on the same machine:
  //   VITE_DEV_PORT   — the web dev server (default 5173)
  //   VITE_API_PORT   — the Express gateway (default 8787)
  //
  // Both can also be set as plain `PORT` / `API_PORT`, and the CLI flag
  // `--port` still wins over everything.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };

  const apiPort = Number(env.API_PORT ?? env.VITE_API_PORT ?? 8787);
  const webPort = Number(env.WEB_PORT ?? env.VITE_DEV_PORT ?? 5173);

  return {
    plugins: [
      react(),
      // `@solana/web3.js` and the wallet adapters still require Node's
      // `Buffer` and `process`. Without this plugin Vite externalises
      // them and the browser logs
      //   "Module 'buffer' has been externalized for browser compatibility"
      // on every page load. The polyfill supplies the real thing.
      nodePolyfills({
        include: ['buffer', 'process', 'util', 'events', 'stream', 'assert'],
        globals: {
          Buffer: true,
          global: true,
          process: true,
        },
        protocolImports: true,
      }),
      gatewayProxy(apiPort),
    ],
    resolve: {
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    define: {
      // Some Solana packages branch on `global` at module scope.
      global: 'globalThis',
    },
    server: {
      port: webPort,
      // If the port is taken, walk forward to the next free one instead
      // of hard-failing — two projects on one machine should not stop
      // each other from starting.
      strictPort: false,
      host: true,
      proxy: {
        // ═══════════════════════════════════════════════════════════════
        // NOTE: Vite matches the FIRST proxy whose context prefix matches,
        // in insertion order. The specific upstream routes below must
        // therefore stay ABOVE the catch-all `/api` backend route.
        //
        // The catch-all `/api` route is handled by the `foldexc:gateway-proxy`
        // plugin above, which resolves the live gateway port per request.
        // ═══════════════════════════════════════════════════════════════

        // ── pay.sh live debugger ─────────────────────────────────────
        // `/api/paysh-debugger/mpp/quote/AAPL` -> debugger.pay.sh/mpp/quote/AAPL
        // Proxied through Vite so the browser never hits a CORS wall.
        '/api/paysh-debugger': {
          target: 'https://debugger.pay.sh',
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/api\/paysh-debugger/, ''),
        },
        // ── Jupiter Swap lite quote API ───────────────────────────────
        // `/api/jupiter/swap/v1/quote` -> lite-api.jup.ag/swap/v1/quote
        '/api/jupiter': {
          target: 'https://lite-api.jup.ag',
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/api\/jupiter/, ''),
        },
        // ── pay.sh public catalog ────────────────────────────────────
        '/api/paysh-catalog': {
          target: 'https://pay.sh',
          changeOrigin: true,
          secure: true,
          rewrite: (p) => p.replace(/^\/api\/paysh-catalog/, '/api/catalog'),
        },
      },
    },
    preview: {
      port: webPort,
      strictPort: false,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
    },
  };
});
