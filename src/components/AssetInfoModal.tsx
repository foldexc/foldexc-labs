import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy, ExternalLink, Loader2, X } from 'lucide-react';
import { CoinLogo } from './CoinLogo';
import { AssetLinksBar } from './AssetLinksBar';
import { resolveAssetLinks } from '../utils/resolveAssetLinks';
import { useWorkspace } from '../context/WorkspaceProvider';

export interface AssetInfoModalProps {
  /** Symbol or Solana mint address to inspect. */
  assetId: string;
  /** Optional fallback display metadata before /api/asset/info resolves. */
  symbol?: string;
  name?: string;
  mint?: string;
  logoUri?: string;
  category?: 'crypto' | 'stonk' | 'prediction';
  onClose: () => void;
}

interface AssetInfoResponse {
  symbol: string;
  name: string;
  mint: string;
  assetClass: 'L1' | 'SPL' | 'PERP' | 'EQUITY' | 'COMMODITY';
  explorerUrl: string;
  marketData: {
    circulating: number | null;
    total: number | null;
    supplyUnit: string;
    transactions24h: number | null;
    buyVolume24h: number | null;
    sellVolume24h: number | null;
    liquidityUsd: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    volume24hUsd: number | null;
  };
  onChain: {
    freezeAuthority: 'Renounced' | 'Active' | 'N/A';
    mintAuthority: 'Renounced' | 'Active' | 'N/A';
    activeAddresses24h: number | null;
    oracleFeed: string;
    maxLeverage: number | null;
  };
  holderDistribution: {
    available: boolean;
    top10Pct: number | null;
    holders: number | null;
    bundlerPct: number | null;
    sniperPct: number | null;
    insiderPct: number | null;
    devPct: number | null;
    smartTraderPct: number | null;
    kolPct: number | null;
  };
}

function formatCompactCount(v: number | null): string {
  if (v === null || !Number.isFinite(v) || v <= 0) return 'N/A';
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString('en-US');
}

function formatCompactUsd(v: number | null): string {
  if (v === null || !Number.isFinite(v) || v <= 0) return 'N/A';
  if (v >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
  return `$${v.toFixed(2)}`;
}

function formatPctValue(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'N/A';
  return `${v.toFixed(2)}%`;
}

function shortAddr(addr: string): string {
  if (!addr) return '';
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export interface TokensXyzAssetInfo {
  assetId: string;
  symbol: string;
  name: string;
  risk: {
    score: number | null;
    grade: string | null;
    label: string | null;
    tone: string;
  };
  variants: Array<{
    kind: string;
    mint: string;
    name: string;
    issuer?: string;
    market?: { price?: number; liquidity?: number };
  }>;
}

export function AssetInfoModal({
  assetId,
  symbol: fallbackSymbol,
  name: fallbackName,
  mint: fallbackMint,
  logoUri,
  category,
  onClose,
}: AssetInfoModalProps) {
  const { sendToTrade } = useWorkspace();
  const [data, setData] = useState<AssetInfoResponse | null>(null);
  const [tokensXyz, setTokensXyz] = useState<TokensXyzAssetInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTokensXyz(null);
    Promise.allSettled([
      fetch(`/api/asset/info/${encodeURIComponent(assetId)}`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/tokens-xyz/asset/${encodeURIComponent(fallbackSymbol || assetId)}`).then((r) =>
        r.ok ? r.json() : null,
      ),
    ])
      .then(([infoRes, txzRes]) => {
        if (cancelled) return;
        if (infoRes.status === 'fulfilled') setData(infoRes.value as AssetInfoResponse | null);
        if (txzRes.status === 'fulfilled') setTokensXyz(txzRes.value as TokensXyzAssetInfo | null);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, fallbackSymbol]);

  const displayName = data?.name ?? fallbackName ?? fallbackSymbol ?? assetId;
  const displaySymbol = data?.symbol ?? fallbackSymbol ?? assetId;
  const displayMint = data?.mint ?? fallbackMint ?? assetId;
  const assetClass =
    data?.assetClass ?? (category === 'stonk' ? 'EQUITY' : 'SPL');
  const explorerUrl =
    data?.explorerUrl ??
    (displayMint.startsWith('hl:')
      ? `https://jup.ag/perps-earn?search=${encodeURIComponent(displaySymbol)}`
      : `https://solscan.io/token/${encodeURIComponent(displayMint)}`);

  const copyMint = async () => {
    try {
      await navigator.clipboard.writeText(displayMint);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayName} asset info`}
    >
      {/* Backdrop */}
      <button
        type="button"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-sm"
        aria-label="Close asset info modal"
      />

      {/* Modal Container */}
      <div className="relative z-10 w-full max-w-[740px] overflow-hidden rounded-2xl border border-[#DDD7C9] bg-[#F3EFE6] p-5 text-[#181816] shadow-2xl dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]">
        {/* ── Header Row ─────────────────────────────────────────── */}
        <div className="flex items-start justify-between gap-3 pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <CoinLogo
              src={logoUri}
              symbol={displaySymbol}
              category={category}
              size={36}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial truncate text-[22px] font-bold leading-tight text-[#181816] dark:text-[#F2EFE9]">
                  {displayName}
                </h2>
                <span className="font-mono text-xs font-semibold text-[#6E6B63] dark:text-[#9A968E]">
                  {displaySymbol}
                </span>
                {tokensXyz && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      tokensXyz.risk.tone === 'safe'
                        ? 'border-[#1B4D2E]/30 bg-[#1B4D2E]/10 text-[#1B4D2E] dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    Tokens.xyz Verified Registry
                    {tokensXyz.risk.score !== null ? ` · ${tokensXyz.risk.score}/100` : ''}
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11.5px] text-[#6E6B63] dark:text-[#9A968E]">
                {(() => {
                  const resolved = resolveAssetLinks({
                    symbol: displaySymbol,
                    mint: displayMint,
                    category: category ?? (assetClass === 'EQUITY' ? 'stonk' : undefined),
                  });
                  if (resolved.isStonk && resolved.exchangeBadge) {
                    return (
                      <span className="inline-flex items-center rounded-full border border-[#DDD7C9] bg-[#F3EFE6] px-2 py-0.5 text-[10.5px] font-semibold text-[#181816] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]">
                        {resolved.exchangeBadge}
                      </span>
                    );
                  }
                  return (
                    <>
                      <span>{shortAddr(displayMint)}</span>
                      <button
                        type="button"
                        onClick={copyMint}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DDD7C9] bg-[#F3EFE6] px-2 py-0.5 text-[10.5px] text-[#181816] transition hover:bg-[#EAE4D7] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9] dark:hover:bg-[#252421]"
                        title="Copy contract / mint address"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                            <span className="text-[#16A34A]">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </>
                  );
                })()}
                <AssetLinksBar
                  symbol={displaySymbol}
                  mint={displayMint}
                  category={category ?? (assetClass === 'EQUITY' ? 'stonk' : undefined)}
                />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sendToTrade(displaySymbol, displayMint);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#1B4D2E]/30 bg-[#1B4D2E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#1B4D2E] transition-colors hover:bg-[#1B4D2E] hover:text-white dark:border-[#4ADE80]/30 dark:bg-[#4ADE80]/15 dark:text-[#4ADE80] dark:hover:bg-[#4ADE80] dark:hover:text-[#161513]"
              title={`Trade ${displaySymbol} on /trade`}
            >
              Trade {displaySymbol}
              <ArrowUpRight className="h-3 w-3" />
            </button>
            <span className="rounded-full border border-[#DDD7C9] bg-[#F3EFE6] px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#181816] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#F2EFE9]">
              {assetClass}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DDD7C9] bg-[#F3EFE6] text-[#6E6B63] transition hover:text-[#181816] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#9A968E] dark:hover:text-[#F2EFE9]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 font-mono text-xs text-[#6E6B63] dark:text-[#9A968E]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading live on-chain & market metrics…
          </div>
        ) : (
          /* ── 2-Column Editorial Card Grid ─────────────────────────── */
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {/* Left Full-Height Card — MARKET DATA */}
            <div className="flex flex-col justify-between rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 dark:border-[#2A2926] dark:bg-[#161513]">
              <div>
                <h3 className="mb-3 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6E6B63] dark:text-[#9A968E]">
                  Market Data
                </h3>
                <div className="divide-y divide-[#E5E0D5] dark:divide-[#2A2926]">
                  <InfoRow
                    label="Circulating"
                    value={
                      data?.marketData.circulating
                        ? `${formatCompactCount(data.marketData.circulating)} ${data.marketData.supplyUnit}`
                        : 'N/A'
                    }
                  />
                  <InfoRow
                    label="Total"
                    value={
                      data?.marketData.total
                        ? `${formatCompactCount(data.marketData.total)} ${data.marketData.supplyUnit}`
                        : 'N/A'
                    }
                  />
                  <InfoRow
                    label="Transactions (24h)"
                    value={formatCompactCount(data?.marketData.transactions24h ?? null)}
                  />
                  <InfoRow
                    label="Buy Volume (24h)"
                    value={formatCompactUsd(data?.marketData.buyVolume24h ?? null)}
                    valueClassName="text-[#16A34A] dark:text-[#4ADE80]"
                  />
                  <InfoRow
                    label="Sell Volume (24h)"
                    value={formatCompactUsd(data?.marketData.sellVolume24h ?? null)}
                    valueClassName="text-[#DC2626] dark:text-[#F87171]"
                  />
                  <InfoRow
                    label="Liquidity"
                    value={formatCompactUsd(data?.marketData.liquidityUsd ?? null)}
                  />
                </div>
              </div>
            </div>

            {/* Right Column — ON-CHAIN + HOLDER DISTRIBUTION */}
            <div className="flex flex-col gap-3.5">
              {/* Top-Right Card — ON-CHAIN */}
              <div className="rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 dark:border-[#2A2926] dark:bg-[#161513]">
                <h3 className="mb-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6E6B63] dark:text-[#9A968E]">
                  On-Chain
                </h3>
                <div className="divide-y divide-[#E5E0D5] dark:divide-[#2A2926]">
                  <InfoRow
                    label="Freeze Authority"
                    value={data?.onChain.freezeAuthority ?? 'N/A'}
                    valueClassName={
                      data?.onChain.freezeAuthority === 'Renounced'
                        ? 'text-[#16A34A] dark:text-[#4ADE80]'
                        : data?.onChain.freezeAuthority === 'Active'
                          ? 'text-amber-600 dark:text-amber-400'
                          : undefined
                    }
                  />
                  <InfoRow
                    label="Mint Authority"
                    value={data?.onChain.mintAuthority ?? 'N/A'}
                    valueClassName={
                      data?.onChain.mintAuthority === 'Renounced'
                        ? 'text-[#16A34A] dark:text-[#4ADE80]'
                        : data?.onChain.mintAuthority === 'Active'
                          ? 'text-amber-600 dark:text-amber-400'
                          : undefined
                    }
                  />
                  <InfoRow
                    label="Router"
                    value={
                      category === 'prediction'
                        ? 'Solana Prediction · Binary CLOB'
                        : 'Solana Perp · Jupiter Perps Router'
                    }
                  />
                  {data?.onChain.activeAddresses24h ? (
                    <InfoRow
                      label="Active Addresses (24h)"
                      value={formatCompactCount(data.onChain.activeAddresses24h)}
                    />
                  ) : (
                    <InfoRow
                      label={data?.onChain.maxLeverage ? 'Max Leverage' : 'Oracle Feed'}
                      value={
                        data?.onChain.maxLeverage
                          ? `${data.onChain.maxLeverage}x · ${data.onChain.oracleFeed}`
                          : data?.onChain.oracleFeed ?? 'FOLDEXC'
                      }
                    />
                  )}
                </div>
              </div>

              {/* Bottom-Right Card — HOLDER DISTRIBUTION */}
              <div className="rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 dark:border-[#2A2926] dark:bg-[#161513]">
                <h3 className="mb-2.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6E6B63] dark:text-[#9A968E]">
                  Holder Distribution
                </h3>
                <div className="grid grid-cols-2 gap-x-4 divide-y divide-[#E5E0D5]/60 dark:divide-[#2A2926]/60">
                  <InfoRow
                    label="Top 10 Holders"
                    value={formatPctValue(data?.holderDistribution.top10Pct ?? null)}
                  />
                  <InfoRow
                    label="Holders"
                    value={formatCompactCount(data?.holderDistribution.holders ?? null)}
                  />
                  <InfoRow
                    label="Bundler"
                    tooltip="Wallets funded or executing in coordinated launch bundles"
                    value={formatPctValue(data?.holderDistribution.bundlerPct ?? null)}
                  />
                  <InfoRow
                    label="Sniper"
                    tooltip="Early block-0/1 liquidity snipers"
                    value={formatPctValue(data?.holderDistribution.sniperPct ?? null)}
                  />
                  <InfoRow
                    label="Insider"
                    tooltip="Clustered wallets linked to early token distribution"
                    value={formatPctValue(data?.holderDistribution.insiderPct ?? null)}
                  />
                  <InfoRow
                    label="Dev"
                    tooltip="Deployer / creator wallet holdings"
                    value={formatPctValue(data?.holderDistribution.devPct ?? null)}
                  />
                  <InfoRow
                    label="Smart Trader"
                    tooltip="Historically profitable high-win-rate wallets"
                    value={formatPctValue(data?.holderDistribution.smartTraderPct ?? null)}
                  />
                  <InfoRow
                    label="KOL"
                    tooltip="Tracked key-opinion-leader wallets"
                    value={formatPctValue(data?.holderDistribution.kolPct ?? null)}
                  />
                </div>
              </div>

              {tokensXyz && tokensXyz.variants.length > 0 && (
                <div className="rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-4 dark:border-[#2A2926] dark:bg-[#161513]">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#6E6B63] dark:text-[#9A968E]">
                      Solana Variants
                    </h3>
                    <span className="font-mono text-[10.5px] font-medium text-[#1B4D2E] dark:text-[#4ADE80]">
                      assetId: {tokensXyz.assetId}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {tokensXyz.variants.slice(0, 4).map((v) => (
                      <div
                        key={v.mint}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#DDD7C9] px-2.5 py-1.5 text-[11.5px] dark:border-[#2A2926]"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[#181816] dark:text-[#F2EFE9]">
                            {v.name}
                          </span>
                          <span className="ml-1.5 rounded bg-[#EAE4D7] px-1 py-0.5 font-mono text-[9.5px] uppercase text-[#6E6B63] dark:bg-[#22211E] dark:text-[#9A968E]">
                            {v.kind}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[#6E6B63] dark:text-[#9A968E]">
                          {shortAddr(v.mint)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  tooltip,
  valueClassName = '',
}: {
  label: string;
  value: string;
  tooltip?: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-2 text-[12px]">
      <span
        title={tooltip}
        className={`text-[#6E6B63] dark:text-[#9A968E] ${
          tooltip ? 'cursor-help border-b border-dotted border-[#9A968E]/60' : ''
        }`}
      >
        {label}
      </span>
      <span
        className={`font-mono font-semibold tabular-nums ${
          valueClassName || 'text-[#181816] dark:text-[#F2EFE9]'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
