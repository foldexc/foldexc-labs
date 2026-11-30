/**
 * The FOLDEXC fee model.
 *
 * Every metered API has a *base price* published by its provider. FOLDEXC
 * resells that call for a little more, and the difference is the fee the
 * platform keeps. The split is deliberately explicit so it can be shown
 * honestly:
 *
 *   base   — the provider's own published price for the call
 *   fee    — the platform's margin on top of the base
 *   total  — what the user is actually charged
 *
 * The user always sees the breakdown, because "pay per call" only
 * builds trust if the number is explainable. Nothing is hidden behind
 * the phrase "platform fee".
 */

/** The platform margin, as a fraction of the provider's base price. */
export const PLATFORM_FEE_RATE = 0.08;

/** The smallest fee we ever charge, in USDC. */
export const MIN_PLATFORM_FEE_USDC = 0.0002;

/** The rounding step every charged amount snaps to. */
const AMOUNT_STEP = 1e-6;

/**
 * Snap an amount to the settlement precision.
 *
 * The gateway stores balances in micro-USDC, so a charge that is not a
 * multiple of 1e-6 would drift the balance by a fraction of a unit.
 */
export function roundUsdc(amount: number): number {
  return Math.round(amount / AMOUNT_STEP) * AMOUNT_STEP;
}

/** One line of the fee breakdown. */
export interface FeeBreakdown {
  /** The provider's own published price for the call. */
  baseUsdc: number;
  /** The platform's margin on top of the base. */
  feeUsdc: number;
  /** What the user is charged — `base + fee`. */
  totalUsdc: number;
  /** The margin as a percentage of the base price. */
  feePercent: number;
}

/**
 * Split a base price into the base, the fee and the total.
 *
 * `baseUsdc` is the provider's price with no markup applied. The fee is
 * a percentage of that base, floored at `MIN_PLATFORM_FEE_USDC` so a
 * free-tier call still carries a token amount rather than nothing.
 */
export function computeFee(baseUsdc: number, rate = PLATFORM_FEE_RATE): FeeBreakdown {
  const base = Math.max(0, baseUsdc);
  const rawFee = base * rate;
  // A free-tier provider has nothing to mark up, so the fee is the flat
  // minimum — the platform still earns (and shows) a real amount.
  const fee = base > 0 ? Math.max(rawFee, MIN_PLATFORM_FEE_USDC) : MIN_PLATFORM_FEE_USDC;
  const total = roundUsdc(base + fee);

  return {
    baseUsdc: roundUsdc(base),
    feeUsdc: roundUsdc(total - base),
    totalUsdc: total,
    feePercent: base > 0 ? (fee / base) * 100 : 0,
  };
}

/**
 * Format a USDC amount for a receipt line.
 *
 * Small charges need more decimals than large ones, or `$0.0002` reads
 * as `$0.00` and the line looks free.
 */
export function formatUsdc(amount: number): string {
  const abs = Math.abs(amount);
  if (abs === 0) return '0';
  if (abs < 0.001) return amount.toFixed(6);
  if (abs < 1) return amount.toFixed(5);
  if (abs < 100) return amount.toFixed(4);
  return amount.toFixed(2);
}
