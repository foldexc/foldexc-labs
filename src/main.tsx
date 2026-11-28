import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * The Node globals the Solana stack expects.
 *
 * `@solana/web3.js` and the wallet adapters were written for Node and
 * still reach for `Buffer` and `process`. Vite's node-polyfills plugin
 * fills the gap for bundled modules, but a dependency that reads a
 * global *before* the bundle is evaluated — or one that resolves
 * `Buffer` off `globalThis` — still needs the global to be there.
 *
 * Importing the polyfill here, before anything else, guarantees the
 * globals exist for every module that follows.
 */
import { Buffer } from 'buffer';

if (typeof globalThis.Buffer === 'undefined') {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

if (typeof globalThis.process === 'undefined') {
  (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process = {
    env: {},
  };
}

void import('./index.css');

import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
