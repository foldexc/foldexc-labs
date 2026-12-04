/**
 * Shared client-side OHLCV cache with 45s stale-while-revalidate TTL,
 * in-flight request deduplication, and background timeframe prefetching.
 */

export const OHLCV_STALE_TTL_MS = 45_000;
export const OHLCV_HARD_TTL_MS = 5 * 60_000;

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export function makeOhlcvKey(venue: string, symbol: string, timeframe: string): string {
  return `${venue.toLowerCase()}:${symbol.trim().toUpperCase()}:${timeframe.toLowerCase()}`;
}

export function getCachedOhlcv<T>(key: string): { data: T; stale: boolean } | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  if (age > OHLCV_HARD_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return { data: entry.data, stale: age > OHLCV_STALE_TTL_MS };
}

export function setCachedOhlcv<T>(key: string, data: T): void {
  cache.set(key, { data, fetchedAt: Date.now() });
}

/**
 * Fetch with deduplication and cache write.
 * Note: caller-provided AbortSignal is not attached to the shared in-flight
 * promise so background prefetches or sibling callers are not aborted.
 */
export async function fetchAndCacheOhlcv<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fetcher()
    .then((data) => {
      if (data !== null && data !== undefined) {
        setCachedOhlcv(key, data);
      }
      return data;
    })
    .finally(() => {
      if (inFlight.get(key) === promise) {
        inFlight.delete(key);
      }
    });

  inFlight.set(key, promise);
  return promise;
}

/**
 * Prefetch remaining timeframes in parallel in the background so switching
 * timeframes hits a warm cache in 0ms.
 */
export function prefetchOtherTimeframes<TF extends string, T>(
  allTimeframes: readonly TF[],
  activeTimeframe: TF,
  keyFor: (tf: TF) => string,
  fetcherFor: (tf: TF) => Promise<T>,
): void {
  const others = allTimeframes.filter((tf) => tf !== activeTimeframe);
  if (others.length === 0) return;

  void Promise.allSettled(
    others.map((tf) => {
      const key = keyFor(tf);
      const cached = getCachedOhlcv<T>(key);
      if (cached && !cached.stale) return Promise.resolve(cached.data);
      return fetchAndCacheOhlcv(key, () => fetcherFor(tf));
    }),
  );
}
