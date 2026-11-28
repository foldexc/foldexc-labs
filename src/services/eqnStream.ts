/**
 * The live eqn.news market stream.
 *
 * eqn.news does not poll its market page — it opens a WebSocket and
 * the server pushes a tick every second with the coins whose price
 * moved. The snapshot from `/api/markets` is only the starting point;
 * every number on screen after that comes from this stream.
 *
 * The wire format is a compact tuple per coin:
 *
 *   `["bitcoin", 61905.8, 0.66, 1.53, 0.28]`
 *    id          price    1h%     24h%    7d%
 *
 * The `id` is the same slug the snapshot uses (`bitcoin`, `solana`),
 * so a tick can be matched to a coin without a lookup table.
 *
 * Three message types arrive on the socket:
 *
 *   hello — the full quote list, sent on connect
 *   tick  — only the coins that moved since the last tick
 *   part  — a partial snapshot refresh (global stats, liquidations,
 *           Fear & Greed) whenever the server recomputes them
 *
 * The stream is shared: every component that shows a live price
 * subscribes to the same socket, and there is exactly one connection
 * no matter how many components are mounted.
 */

/** One coin's live quote. */
export interface LiveQuote {
  /** The coin's slug, e.g. `bitcoin`. */
  id: string;
  /** The current price in USD. */
  price: number;
  /** 1-hour change, in percent. */
  change1h: number;
  /** 24-hour change, in percent. */
  change24h: number;
  /** 7-day change, in percent. */
  change7d: number;
}

/** A listener that gets every tick. */
export type QuoteListener = (quotes: Map<string, LiveQuote>) => void;

/** A listener that gets partial snapshot refreshes. */
export type PartListener = (part: Record<string, unknown>) => void;

/** The stream's current state. */
export interface StreamState {
  /** True while the socket is connected. */
  connected: boolean;
  /** The latest quotes, keyed by coin id. */
  quotes: Map<string, LiveQuote>;
}

const WS_URL = 'wss://eqn.news/api/v1/market/ws';

/** The live quotes, keyed by coin id. */
const quotes = new Map<string, LiveQuote>();

/** The quote listeners. */
const quoteListeners = new Set<QuoteListener>();

/** The partial-refresh listeners. */
const partListeners = new Set<PartListener>();

/** The socket, while it is open. */
let socket: WebSocket | null = null;

/** How often a dropped socket is retried. */
let retryTimer: number | null = null;

/** How many failed attempts have been made. */
let attempts = 0;

/** Whether the socket is currently connected. */
let connected = false;

/** The state every subscriber sees. */
let state: StreamState = { connected: false, quotes };

/** Notify every listener that the state changed. */
function emit(): void {
  state = { connected, quotes };
  for (const listener of quoteListeners) {
    try {
      listener(quotes);
    } catch (err) {
      console.error('[eqn-stream] quote listener failed', err);
    }
  }
}

/**
 * Parse the compact quote tuple.
 *
 * A change of `null` means the window has no data — the coin does not
 * trade on the venues eqn tracks for that window. It is kept as `NaN`
 * so the UI can render a dash rather than a wrong zero.
 */
function parseQuote(row: unknown): LiveQuote | null {
  if (!Array.isArray(row) || row.length < 3) return null;
  const id = String(row[0] ?? '');
  if (!id) return null;
  const price = Number(row[1]);
  if (!Number.isFinite(price)) return null;
  const c1 = row[2] === null ? NaN : Number(row[2]);
  const c24 = row[3] === null ? NaN : Number(row[3]);
  const c7 = row[4] === null ? NaN : Number(row[4]);
  return {
    id,
    price,
    change1h: Number.isFinite(c1) ? c1 : NaN,
    change24h: Number.isFinite(c24) ? c24 : NaN,
    change7d: Number.isFinite(c7) ? c7 : NaN,
  };
}

/** Handle one message from the socket. */
function handleMessage(raw: string): void {
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return;
  }

  // `hello` and `tick` both carry a `q` array of quote tuples. `hello`
  // is the full list; `tick` is only what moved. Both merge into the
  // same map, so a coin that stops moving keeps its last quote.
  const rows = json.q;
  if (Array.isArray(rows)) {
    for (const row of rows) {
      const quote = parseQuote(row);
      if (quote) quotes.set(quote.id, quote);
    }
    emit();
    return;
  }

  // `part` carries a partial snapshot refresh — the global stats, the
  // liquidation block and the Fear & Greed series.
  if (json.type === 'part') {
    for (const listener of partListeners) {
      try {
        listener(json);
      } catch (err) {
        console.error('[eqn-stream] part listener failed', err);
      }
    }
  }
}

/** Open the socket, unless one is already open or opening. */
function connect(): void {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  try {
    socket = new WebSocket(WS_URL);
  } catch (err) {
    console.error('[eqn-stream] could not open the socket', err);
    scheduleRetry();
    return;
  }

  socket.onopen = () => {
    attempts = 0;
    connected = true;
    emit();
  };

  socket.onmessage = (event) => {
    handleMessage(String(event.data));
  };

  socket.onclose = () => {
    connected = false;
    socket = null;
    emit();
    scheduleRetry();
  };

  socket.onerror = () => {
    // `onclose` always follows, and it owns the retry.
    connected = false;
  };
}

/** Reconnect after a pause that grows with the failure count. */
function scheduleRetry(): void {
  if (retryTimer !== null) return;
  attempts += 1;
  // 2s, 4s, 8s, then every 15s — a long outage does not turn into a
  // reconnect storm.
  const delay = Math.min(15_000, 2000 * 2 ** Math.min(3, attempts - 1));
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    connect();
  }, delay);
}

/**
 * Subscribe to live quotes.
 *
 * The listener is called with the whole quote map on every tick. The
 * socket is opened on the first subscriber and closed when the last
 * one leaves.
 */
export function subscribeQuotes(listener: QuoteListener): () => void {
  quoteListeners.add(listener);
  connect();
  // Hand the listener the current state right away, so it does not
  // have to wait for the next tick to draw the first price.
  listener(quotes);

  return () => {
    quoteListeners.delete(listener);
    if (quoteListeners.size === 0 && partListeners.size === 0) {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      socket?.close();
      socket = null;
    }
  };
}

/** Subscribe to partial snapshot refreshes. */
export function subscribeParts(listener: PartListener): () => void {
  partListeners.add(listener);
  connect();
  return () => {
    partListeners.delete(listener);
    if (quoteListeners.size === 0 && partListeners.size === 0) {
      socket?.close();
      socket = null;
    }
  };
}

/** The current stream state. */
export function streamState(): StreamState {
  return state;
}

/**
 * The live quote for one coin, if the stream has it.
 *
 * The key is the coin's slug, which eqn exposes on the snapshot as
 * the coin's `id`.
 */
export function liveQuote(id: string): LiveQuote | undefined {
  return quotes.get(id);
}
