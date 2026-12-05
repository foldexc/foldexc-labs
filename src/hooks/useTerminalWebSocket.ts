import { useEffect, useRef, useState } from 'react';
import type {
  BookLevel,
  Candle,
  OrderBook,
  Tape,
  TapeFill,
  TerminalTimeframe,
} from '../services/tradingTerminal';

export interface TerminalWsState {
  livePrice: number | null;
  book: OrderBook | null;
  tape: Tape | null;
  liveCandle: Candle | null;
  connected: boolean;
}

const MAX_FILLS = 40;

function shortTraderHash(seed: string | number): string {
  const s = String(seed);
  if (s.length >= 4 && /^[A-Za-z0-9]+$/.test(s)) return s.slice(-4);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  let n = Math.abs(h);
  for (let i = 0; i < 4; i += 1) {
    out += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) + i * 7;
  }
  return out;
}

function buildOrderBookFromLevels(
  rawBids: Array<{ px: number; sz: number; n?: number }>,
  rawAsks: Array<{ px: number; sz: number; n?: number }>,
  time: number,
): OrderBook | null {
  if (rawBids.length < 2 || rawAsks.length < 2) return null;
  let total = 0;
  const bids: BookLevel[] = rawBids.slice(0, 14).map((r) => {
    total += r.sz;
    return { price: r.px, size: r.sz, total, depth: 0, orders: r.n ?? 1 };
  });
  const asksAsc = rawAsks.slice(0, 14);
  const asksReversed = [...asksAsc].reverse();
  total = 0;
  const asks: BookLevel[] = asksReversed.map((r) => {
    total += r.sz;
    return { price: r.px, size: r.sz, total, depth: 0, orders: r.n ?? 1 };
  });
  const maxSize = Math.max(...bids.map((b) => b.size), ...asks.map((a) => a.size), 1e-9);
  for (const b of bids) b.depth = b.size / maxSize;
  for (const a of asks) a.depth = a.size / maxSize;

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[asks.length - 1]?.price ?? 0;
  const mid = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk;
  const spread = bestBid > 0 && bestAsk > 0 ? Math.max(0, bestAsk - bestBid) : 0;

  return {
    bids,
    asks,
    mid,
    spread,
    spreadPct: mid > 0 ? (spread / mid) * 100 : 0,
    source: 'live',
    updatedAt: time || Date.now(),
  };
}

/**
 * Direct browser WebSocket streaming for sub-second Order Book, Trades tape,
 * and rightmost candlestick updates across Hyperliquid Perps / HIP-3 Stonks
 * and Binance Crypto Spot pairs.
 */
export function useTerminalWebSocket({
  symbol,
  binancePair,
  perpCoin,
  isStonk,
  timeframe,
  enabled = true,
}: {
  symbol: string;
  binancePair?: string;
  perpCoin?: string;
  isStonk: boolean;
  timeframe: TerminalTimeframe;
  enabled?: boolean;
}): TerminalWsState {
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [book, setBook] = useState<OrderBook | null>(null);
  const [tape, setTape] = useState<Tape | null>(null);
  const [liveCandle, setLiveCandle] = useState<Candle | null>(null);
  const [connected, setConnected] = useState(false);

  const fillsRef = useRef<TapeFill[]>([]);

  useEffect(() => {
    // Synchronous reset on symbol/timeframe change so stale data never bleeds across pairs
    setLivePrice(null);
    setBook(null);
    setTape(null);
    setLiveCandle(null);
    setConnected(false);
    fillsRef.current = [];

    if (!enabled || typeof WebSocket === 'undefined') return;

    let disposed = false;
    let closedByClient = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const useHyperliquid = Boolean(perpCoin && (isStonk || !binancePair));
    const useBinance = !useHyperliquid && Boolean(binancePair);

    if (!useHyperliquid && !useBinance) return;

    const connect = () => {
      if (disposed || closedByClient) return;

      if (useHyperliquid && perpCoin) {
        ws = new WebSocket('wss://api.hyperliquid.xyz/ws');
        const socket = ws;
        socket.onopen = () => {
          if (disposed || closedByClient) {
            socket.close();
            return;
          }
          attempt = 0;
          setConnected(true);
          socket.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'l2Book', coin: perpCoin } }));
          socket.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'trades', coin: perpCoin } }));
          socket.send(
            JSON.stringify({
              method: 'subscribe',
              subscription: { type: 'candle', coin: perpCoin, interval: timeframe },
            }),
          );
        };

        ws.onmessage = (ev) => {
          if (disposed) return;
          try {
            const msg = JSON.parse(String(ev.data)) as { channel?: string; data?: unknown };
            if (msg.channel === 'l2Book' && msg.data) {
              const d = msg.data as {
                time?: number;
                levels?: [Array<{ px: string; sz: string; n: number }>, Array<{ px: string; sz: string; n: number }>];
              };
              const rawBids = (d.levels?.[0] ?? []).map((r) => ({
                px: Number(r.px),
                sz: Number(r.sz),
                n: r.n,
              }));
              const rawAsks = (d.levels?.[1] ?? []).map((r) => ({
                px: Number(r.px),
                sz: Number(r.sz),
                n: r.n,
              }));
              const nextBook = buildOrderBookFromLevels(rawBids, rawAsks, d.time ?? Date.now());
              if (nextBook) {
                setBook(nextBook);
                if (nextBook.mid > 0) setLivePrice(nextBook.mid);
              }
            } else if (msg.channel === 'trades' && Array.isArray(msg.data)) {
              const incoming: TapeFill[] = (
                msg.data as Array<{ px: string; sz: string; side: 'B' | 'A'; time: number; tid?: number; hash?: string }>
              )
                .map((t) => ({
                  price: Number(t.px),
                  size: Number(t.sz),
                  t: t.time || Date.now(),
                  side: t.side === 'B' ? ('buy' as const) : ('sell' as const),
                  trader: shortTraderHash(t.hash ?? t.tid ?? `${t.time}${t.px}`),
                }))
                .filter((f) => f.price > 0 && f.size > 0);
              if (incoming.length > 0) {
                const merged = [...incoming.reverse(), ...fillsRef.current].slice(0, MAX_FILLS);
                fillsRef.current = merged;
                setTape({ fills: merged, updatedAt: Date.now() });
                setLivePrice(incoming[0].price);
              }
            } else if (msg.channel === 'candle' && msg.data) {
              const k = msg.data as { t: number; o: string; h: string; l: string; c: string; v: string };
              const c = Number(k.c);
              if (Number.isFinite(k.t) && c > 0) {
                setLiveCandle({
                  t: Number(k.t),
                  o: Number(k.o),
                  h: Number(k.h),
                  l: Number(k.l),
                  c,
                  v: Number(k.v),
                });
                setLivePrice(c);
              }
            }
          } catch {
            /* ignore malformed frame */
          }
        };
      } else if (useBinance && binancePair) {
        const upperPair = binancePair.trim().toUpperCase();
        const okxInstId = upperPair.endsWith('USDT')
          ? `${upperPair.slice(0, -4)}-USDT`
          : upperPair.endsWith('USDC')
            ? `${upperPair.slice(0, -4)}-USDC`
            : `${upperPair}-USDT`;
        ws = new WebSocket('wss://ws.okx.com:8443/ws/v5/public');
        const socket = ws;
        socket.onopen = () => {
          if (disposed || closedByClient) {
            socket.close();
            return;
          }
          attempt = 0;
          setConnected(true);
          socket.send(
            JSON.stringify({
              op: 'subscribe',
              args: [
                { channel: 'books5', instId: okxInstId },
                { channel: 'trades', instId: okxInstId },
              ],
            }),
          );
        };

        ws.onmessage = (ev) => {
          if (disposed) return;
          try {
            const frame = JSON.parse(String(ev.data)) as {
              event?: string;
              arg?: { channel?: string; instId?: string };
              data?: unknown[];
            };
            if (frame.event === 'error') {
              closedByClient = true;
              socket.close();
              return;
            }
            const channel = frame.arg?.channel ?? '';
            if (channel === 'books5' && Array.isArray(frame.data) && frame.data[0]) {
              const d = frame.data[0] as {
                bids?: [string, string, ...string[]][];
                asks?: [string, string, ...string[]][];
                ts?: string;
              };
              const rawBids = (d.bids ?? []).map(([px, sz]) => ({ px: Number(px), sz: Number(sz) }));
              const rawAsks = (d.asks ?? []).map(([px, sz]) => ({ px: Number(px), sz: Number(sz) }));
              const nextBook = buildOrderBookFromLevels(rawBids, rawAsks, Number(d.ts ?? Date.now()));
              if (nextBook) setBook(nextBook);
            } else if (channel === 'trades' && Array.isArray(frame.data)) {
              const incoming: TapeFill[] = (
                frame.data as Array<{
                  px: string;
                  sz: string;
                  side: 'buy' | 'sell';
                  ts: string;
                  tradeId?: string;
                }>
              )
                .map((t) => ({
                  price: Number(t.px),
                  size: Number(t.sz),
                  t: Number(t.ts) || Date.now(),
                  side: t.side === 'sell' ? ('sell' as const) : ('buy' as const),
                  trader: shortTraderHash(t.tradeId ?? `${t.ts}${t.px}`),
                }))
                .filter((f) => f.price > 0 && f.size > 0);
              if (incoming.length > 0) {
                const merged = [...incoming, ...fillsRef.current].slice(0, MAX_FILLS);
                fillsRef.current = merged;
                setTape({ fills: merged, updatedAt: Date.now() });
                setLivePrice(incoming[0].price);
              }
            }
          } catch {
            /* ignore malformed frame */
          }
        };
      }

      if (ws) {
        ws.onclose = () => {
          setConnected(false);
          if (disposed || closedByClient || attempt >= 2) return;
          const delay = Math.min(5_000, 600 * 2 ** attempt);
          attempt += 1;
          reconnectTimer = window.setTimeout(connect, delay);
        };
        ws.onerror = () => {
          closedByClient = true;
          ws?.close();
        };
      }
    };

    connect();

    return () => {
      disposed = true;
      closedByClient = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) {
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        }
      }
    };
  }, [symbol, binancePair, perpCoin, isStonk, timeframe, enabled]);

  return { livePrice, book, tape, liveCandle, connected };
}
