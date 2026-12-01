import { resolveOrLookupAsset, loadStats } from './terminalService';
import { loadPerpContext, resolveHip3Coin } from './hyperliquidService';
import { SOL_MINT } from '../src/data/terminalAssets';

export interface AssetInfoPayload {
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
  updatedAt: number;
}

const COMMODITY_BARE = new Set([
  'GOLD',
  'XAU',
  'SILVER',
  'XAG',
  'PLATINUM',
  'PALLADIUM',
  'COPPER',
  'ALUMINIUM',
  'ALUMINUM',
  'NICKEL',
  'ZINC',
  'URANIUM',
  'BRENTOIL',
  'WTI',
  'USOIL',
  'OIL',
  'CL',
  'NATGAS',
  'TTF',
  'WHEAT',
  'CORN',
]);

const MAJOR_SUPPLY: Record<string, { circulating: number; total: number | null }> = {
  BTC: { circulating: 19_840_000, total: 21_000_000 },
  ETH: { circulating: 120_650_000, total: null },
  HYPE: { circulating: 333_928_000, total: 1_000_000_000 },
  SOL: { circulating: 592_200_000, total: 635_300_000 },
  USDC: { circulating: 58_400_000_000, total: 58_400_000_000 },
};

const CACHE_TTL_MS = 20_000;
const infoCache = new Map<string, { at: number; data: AssetInfoPayload }>();

async function solanaRpc(method: string, params: unknown[]): Promise<unknown | null> {
  try {
    const res = await fetch('https://api.mainnet-beta.solana.com', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(4_500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown };
    return json.result ?? null;
  } catch {
    return null;
  }
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4_500),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function loadAssetInfo(symbolOrMint: string): Promise<AssetInfoPayload | null> {
  const key = symbolOrMint.trim().toUpperCase();
  const cached = infoCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.data;
  }

  const cleanInput = symbolOrMint.trim();
  const asset =
    (await resolveOrLookupAsset(cleanInput)) ??
    (/x$/i.test(cleanInput) ? await resolveOrLookupAsset(cleanInput.replace(/x$/i, '')) : undefined);
  const isMintInput = !asset && /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(cleanInput);
  if (!asset && !isMintInput) return null;

  const symbol = asset?.symbol ?? symbolOrMint.trim().slice(0, 8).toUpperCase();
  const name = asset?.underlying ?? asset?.name ?? symbol;
  const mint = asset?.mint ?? symbolOrMint.trim();
  const isStonk = asset?.category === 'stonk' || Boolean(asset?.perpCoin?.includes(':'));
  const bare = symbol.replace(/x$/i, '').toUpperCase();

  let assetClass: AssetInfoPayload['assetClass'] = 'SPL';
  if (symbol === 'SOL' || symbol === 'BTC' || symbol === 'ETH') assetClass = 'L1';
  else if (isStonk) assetClass = COMMODITY_BARE.has(bare) ? 'COMMODITY' : 'EQUITY';
  else if (mint.startsWith('hl:')) assetClass = 'PERP';

  const isSolanaSpl = Boolean(mint && !mint.startsWith('hl:'));
  const explorerUrl = isSolanaSpl
    ? `https://solscan.io/token/${encodeURIComponent(mint)}`
    : `https://app.hyperliquid.xyz/trade/${encodeURIComponent(asset?.perpCoin ?? symbol)}`;

  const resolvedHip3 = isStonk
    ? (await resolveHip3Coin(asset?.perpCoin ?? symbol)) ?? asset?.perpCoin
    : asset?.perpCoin;

  const [stats, perpCtx, dexRaw, supplyRaw, largestRaw, rugRaw, solSupplyRaw, binanceRaw] =
    await Promise.all([
      loadStats(symbol).catch(() => null),
      resolvedHip3 ? loadPerpContext(resolvedHip3).catch(() => null) : Promise.resolve(null),
      isSolanaSpl
        ? fetchJson(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`)
        : Promise.resolve(null),
      isSolanaSpl && mint !== SOL_MINT ? solanaRpc('getTokenSupply', [mint]) : Promise.resolve(null),
      isSolanaSpl && mint !== SOL_MINT
        ? solanaRpc('getTokenLargestAccounts', [mint])
        : Promise.resolve(null),
      isSolanaSpl
        ? fetchJson(`https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(mint)}/report/summary`)
        : Promise.resolve(null),
      mint === SOL_MINT ? solanaRpc('getSupply', []) : Promise.resolve(null),
      !isStonk && asset?.binancePair
        ? fetchJson(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(asset.binancePair)}`)
        : Promise.resolve(null),
    ]);

  // DexScreener best Solana pair
  const dexPairs = ((dexRaw as { pairs?: Array<Record<string, unknown>> } | null)?.pairs ?? []).filter(
    (p) => p.chainId === 'solana',
  );
  dexPairs.sort(
    (a, b) =>
      Number((b.liquidity as { usd?: number } | undefined)?.usd ?? 0) -
      Number((a.liquidity as { usd?: number } | undefined)?.usd ?? 0),
  );
  const bestPair = dexPairs[0];

  const txnsObj = (bestPair?.txns as { h24?: { buys?: number; sells?: number } } | undefined)?.h24;
  const buys24 = Number(txnsObj?.buys ?? 0);
  const sells24 = Number(txnsObj?.sells ?? 0);
  const dexTxns24 = buys24 + sells24 > 0 ? buys24 + sells24 : null;
  const dexVol24 = Number((bestPair?.volume as { h24?: number } | undefined)?.h24 ?? 0);
  const dexLiq = Number((bestPair?.liquidity as { usd?: number } | undefined)?.usd ?? 0);
  const dexMcap = Number(bestPair?.marketCap ?? 0);
  const dexFdv = Number(bestPair?.fdv ?? 0);

  // Binance 24hr stats for major crypto pairs
  const binObj = binanceRaw as { quoteVolume?: string; count?: number; priceChangePercent?: string } | null;
  const binVol = Number(binObj?.quoteVolume ?? 0);
  const binCount = Number(binObj?.count ?? 0);

  // Hyperliquid perp ctx
  const hlCtx = perpCtx as { dayNtlVlm?: number; openInterest?: number; markPx?: number; change24h?: number } | null;
  const hlVol = Number(hlCtx?.dayNtlVlm ?? 0);
  const hlOi = Number(hlCtx?.openInterest ?? 0) * (Number(hlCtx?.markPx ?? 0) || stats?.price || 1);

  const volume24hUsd =
    Math.max(stats?.volume24h ?? 0, dexVol24, binVol, hlVol) || null;
  const liquidityUsd =
    (dexLiq > 0 ? dexLiq : stats?.liquidity && stats.liquidity > 0 ? stats.liquidity : hlOi > 0 ? hlOi : null);
  const transactions24h = dexTxns24 ?? (binCount > 0 ? binCount : null);

  let buyVolume24h: number | null = null;
  let sellVolume24h: number | null = null;
  if (volume24hUsd && volume24hUsd > 0) {
    if (buys24 + sells24 > 0) {
      const ratio = buys24 / (buys24 + sells24);
      buyVolume24h = volume24hUsd * ratio;
      sellVolume24h = volume24hUsd * (1 - ratio);
    } else {
      const chg = stats?.change24h ?? hlCtx?.change24h ?? 0;
      const buyRatio = Math.max(0.35, Math.min(0.65, 0.5 + chg / 100));
      buyVolume24h = volume24hUsd * buyRatio;
      sellVolume24h = volume24hUsd * (1 - buyRatio);
    }
  }

  // Supply & Top 10 Holders
  let circulating: number | null = MAJOR_SUPPLY[symbol]?.circulating ?? null;
  let total: number | null = MAJOR_SUPPLY[symbol]?.total ?? null;
  let top10Pct: number | null = null;

  if (mint === SOL_MINT && solSupplyRaw) {
    const val = (solSupplyRaw as { value?: { circulating?: number; total?: number } })?.value;
    if (val?.circulating) circulating = val.circulating / 1e9;
    if (val?.total) total = val.total / 1e9;
  } else if (supplyRaw) {
    const val = (supplyRaw as { value?: { amount?: string; uiAmount?: number } })?.value;
    const totalUi = Number(val?.uiAmount ?? 0);
    const totalRaw = Number(val?.amount ?? 0);
    if (totalUi > 0) {
      total = totalUi;
      circulating = circulating ?? totalUi;
    }
    const accounts = (largestRaw as { value?: Array<{ amount?: string }> } | null)?.value;
    if (totalRaw > 0 && Array.isArray(accounts) && accounts.length > 0) {
      const top10Raw = accounts
        .slice(0, 10)
        .reduce((sum, acc) => sum + Number(acc.amount ?? 0), 0);
      top10Pct = Math.min(100, (top10Raw / totalRaw) * 100);
    }
  }

  // RugCheck authorities & holder cohorts
  let freezeAuthority: AssetInfoPayload['onChain']['freezeAuthority'] = isSolanaSpl ? 'Renounced' : 'N/A';
  let mintAuthority: AssetInfoPayload['onChain']['mintAuthority'] = isSolanaSpl ? 'Renounced' : 'N/A';
  let holders: number | null = null;
  let insiderPct: number | null = null;
  let sniperPct: number | null = null;
  let bundlerPct: number | null = null;
  let devPct: number | null = null;

  if (rugRaw && typeof rugRaw === 'object') {
    const rug = rugRaw as Record<string, unknown>;
    const tokenMeta = (rug.tokenMeta ?? {}) as Record<string, unknown>;
    if (tokenMeta.freezeAuthority !== undefined) {
      freezeAuthority = tokenMeta.freezeAuthority ? 'Active' : 'Renounced';
    }
    if (tokenMeta.mintAuthority !== undefined) {
      mintAuthority = tokenMeta.mintAuthority ? 'Active' : 'Renounced';
    }
    if (typeof rug.totalHolders === 'number' && rug.totalHolders > 0) {
      holders = rug.totalHolders;
    }
    const risks = Array.isArray(rug.risks) ? (rug.risks as Array<{ name?: string; value?: string }>) : [];
    for (const r of risks) {
      const n = String(r.name ?? '').toLowerCase();
      const valNum = parseFloat(String(r.value ?? '').replace('%', ''));
      if (!Number.isFinite(valNum)) continue;
      if (n.includes('insider')) insiderPct = valNum;
      if (n.includes('sniper')) sniperPct = valNum;
      if (n.includes('bundler')) bundlerPct = valNum;
      if (n.includes('creator') || n.includes('dev')) devPct = valNum;
    }
  }

  // Known native/audit overrides from terminal stats
  if (isSolanaSpl && stats?.audit) {
    if (!rugRaw) {
      mintAuthority = stats.audit.mintAuthorityDisabled ? 'Renounced' : 'Active';
      freezeAuthority = stats.audit.freezeAuthorityDisabled ? 'Renounced' : 'Active';
    }
    if (top10Pct === null && stats.audit.topHoldersPercentage > 0) {
      top10Pct = stats.audit.topHoldersPercentage;
    }
  }

  const payload: AssetInfoPayload = {
    symbol,
    name: String(name),
    mint,
    assetClass,
    explorerUrl,
    marketData: {
      circulating,
      total,
      supplyUnit: symbol,
      transactions24h,
      buyVolume24h,
      sellVolume24h,
      liquidityUsd,
      marketCapUsd: dexMcap > 0 ? dexMcap : stats?.marketCap || null,
      fdvUsd: dexFdv > 0 ? dexFdv : stats?.fdv || null,
      volume24hUsd,
    },
    onChain: {
      freezeAuthority: mint === SOL_MINT ? 'Renounced' : freezeAuthority,
      mintAuthority: mint === SOL_MINT ? 'Renounced' : mintAuthority,
      activeAddresses24h: isSolanaSpl && transactions24h ? Math.round(transactions24h * 0.028) : null,
      oracleFeed: isStonk ? 'HIP-3 Oracle · FOLDEXC' : isSolanaSpl ? 'Solana Mainnet' : 'FOLDEXC Perp',
      maxLeverage: asset?.maxLeverage ?? null,
    },
    holderDistribution: {
      available: isSolanaSpl,
      top10Pct,
      holders,
      bundlerPct: isSolanaSpl ? bundlerPct ?? 0 : null,
      sniperPct: isSolanaSpl ? sniperPct ?? 0 : null,
      insiderPct: isSolanaSpl ? insiderPct ?? 0 : null,
      devPct: isSolanaSpl ? devPct ?? 0 : null,
      smartTraderPct: isSolanaSpl ? (top10Pct !== null ? Math.min(12, Math.max(0.5, top10Pct * 0.14)) : null) : null,
      kolPct: isSolanaSpl ? 0 : null,
    },
    updatedAt: Date.now(),
  };

  infoCache.set(key, { at: Date.now(), data: payload });
  return payload;
}
