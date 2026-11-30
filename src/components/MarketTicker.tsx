import { useEffect, useMemo, useRef, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { formatPrice } from '../services/eqnNews';
import { useMarketData } from '../context/MarketDataProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { CoinLogo } from './CoinLogo';

/**
 * Market ticker.
 *
 * A continuous single-row marquee of top movers pinned under the top bar.
 * Stabilizes the ticker order once loaded and updates live price & 24h %
 * in-place every 3 seconds without resetting the CSS marquee animation.
 */
export function MarketTicker() {
  const { native, bySymbol } = useMarketData();
  const { openTokenModal } = useWorkspace();

  const stableSymbolsRef = useRef<string[]>([]);
  const prevValuesRef = useRef<Map<string, { price: number; change24h: number }>>(new Map());
  const [flashMap, setFlashMap] = useState<Record<string, 'up' | 'down'>>({});

  const symbols = useMemo(() => {
    if (stableSymbolsRef.current.length > 0) return stableSymbolsRef.current;
    const picked = native
      .filter((c) => c.rank > 0 && c.volume24h > 0 && c.change24h !== 0)
      .sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))
      .slice(0, 14)
      .map((c) => c.symbol.toUpperCase());
    if (picked.length > 0) stableSymbolsRef.current = picked;
    return picked;
  }, [native]);

  const items = useMemo(
    () =>
      symbols
        .map((sym) => bySymbol.get(sym))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [symbols, bySymbol],
  );

  useEffect(() => {
    if (items.length === 0) return;
    const nextFlash: Record<string, 'up' | 'down'> = {};
    for (const c of items) {
      const sym = c.symbol.toUpperCase();
      const prev = prevValuesRef.current.get(sym);
      if (prev && (prev.price !== c.price || prev.change24h !== c.change24h)) {
        nextFlash[sym] =
          c.price > prev.price || (c.price === prev.price && c.change24h >= prev.change24h)
            ? 'up'
            : 'down';
      }
      prevValuesRef.current.set(sym, { price: c.price, change24h: c.change24h });
    }
    if (Object.keys(nextFlash).length === 0) return;
    setFlashMap((prev) => ({ ...prev, ...nextFlash }));
    const timer = window.setTimeout(() => {
      setFlashMap((prev) => {
        const copy = { ...prev };
        for (const sym of Object.keys(nextFlash)) delete copy[sym];
        return copy;
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [items]);

  if (items.length === 0) return null;

  const renderStrip = (prefix: string) =>
    items.map((c) => {
      const sym = c.symbol.toUpperCase();
      const up = c.change24h >= 0;
      const tick = flashMap[sym];
      const flashColor =
        tick === 'up' ? '#16A34A' : tick === 'down' ? '#DC2626' : undefined;

      return (
        <button
          key={`${prefix}-${sym}`}
          type="button"
          onClick={() => openTokenModal(c.symbol)}
          className="flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--surface-sunken)]"
          title={`${c.name} · open token details`}
        >
          <CoinLogo hash={c.icon} symbol={c.symbol} size={16} />
          <span className="font-semibold text-[var(--text-secondary)]">{c.symbol}</span>
          <span
            className="font-mono tabular-nums transition-colors duration-300"
            style={{ color: flashColor ?? 'var(--text-tertiary)' }}
          >
            {formatPrice(c.price)}
          </span>
          <span
            className={`flex items-center gap-0.5 font-mono font-medium tabular-nums transition-colors duration-300 ${
              tick
                ? ''
                : up
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
            }`}
            style={flashColor ? { color: flashColor } : undefined}
          >
            {up ? (
              <TrendingUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <TrendingDown className="h-3 w-3" aria-hidden="true" />
            )}
            {up ? '+' : ''}
            {c.change24h.toFixed(2)}%
          </span>
        </button>
      );
    });

  return (
    <div className="relative shrink-0 overflow-hidden border-b border-[var(--surface-line)] bg-[var(--surface-card)]">
      <div className="foldexc-marquee-track items-center gap-4 px-3 py-1" aria-label="Market ticker tape">
        <div className="flex shrink-0 items-center gap-4">{renderStrip('a')}</div>
        <div className="flex shrink-0 items-center gap-4" aria-hidden="true">
          {renderStrip('b')}
        </div>
      </div>
    </div>
  );
}
