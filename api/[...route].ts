/**
 * The Smoney backend, as a Vercel Serverless Function.
 *
 * Vercel discovers every file under `api/` and turns it into a
 * function. This catch-all handles every `/api/*` route the product
 * uses — `/api/news`, `/api/channels`, `/api/markets`, `/api/explore`,
 * `/api/terminal/*`, `/api/hl/info`, `/api/analysis`,
 * `/api/claude/status` and the rest — without a separate port-8787
 * server.
 *
 * The routing itself lives in the Express app in `server/index.ts`, so
 * the deployed function and the local dev gateway are the *same*
 * code. `vercel.json` rewrites `/api/(.*)` to this function.
 *
 * Vercel builds serverless functions from the `api/` directory with
 * its own Node runtime, and the project's `package.json` marks the
 * package as ESM (`"type": "module"`), so the import below is a real
 * ESM import.
 */

import { app } from '../server/index';
import { createHandler } from '../server/adapter';

export const config = {
  /** Vercel Node runtime — the gateway needs a real Node runtime, not Edge. */
  runtime: 'nodejs20.x',
  /** The upstream calls are slow; the default 10s is too tight. */
  maxDuration: 60,
};

export default createHandler(app as never);
