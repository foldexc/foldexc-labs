import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useSmoneyWallet } from '../context/WalletProvider';
import { useBalance } from '../context/BalanceProvider';
import { fetchReceipts, receiptExplorerUrl, type Receipt } from '../services/workspaceApi';
import { shortAddr, CONFIG } from '../services/config';

/**
 * Wallet popover.
 *
 * The balance chip in the top-right corner opens this. It replaces the
 * old sidebar wallet widget: connection state, balance, top-up and the
 * payment ledger all live in one dismissible surface, so the left rail
 * can stay focused on navigation.
 */
export function WalletPopover() {
  const navigate = useNavigate();
  const { setVisible: openWalletModal } = useWalletModal();
  const { address, demo, demoBalances, connectDemo } = useSmoneyWallet();
  const { balance, loading, topUp } = useBalance();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Dismiss on outside click.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Load the ledger when the popover opens.
  useEffect(() => {
    if (!open || !address) return;
    let cancelled = false;
    setBusy(true);
    fetchReceipts(address)
      .then((r) => {
        if (!cancelled) setReceipts(r);
      })
      .catch(() => {
        if (!cancelled) setReceipts([]);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, address]);

  return (
    <div ref={wrapRef} className="relative">
      {/* ── Balance chip ───────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Wallet and USDC balance"
        className="flex items-center gap-2 rounded-full border border-[var(--surface-line)] bg-[var(--surface-card)] py-1 pl-2.5 pr-3 transition hover:bg-[var(--surface-sunken)]"
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${demo ? 'bg-amber-500' : 'bg-[var(--accent-emerald)]'}`}
          aria-hidden="true"
        />
        <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
          {loading ? '...' : balance ? balance.usdc.toFixed(2) : '0.00'}
        </span>
        <span className="text-[11px] text-[var(--text-tertiary)]">USDC</span>
      </button>

      {/* ── Popover ────────────────────────────────────────────── */}
      {open && (
        <div
          role="dialog"
          aria-label="Wallet and payment history"
          className="absolute right-0 top-full z-50 mt-2 w-[22rem] overflow-hidden rounded-xl border border-[var(--surface-line)] bg-[var(--surface-card)] shadow-pop"
        >
          {/* Header */}
          <div className="flex items-center gap-2 border-b border-[var(--surface-line)] px-4 py-3">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent-emerald-soft)]">
              <WalletIcon
                className="h-3.5 w-3.5 text-[var(--accent-emerald)]"
                aria-hidden="true"
              />
            </span>
            <span className="text-sm font-semibold text-[var(--text-primary)]">Wallet</span>
            <span className="text-[11px] capitalize text-[var(--text-quaternary)]">
              · {CONFIG.network}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-icon ml-auto !h-7 !w-7"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Address + balance */}
          <div className="px-4 py-3.5">
            {address ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(address);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left transition hover:bg-[var(--surface-sunken)]"
                  aria-label={copied ? 'Wallet address copied' : `Copy wallet address ${address}`}
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-tertiary)]">
                    {copied ? 'Copied!' : shortAddr(address, 6)}
                  </span>
                  {copied ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--text-quaternary)]" aria-hidden="true" />
                  )}
                </button>

                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                    {loading
                      ? '...'
                      : balance
                        ? balance.usdc.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })
                        : '0.00'}
                  </span>
                  <span className="text-sm text-[var(--text-tertiary)]">USDC</span>
                  <span className="ml-auto font-mono text-xs font-medium text-[var(--text-secondary)]">
                    {(balance?.holdings?.SOL ?? (demo ? demoBalances.sol : 0)).toFixed(2)} SOL
                  </span>
                </div>
                {balance && balance.spentUsdc > 0 && (
                  <p className="mt-1 text-[11px] text-[var(--text-quaternary)]">
                    {balance.spentUsdc.toFixed(4)} USDC paid for {receipts.length} API calls
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--text-secondary)]">
                  Connect a Solana wallet to pay per call.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={connectDemo} className="btn-primary flex-1 !py-2">
                    Demo Wallet
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      openWalletModal(true);
                    }}
                    className="btn-ghost flex-1 !py-2"
                  >
                    Phantom / Solflare
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Top up & External Wallet */}
          {address && (
            <div className="flex gap-2 border-t border-[var(--surface-line)] px-4 py-3">
              <button
                type="button"
                onClick={() => void topUp(50)}
                disabled={loading}
                className="btn-ghost flex-1 !py-2 text-xs"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Top up 50 USDC
              </button>
              {demo && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openWalletModal(true);
                  }}
                  className="btn-ghost flex-1 !py-2 text-xs"
                >
                  Connect Wallet
                </button>
              )}
            </div>
          )}

          {/* Ledger */}
          <div className="border-t border-[var(--surface-line)]">
            <div className="flex items-center gap-2 px-4 py-2.5">
              <Coins className="h-3.5 w-3.5 text-[var(--text-quaternary)]" aria-hidden="true" />
              <span className="text-[12.5px] font-semibold text-[var(--text-tertiary)] text-[var(--text-quaternary)]">
                Payment history
              </span>
            </div>

            {busy ? (
              <p className="px-4 pb-3 text-[11px] text-[var(--text-quaternary)]">Loading…</p>
            ) : receipts.length === 0 ? (
              <p className="px-4 pb-3 text-[11px] leading-relaxed text-[var(--text-quaternary)]">
                No transactions yet. Every AI API call will generate a receipt here.
              </p>
            ) : (
              <ul className="max-h-56 divide-y divide-[var(--surface-line)] overflow-y-auto">
                {receipts.map((r) => (
                  <li key={r.id} className="px-4 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-xs text-[var(--text-secondary)]">
                        {r.providerTitle}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-[var(--text-primary)]">
                        {r.amountUsdc.toFixed(4)} USDC
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[var(--text-quaternary)]">
                      <span>{r.elapsedMs}ms</span>
                      <span>·</span>
                      <span className="truncate">{r.prompt}</span>
                      <a
                        href={receiptExplorerUrl(r.signature)}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-auto shrink-0 inline-flex items-center gap-0.5 hover:text-[var(--text-primary)]"
                        aria-label={`View the ${r.providerTitle} transaction`}
                      >
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
