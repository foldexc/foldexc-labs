/**
 * The FOLDEXC gateway, as a Vercel Serverless Function.
 *
 * The Express app in `server/index.ts` is the single source of truth for
 * every backend route. Rather than rewriting it as forty-odd separate
 * Vercel functions, this file adapts it: the request is replayed into
 * the Express app with a Node-style `(req, res)` pair, and the response
 * is read back out of it.
 *
 * The same app therefore serves the local dev server (`npm run dev`)
 * and the production deployment, with no drift between them.
 *
 * The adapter lives in `server/adapter.ts` because the Express app
 * must be *constructed* before it can be adapted, and `server/index.ts`
 * starts a listener as a side effect of being imported. That file is
 * refactored to export the app without listening when it is imported
 * by the adapter.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * The Express application.
 *
 * Typed loosely on purpose: the concrete Express types would drag the
 * framework into this module's public surface, and the adapter only
 * needs the `listen`-free app object.
 */
export type FoldexcApp = {
  (req: IncomingMessage, res: ServerResponse): void;
} & Record<string, unknown>;

/**
 * Adapt an Express app to a Vercel Serverless Function handler.
 *
 * Vercel hands the function a Node `(req, res)` pair that behaves like
 * a plain `http.IncomingMessage` / `http.ServerResponse`, which is
 * exactly what Express wants. The only real difference is that
 * Vercel's response object is a `ServerResponse` whose `end()` must
 * carry the body, while Express is used to calling `res.json(...)`
 * and `res.send(...)` — both of which Express implements on top of the
 * standard response, so no shimming is needed.
 *
 * The one thing that needs care is the path. Every route in the app
 * is declared with its `/api` prefix (`/api/news`, `/api/markets`, …),
 * because in development the app *is* the whole server. Under Vercel
 * the rewrite `/api/(.*)` → `/api/[...route]` hands the function the
 * path with the prefix already removed (`/news`), while a direct
 * invocation of the function URL keeps it (`/api/news`). The prefix
 * is therefore normalised to exactly one leading `/api`, so both
 * shapes resolve to the same route.
 */
const EDGE_CACHE_PATHS = new Set([
  '/api/news',
  '/api/news/channels',
  '/api/channels',
  '/api/markets',
  '/api/markets/history',
  '/api/markets/flow',
  '/api/explore',
  '/api/explore/dexscreener',
  '/api/catalog',
  '/api/dex/board',
  '/api/terminal/assets',
]);

export function createHandler(app: FoldexcApp) {
  return async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Normalise the path to exactly one leading `/api`.
    //
    // Every route in the app is declared with its `/api` prefix
    // (`/api/news`, `/api/markets`, …), because in development the app
    // *is* the whole server. Under Vercel the rewrite
    // `/api/(.*)` → `/api/[...route]` hands the function the path with
    // the prefix already removed (`/news`), while a direct invocation
    // of the function URL keeps it (`/api/news`). Both shapes must
    // resolve to the same route.
    const originalUrl = req.url ?? '/';
    const [pathPart, queryPart] = originalUrl.split('?');

    // Strip every leading `/api` segment, then put exactly one back.
    // Stripping *every* one (rather than just the first) is what keeps
    // `/api/api/news` from becoming `/api/api/api/news`.
    const stripped = pathPart.replace(/^(?:\/api)+(?=\/|$)/, '') || '/';
    const url = stripped === '/' ? '/api' : `/api${stripped}`;

    if (url !== originalUrl) {
      req.url = queryPart ? `${url}?${queryPart}` : url;
    }

    if (req.method === 'GET' && EDGE_CACHE_PATHS.has(url) && !res.getHeader('cache-control')) {
      res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
    }

    await new Promise<void>((resolve, reject) => {
      try {
        app(req, res);
        // Express writes the response asynchronously. The `finish`
        // event is the only reliable signal that the body is out.
        res.on('finish', () => resolve());
        res.on('close', () => resolve());
      } catch (err) {
        reject(err);
      }
    }).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'unknown_error';
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json');
      }
      res.end(JSON.stringify({ error: 'internal_error', message }));
    });
  };
}
