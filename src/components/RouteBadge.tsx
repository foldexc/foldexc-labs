import { useState } from 'react';
import { Check, ChevronRight, ExternalLink, Loader2, Zap } from 'lucide-react';
import type { TurnStatus } from '../services/chatEngine';
import type { ClaudeSource } from '../services/claudeApi';
import type { Receipt } from '../services/workspaceApi';
import { receiptExplorerUrl } from '../services/workspaceApi';
import { formatUsdc, PLATFORM_FEE_RATE } from '../services/fees';

/**
 * The compact routing badge.
 *
 * Replaces the old four-step protocol card. While a call is running it
 * shows a single animated line; once settled it collapses to one line
 * — `Analyzed via Nansen · Fee $0.0021 (+8%)` — with the receipt and
 * the full price breakdown tucked behind a disclosure.
 *
 * The wording is deliberately user-facing: "Analyzed via" says what
 * happened, "Fee" says what it cost, and the percentage says how much
 * of it the platform kept. The x402 handshake and the protocol names
 * stay behind the disclosure, where the curious can find them but
 * nobody has to read them.
 */
export interface RouteBadgeProps {
  /** Provider title the router picked. */
  providerTitle: string;
  /** Provider slug. */
  providerSlug: string;
  /** Latest status emitted by the engine. */
  status: TurnStatus | null;
  /** The settled receipt, once available. */
  receipt?: Receipt;
  /** True while the turn is still running. */
  busy?: boolean;
  /** Error message. */
  error?: string | null;
  /** Estimated cost before settling. */
  estimatedUsdc?: number;
  /** True when the payload came from the live provider gateway. */
  live?: boolean;
  /** True when the 402 challenge came from a live metered gateway. */
  challengeLive?: boolean;
  /** True when the call was served by the pay.sh reference gateway. */
  reference?: boolean;
  /**
   * Which model wrote the answer, when a model did.
   *
   * The badge does not render it: the model name and the operator's
   * key are internal plumbing, and the receipt line above already
   * says what the reader bought. The field is kept so the transcript
   * can tell a model-written answer from a locally synthesised one.
   */
  claude?: {
    model: string;
    source: ClaudeSource;
  };
}

export function RouteBadge({
  providerTitle,
  providerSlug,
  status,
  receipt,
  busy = false,
  error,
  estimatedUsdc = 0,
  live = true,
  challengeLive = true,
  reference = false,
}: RouteBadgeProps) {
  const [expanded, setExpanded] = useState(false);
  const failed = status?.phase === 'error';

  /* ── Running state ─────────────────────────────────────────── */
  if (busy && !receipt && !failed) {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-tertiary)]">
        <Loader2
          className="h-3 w-3 animate-spin text-[var(--accent-blue)]"
          aria-hidden="true"
        />
        <span className="font-medium text-[var(--text-secondary)]">{providerTitle}</span>
        <span className="text-[var(--text-quaternary)]">·</span>
        <span>{status?.label ?? 'Analyzing'}</span>
      </p>
    );
  }

  /* ── Error state ───────────────────────────────────────────── */
  if (failed) {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
        <span className="font-medium">{providerTitle}</span>
        <span className="text-rose-300 dark:text-rose-600">·</span>
        <span>{error ?? status?.label ?? 'Failed'}</span>
      </p>
    );
  }

  /* ── Settled state — one friendly line ─────────────────────── */
  const total = receipt ? receipt.amountUsdc : estimatedUsdc;
  const base = receipt?.baseUsdc ?? receipt?.amountUsdc ?? estimatedUsdc;
  const fee = receipt?.feeUsdc ?? Math.max(0, total - base);
  const feePct = base > 0 ? (fee / base) * 100 : 0;

  const provenance = !challengeLive
    ? 'Gateway unreachable — local payload'
    : reference
      ? 'pay.sh reference gateway'
      : live
        ? 'Live provider data'
        : 'Live metered charge · settled';

  return (
    <div className="text-[11px]">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <Zap
          className="h-3 w-3 shrink-0 text-[var(--accent-emerald)]"
          aria-hidden="true"
        />
        <span className="font-medium text-[var(--text-secondary)]">
          {receipt ? 'Analyzed via' : 'Analyzing via'} {providerTitle}
        </span>
        {receipt && <span className="text-[var(--text-quaternary)]">·</span>}
        {receipt && (
          <span className="font-mono text-[var(--text-tertiary)]">
            Paid {formatUsdc(total)} USDC
            {feePct > 0 && (
              <span className="text-[var(--text-quaternary)]">
                {' '}
                (base {formatUsdc(base)} + {feePct.toFixed(0)}% fee)
              </span>
            )}
          </span>
        )}
        {receipt && <span className="text-[var(--text-quaternary)]">·</span>}
        {receipt && (
          <span className="text-[var(--text-quaternary)]">{receipt.elapsedMs}ms</span>
        )}

        {/*
          The model name and the operator's key are internal plumbing,
          so nothing about the language model appears here. The badge
          says exactly what the reader bought — the provider, the price
          and the latency — and nothing else.
        */}

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="ml-auto inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[var(--text-quaternary)] transition hover:bg-[var(--surface-sunken)] hover:text-[var(--text-primary)]"
          title="Transaction details"
        >
          <ChevronRight
            className={`h-3 w-3 transition ${expanded ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {expanded && (
        <div className="mt-2 overflow-hidden rounded-lg border border-[var(--surface-line)] bg-[var(--surface-raised)]">
          {/* ── The price breakdown ──────────────────────────────── */}
          <div className="px-3 py-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.07em] text-[var(--text-quaternary)]">
              Price breakdown
            </div>
            <dl className="mt-1.5 space-y-1">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[11px] text-[var(--text-tertiary)]">
                  Provider price
                  <span className="ml-1 font-mono text-[9.5px] text-[var(--text-quaternary)]">
                    {providerSlug}
                  </span>
                </dt>
                <dd className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {formatUsdc(base)} USDC
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-[11px] text-[var(--text-tertiary)]">
                  Smoney fee
                  <span className="ml-1 font-mono text-[9.5px] text-[var(--text-quaternary)]">
                    +{feePct > 0 ? feePct.toFixed(0) : (PLATFORM_FEE_RATE * 100).toFixed(0)}%
                  </span>
                </dt>
                <dd className="font-mono text-[11px] tabular-nums text-[var(--accent-emerald)]">
                  {formatUsdc(fee)} USDC
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-[var(--surface-line)] pt-1">
                <dt className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  You paid
                </dt>
                <dd className="font-mono text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatUsdc(total)} USDC
                </dd>
              </div>
            </dl>
          </div>

          {/* ── The receipt ─────────────────────────────────────── */}
          <div className="border-t border-[var(--surface-line)] px-3 py-2.5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[10px]">
              <div>
                <dt className="text-[var(--text-quaternary)]">Data source</dt>
                <dd className="mt-0.5 text-[var(--text-secondary)]">{provenance}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-quaternary)]">Protocol</dt>
                <dd className="mt-0.5 font-mono text-[var(--text-secondary)]">
                  {(receipt?.protocol ?? 'mpp').toUpperCase()} / {receipt?.scheme ?? 'charge'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-quaternary)]">Receipt</dt>
                <dd className="mt-0.5 font-mono text-[var(--text-secondary)]">
                  #{receipt?.id.slice(0, 8) ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-quaternary)]">Latency</dt>
                <dd className="mt-0.5 font-mono text-[var(--text-secondary)]">
                  {receipt?.elapsedMs ?? 0}ms
                </dd>
              </div>
              {receipt && (
                <div className="col-span-2">
                  <dt className="text-[var(--text-quaternary)]">Transaction signature</dt>
                  <dd className="mt-0.5 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-[var(--text-tertiary)]">
                      {receipt.signature}
                    </span>
                    <a
                      href={receiptExplorerUrl(receipt.signature)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
                    >
                      Explorer <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-2 flex items-center gap-1.5 border-t border-[var(--surface-line)] pt-2 text-[10px] text-[var(--text-quaternary)]">
              <Check className="h-2.5 w-2.5 text-emerald-500" aria-hidden="true" />
              Pay per call — no API key, no subscription.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
