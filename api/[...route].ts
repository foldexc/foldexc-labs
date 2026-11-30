import { app, createHandler } from './_bundle.mjs';

export const config = {
  /** Vercel Node runtime — the gateway needs a real Node runtime, not Edge. */
  runtime: 'nodejs',
  /** The upstream calls are slow; the default 10s is too tight. */
  maxDuration: 60,
};

export default createHandler(app as never);
