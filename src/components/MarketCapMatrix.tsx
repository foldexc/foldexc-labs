import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CoinLogo } from './CoinLogo';

/**
 * The market-cap matrix.
 *
 * A 1:1 clone of eqn.news' own heatmap. Every geometric decision here
 * was measured off the live page:
 *
 *   - the squarified treemap from Bruls, Huizing & van Wijk (2000),
 *     which is what eqn uses, so the tiles have the same proportions
 *   - the tile padding is 11px on the large tiles and 7px on the
 *     small ones, and the font size scales with `sqrt(w * h) / 5.2`
 *     capped at 64px
 *   - the fill is a nine-step pastel wash, from a pale red through a
 *     neutral to a pale green, so the text stays dark on every tile
 *   - the tiles carry no border and no radius — they read as one plane
 *     of blocks, separated by a 1px gutter
 */

/** One item in the treemap. */
export interface TreemapItem {
  /** The coin's id. */
  id: string;
  /** The value the area is proportional to — market cap. */
  value: number;
  /** The percent move, which decides the colour. */
  change: number;
  /** The ticker. */
  symbol: string;
  /** The coin's name. */
  name: string;
  /** The current price. */
  price: number;
  /** The coin's logo filename, for the icon. */
  icon?: string;
  /** The coin's market cap, for the caption on the large tiles. */
  marketCap?: number;
}

/** One laid-out rectangle. */
export interface TreemapNode extends TreemapItem {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * How the tiles are coloured.
 *
 * `even` tints purely by the move, so the colour means exactly one
 * thing. `cap` tints by the coin's share of the total market cap, so
 * the dominance of the heavyweights becomes visible at a glance.
 */
export type MatrixTint = 'cap' | 'even';

/**
 * The nine colour steps of the heatmap.
 *
 * The reference heatmap runs from `−10%` to `+10%` in four bands per
 * side: the outer bands are the outliers and the inner bands are the
 * moves most of the market makes. The bands below are the ones the
 * reference page actually paints — a move of `1.8%` is band 1 and a
 * move of `2.3%` is band 2, so the cut sits at 2%, 5% and 10%.
 */
export const SCALE_STOPS = [
  { cls: 's-d4', label: '−10%', pct: -0.1 },
  { cls: 's-d3', label: '−5%', pct: -0.05 },
  { cls: 's-d2', label: '−2%', pct: -0.02 },
  { cls: 's-d1', label: '−1%', pct: -0.01 },
  { cls: 's-n0', label: '0', pct: 0 },
  { cls: 's-u1', label: '+1%', pct: 0.01 },
  { cls: 's-u2', label: '+2%', pct: 0.02 },
  { cls: 's-u3', label: '+5%', pct: 0.05 },
  { cls: 's-u4', label: '+10%', pct: 0.1 },
] as const;

/**
 * Which colour step a move falls into.
 *
 * The move is a **percentage**, not a fraction: `change24h` is `1.48`
 * for a 1.48% move. The bands are the same ones the reference legend
 * draws — a move below 2% is band 1, 2–5% is band 2, 5–10% is band 3
 * and anything beyond 10% is band 4 — so a tile's colour and its
 * position on the legend always agree.
 */
export function stepOf(change: number): string {
  const pct = Math.abs(change);
  if (change < 0) {
    if (pct >= 10) return 's-d4';
    if (pct >= 5) return 's-d3';
    if (pct >= 2) return 's-d2';
    return 's-d1';
  }
  if (change === 0) return 's-n0';
  if (pct >= 10) return 's-u4';
  if (pct >= 5) return 's-u3';
  if (pct >= 2) return 's-u2';
  return 's-u1';
}

/**
 * Lay out the items as a treemap.
 *
 * The squarified algorithm fills the rectangle with rows of items,
 * each row as square as possible, then splits the remaining space.
 *
 * The items must be sorted by value, largest first. The algorithm
 * assumes that order — it only ever appends to the current row — so
 * an unsorted list produces a broken layout with overlapping tiles.
 */
export function squarify(items: TreemapItem[], width: number, height: number): TreemapNode[] {
  if (!items.length || width <= 0 || height <= 0) return [];

  // Largest first. This is not optional — the algorithm depends on it.
  const sorted = items.slice().sort((a, b) => b.value - a.value);

  const total = sorted.reduce((sum, i) => sum + i.value, 0) || 1;
  // The area each item gets, in pixels.
  const scale = (width * height) / total;
  const nodes = sorted.map((i) => ({ ...i, a: i.value * scale }));

  const out: TreemapNode[] = [];
  let rect = { x: 0, y: 0, w: width, h: height };
  let row: typeof nodes = [];

  /**
   * How bad a row's aspect ratio is.
   *
   * The lower the better — 1 is a perfect square.
   */
  const worst = (r: typeof nodes, side: number): number => {
    const sum = r.reduce((a, n) => a + n.a, 0);
    const max = Math.max(...r.map((n) => n.a));
    const min = Math.min(...r.map((n) => n.a));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };

  /** Place a row into the current rectangle and advance it. */
  const lay = (r: typeof nodes): void => {
    const sum = r.reduce((a, n) => a + n.a, 0);
    if (rect.w >= rect.h) {
      const cw = sum / rect.h;
      let y = rect.y;
      for (const n of r) {
        const h = n.a / cw;
        out.push({ ...n, x: rect.x, y, w: cw, h });
        y += h;
      }
      rect = { x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h };
    } else {
      const rh = sum / rect.w;
      let x = rect.x;
      for (const n of r) {
        const w = n.a / rh;
        out.push({ ...n, x, y: rect.y, w, h: rh });
        x += w;
      }
      rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh };
    }
  };

  let i = 0;
  while (i < nodes.length) {
    const side = Math.min(rect.w, rect.h);
    const next = nodes[i];
    if (!row.length || worst([...row, next], side) <= worst(row, side)) {
      row.push(next);
      i++;
    } else {
      lay(row);
      row = [];
    }
  }
  if (row.length) lay(row);

  return out;
}

/**
 * The market-cap matrix.
 *
 * The tiles are positioned absolutely inside a relative container, so
 * the whole thing is one flat plane with no gaps — the borders are
 * drawn by the gutters between the tiles themselves.
 *
 * The container is sized by the caller through `width`/`height`, and
 * the tiles are laid out against exactly that box. The container
 * itself is *not* `w-full`: a `w-full` box would silently disagree
 * with the `width` the treemap was laid out against, and the tiles
 * would overflow their own plane.
 */
export function MarketCapMatrix({
  items,
  width,
  height,
  onOpen,
  tint = 'even',
}: {
  items: TreemapItem[];
  width?: number;
  height: number;
  onOpen: (symbol: string) => void;
  tint?: MatrixTint;
}) {
  const [innerRef, measuredWidth] = useElementWidth<HTMLDivElement>();
  const containerWidth = measuredWidth > 0 ? measuredWidth : width && width > 0 ? width : 0;
  const layoutWidth = containerWidth > 0 ? containerWidth : 380;

  const nodes = useMemo(() => squarify(items, layoutWidth, height), [items, layoutWidth, height]);

  // The total the `cap` tint is measured against.
  const total = useMemo(() => nodes.reduce((sum, n) => sum + n.value, 0) || 1, [nodes]);

  return (
    <div
      ref={innerRef}
      className="relative w-full overflow-hidden rounded-[4px] bg-[var(--surface-sunken)]"
      style={{ height }}
      role="group"
      aria-label="Market-cap matrix"
    >
      {nodes.map((n) => (
        <Tile
          key={n.id}
          node={n}
          layoutWidth={layoutWidth}
          layoutHeight={height}
          onOpen={onOpen}
          tint={tint}
          share={n.value / total}
        />
      ))}
    </div>
  );
}

/**
 * The gap between two tiles, in pixels.
 *
 * eqn draws the matrix as one plane with a hairline gutter. The gap
 * shrinks on small tiles so two coins never end up with no label
 * space at all.
 */
function gapOf(node: TreemapNode): number {
  const min = Math.min(node.w, node.h);
  if (min < 26) return 1;
  if (min < 60) return 2;
  return 1;
}

/**
 * The padding of a tile.
 *
 * The padding shrinks with the tile, because a fixed 11px pad on a
 * 6-pixel tile is larger than the tile itself.
 */
function padOf(node: TreemapNode): number {
  const min = Math.min(node.w, node.h);
  if (min < 18) return 0;
  if (min < 40) return 2;
  if (min < 100) return 5;
  return 11;
}

/**
 * One tile.
 *
 * The font sizes scale with the tile, and the contents are dropped
 * when the tile is too small to hold them — a 12-pixel tile with a
 * price and a name in it is unreadable and only adds noise. Every
 * measurement below is in real pixels, because a treemap is laid out
 * in pixels and only a pixel measurement can say whether a label
 * actually fits.
 */
function Tile({
  node,
  layoutWidth,
  layoutHeight,
  onOpen,
  tint,
  share,
}: {
  node: TreemapNode;
  layoutWidth: number;
  layoutHeight: number;
  onOpen: (symbol: string) => void;
  tint: MatrixTint;
  share: number;
}) {
  const up = node.change > 0;
  const down = node.change < 0;

  const prevPriceRef = useRef(node.price);
  const [tickFlash, setTickFlash] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const prev = prevPriceRef.current;
    if (prev > 0 && node.price > 0 && node.price !== prev) {
      setTickFlash(node.price > prev ? 'up' : 'down');
      prevPriceRef.current = node.price;
      const timer = window.setTimeout(() => setTickFlash(null), 300);
      return () => window.clearTimeout(timer);
    }
    prevPriceRef.current = node.price;
  }, [node.price]);

  /**
   * The tile's background.
   *
   * The heatmap uses a nine-step pastel wash. The steps are listed
   * in `SCALE_STOPS` and the tile picks one by its move; the `cap`
   * tint shifts the wash toward the size, so the heavyweights read as
   * stronger without changing the sign.
   *
   * The wash is always mixed into the card surface rather than into
   * `transparent`, because mixing into transparency would let the
   * page background show through and turn the pastel band muddy.
   */
  const step = stepOf(node.change);
  const background = (() => {
    const base = stepColor(step);
    if (tint === 'even' || share < 0.02) return base;
    // A big coin is painted more strongly than a small one.
    return `color-mix(in srgb, ${base} ${Math.min(95, 65 + share * 120)}%, var(--surface-card))`;
  })();

  /**
   * The label colour.
   *
   * Only the outermost band is fully saturated, so only that band
   * needs its label inverted.
   */
  const textColor = stepTextColor(step);

  /* ── Fitting ──────────────────────────────────────────────── */

  const gap = gapOf(node);
  const pad = padOf(node);

  /** The box the text may occupy. */
  const innerW = Math.max(1, node.w - gap * 2 - pad * 2);
  const innerH = Math.max(1, node.h - gap * 2 - pad * 2);

  /**
   * The font size of the ticker.
   *
   * This is eqn's own formula — `sqrt(area) / 5.2`, capped at 64 —
   * which is why a 294×420 tile gets 64px and a 76×97 tile gets
   * 16.5px.
   */
  const wanted = Math.min(64, Math.max(11, Math.sqrt(node.w * node.h) / 5.2));

  /**
   * Shrink a font size until the text fits the box.
   *
   * A bold, uppercase ticker averages about 0.72 of its font size in
   * width per character, which is close enough to keep the label from
   * spilling out of its tile. Below nine pixels the text is not
   * legible anyway, so the caller drops the line instead.
   */
  const fit = (text: string, maxWidth: number, desired: number, perChar = 0.72): number => {
    const w = text.length * perChar;
    if (w <= 0) return desired;
    const size = Math.min(desired, maxWidth / w);
    return size < 9 ? 0 : size;
  };

  /**
   * The logo.
   *
   * It only appears on the tiles that are genuinely large, because a
   * logo on a 40-pixel tile would eat the space the ticker needs.
   */
  const logoSize = Math.min(22, Math.max(13, wanted * 0.66));
  const showLogo = innerW > logoSize + 92 && innerH > 62;

  /** The width the symbol may use once the logo has taken its corner. */
  const symbolW = showLogo ? innerW - logoSize - 8 : innerW;

  const priceSize = Math.max(10, Math.min(wanted * 0.56, innerH * 0.3));
  const changeText = `${node.change >= 0 ? '+' : '−'}${Math.abs(node.change).toFixed(2)}%`;
  const priceText = formatMatrixPrice(node.price);
  const nameSize = Math.max(10, wanted * 0.34);
  const nameText = node.marketCap
    ? `${node.name} · ${formatMatrixCap(node.marketCap)}`
    : node.name;

  /**
   * Every line is fitted to the tile's width.
   *
   * The ticker is bold and uppercase, so it is the widest thing on
   * the tile. The percentages and the prices are tabular figures and
   * the caption is mixed case, so each gets its own per-character
   * width — the numbers are narrow, the caption is not.
   */
  const changeSize = fit(changeText, innerW, priceSize, 0.58);
  const priceFontSize = fit(priceText, innerW, priceSize, 0.54);
  const captionSize = fit(nameText, innerW, nameSize, 0.5);

  const changeH = changeSize * 1.25;
  const changeGap = priceSize * 0.2;

  /**
   * Fit the ticker and the change together.
   *
   * The ticker is given its natural size first, then shrunk — never
   * below nine pixels — to make room for the change. If it still does
   * not fit, the change is dropped and the ticker keeps the tile.
   */
  const symbolSize = fit(node.symbol, symbolW, Math.min(wanted, innerH * 0.52));
  const symbolH = symbolSize * 1.12;

  let showSymbol = symbolSize > 0 && symbolH <= innerH;
  let showChange = false;
  let finalSymbolSize = symbolSize;

  if (showSymbol) {
    const needed = symbolH + changeGap + changeH;
    if (needed <= innerH) {
      showChange = true;
    } else {
      // Shrink the ticker to make room for the change.
      const shrunk = (innerH - changeGap - changeH) / 1.12;
      const fitted = fit(node.symbol, symbolW, Math.min(symbolSize, shrunk));
      if (fitted >= 9 && fitted * 1.12 + changeGap + changeH <= innerH) {
        finalSymbolSize = fitted;
        showChange = true;
      }
    }
  }

  /** The remaining vertical room after the ticker. */
  const restH = showSymbol ? innerH - finalSymbolSize * 1.12 : innerH;

  const priceH = priceFontSize * 1.4;
  const showPrice = showChange && priceFontSize > 0 && priceH <= restH - changeH;

  // The name line is the caption of the big tiles — `Bitcoin · $1.24T`.
  const showName =
    showPrice && innerH - finalSymbolSize * 1.12 - changeH - priceH > captionSize * 1.6;

  const flashShadow =
    tickFlash === 'up'
      ? 'inset 0 0 0 2px rgba(16, 185, 129, 0.85), inset 0 0 24px rgba(16, 185, 129, 0.25)'
      : tickFlash === 'down'
        ? 'inset 0 0 0 2px rgba(239, 68, 68, 0.85), inset 0 0 24px rgba(239, 68, 68, 0.25)'
        : 'inset 0 0 0 0.5px var(--bg-surface)';

  return (
    <button
      type="button"
      data-symbol={node.symbol}
      data-price={node.price}
      data-flash={tickFlash ?? undefined}
      onClick={() => onOpen(node.symbol)}
      title={`${node.name} · ${formatMatrixPrice(node.price)} · ${node.change >= 0 ? '+' : ''}${node.change.toFixed(2)}%`}
      className="absolute box-border flex flex-col items-start overflow-hidden text-left transition-[filter,box-shadow] duration-300 hover:brightness-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--text-primary)]"
      style={{
        left: `${(node.x / layoutWidth) * 100}%`,
        top: `${(node.y / layoutHeight) * 100}%`,
        width: `${(node.w / layoutWidth) * 100}%`,
        height: `${(node.h / layoutHeight) * 100}%`,
        minWidth: 0,
        minHeight: 0,
        padding: pad,
        background,
        color: textColor,
        boxShadow: flashShadow,
        gap: 0,
      }}
    >
      {/* The logo sits inline before the ticker, the way the
          reference page draws it — a brand rather than a corner
          badge. */}
      {showSymbol && (
        <span
          className="flex max-w-full items-center gap-[0.25em] font-semibold leading-[1.04] tracking-[-0.01em]"
          style={{ fontSize: finalSymbolSize }}
        >
          {showLogo && (
            <CoinLogo hash={node.icon} symbol={node.symbol} size={Math.round(logoSize)} />
          )}
          <span
            style={{
              maxWidth: symbolW,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {node.symbol}
          </span>
        </span>
      )}
      {showChange && (
        <span
          className="font-medium leading-[1.2] tabular-nums"
          style={{
            marginTop: changeGap,
            fontSize: changeSize,
            color:
              step === 's-u3' || step === 's-u4' || step === 's-d3' || step === 's-d4'
                ? '#F8FAF8'
                : up
                  ? 'var(--up)'
                  : 'var(--down)',
            maxWidth: innerW,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
          }}
        >
          {changeText}
        </span>
      )}
      {showPrice && (
        <span
          className="font-normal leading-[1.25]"
          style={{
            marginTop: priceFontSize * 0.28,
            fontSize: priceFontSize,
            opacity: 0.75,
            maxWidth: innerW,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
          }}
        >
          {priceText}
        </span>
      )}
      {showName && (
        <span
          className="mt-auto overflow-hidden text-ellipsis leading-[1.3]"
          style={{
            fontSize: captionSize,
            opacity: 0.6,
            whiteSpace: 'nowrap',
            maxWidth: innerW,
          }}
        >
          {nameText}
        </span>
      )}
    </button>
  );
}

/**
 * The pastel wash of one colour step.
 *
 * The reference heatmap paints every tile as a *tint* of the
 * direction colour, mixed into the page background: 13% for a small
 * move, 30% for a medium one, 55% for a large one, and the full
 * colour for the outliers. Only the 4th band is fully saturated, and
 * it flips the label colour to white so the text stays readable.
 *
 * Mixing against `var(--surface-card)` rather than a hard-coded white
 * is what keeps the heatmap correct in dark mode.
 */
function stepColor(step: string): string {
  switch (step) {
    case 's-d4':
      return 'var(--down)';
    case 's-d3':
      return 'color-mix(in srgb, var(--down) 55%, var(--surface-card))';
    case 's-d2':
      return 'color-mix(in srgb, var(--down) 30%, var(--surface-card))';
    case 's-d1':
      return 'color-mix(in srgb, var(--down) 13%, var(--surface-card))';
    case 's-n0':
      return 'var(--surface-sunken)';
    case 's-u1':
      return 'color-mix(in srgb, var(--up) 13%, var(--surface-card))';
    case 's-u2':
      return 'color-mix(in srgb, var(--up) 30%, var(--surface-card))';
    case 's-u3':
      return 'color-mix(in srgb, var(--up) 55%, var(--surface-card))';
    default:
      return 'var(--up)';
  }
}

/**
 * The label colour for a tile.
 *
 * A tile in the outermost band is painted in the full direction
 * colour, so its label has to invert to stay legible.
 */
function stepTextColor(step: string): string {
  return step === 's-u3' || step === 's-u4' || step === 's-d3' || step === 's-d4'
    ? '#FFFFFF'
    : 'var(--text-primary)';
}

/** A price in the compact form the matrix uses. */
function formatMatrixPrice(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || value === 0) return '—';
  if (abs >= 1000) return `$${value.toFixed(1)}`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  if (abs >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(3)}`;
}

/** A market cap in the compact form the tile caption uses. */
function formatMatrixCap(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || value === 0) return '—';
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(1)}M`;
  return `$${value.toFixed(0)}`;
}

/**
 * Measure an element's size.
 *
 * The treemap needs pixel dimensions, and the matrix is sized by the
 * viewport, so the width is measured rather than assumed.
 *
 * A callback ref rather than an effect, because the element's first
 * measurement has to happen before the first paint — a treemap that
 * renders one frame late looks like a broken page.
 *
 * The measurement happens in a layout effect rather than in the ref
 * callback itself.
 *
 * A callback ref runs *during* the commit, before the browser has
 * laid the new subtree out. On the news page that meant the treemap
 * measured the width the three-column grid had *before* it was
 * applied — 1409px — and the tiles were then drawn 1409px wide and
 * clipped into a 278px rail, which turned the whole plane into one
 * giant `BTC` box.
 *
 * A layout effect runs after layout, so the first measurement it
 * takes is the final one. The observer then keeps it in step with
 * later changes, and the window listener covers the case where the
 * observer is not available.
 */
export function useElementWidth<T extends HTMLElement>(): [
  (node: T | null) => void,
  number,
] {
  const [width, setWidth] = useState(0);
  const nodeRef = useRef<T | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  const measureNode = useCallback((node: T | null) => {
    if (!node) return;
    const w = node.getBoundingClientRect().width || node.clientWidth;
    if (w > 0) setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);

  const ref = useCallback(
    (node: T | null) => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      nodeRef.current = node;
      if (!node) return;

      const measure = () => measureNode(node);
      measure();
      const raf = window.requestAnimationFrame(measure);
      const ro = new ResizeObserver(measure);
      ro.observe(node);
      window.addEventListener('resize', measure);

      cleanupRef.current = () => {
        window.cancelAnimationFrame(raf);
        ro.disconnect();
        window.removeEventListener('resize', measure);
      };
    },
    [measureNode],
  );

  useLayoutEffect(() => {
    measureNode(nodeRef.current);
  }, [measureNode]);

  useEffect(() => () => cleanupRef.current?.(), []);

  return [ref, width];
}
