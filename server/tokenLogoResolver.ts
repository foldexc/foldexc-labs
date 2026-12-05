/**
 * 4-Tier Server-Side Token Logo Resolver
 *
 * Priority waterfall for Solana tokens & memecoins:
 *   1. `@tokens Registry` (tokens.xyz `imageUrl` / `logoURI`)
 *   2. Jupiter Token API (`tokens.jup.ag` / `lite-api.jup.ag`)
 *   3. DexScreener Token Profile (`api.dexscreener.com/latest/dex/tokens/<mint>`)
 *   4. Solana On-Chain Metaplex / DAS RPC (`getAsset` -> `content.links.image`)
 *
 * Results are cached in memory (30 min positive, 5 min negative) with
 * in-flight deduplication so `/markets`, `/explore`, `/chat`, `/api/token-logo`,
 * and MCP tools resolve logos rapidly without rate-limit bottlenecks.
 */

export const CANONICAL_SYMBOL_TO_MINT: Record<string, string> = {
  SOL: 'So11111111111111111111111111111111111111112',
  WSOL: 'So11111111111111111111111111111111111111112',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  RAY: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
  JTO: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
  PYTH: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
  DRIFT: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7',
  ORCA: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
  KMNO: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS',
  JLP: '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  POPCAT: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
  PUMP: 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn',
  MEW: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
  BOME: 'ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82',
  PENGU: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
  RENDER: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
  HNT: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
  TRUMP: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN',
  FARTCOIN: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
  MSOL: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So',
  JITOSOL: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn',
  BSOL: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1',
  JUPSOL: 'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v',
  INF: '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm',
  AI16Z: 'HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC',
  GOAT: 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump',
  PNUT: '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump',
  MOODENG: 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY',
  CHILLGUY: 'Df6yfrKC8kZE3KNkrHERKzAetSxbrWeniQfyJY4Jpump',
};

const POSITIVE_TTL_MS = 30 * 60_000;
const NEGATIVE_TTL_MS = 5 * 60_000;

const logoCache = new Map<string, { url: string | null; at: number }>();
const inFlight = new Map<string, Promise<string | null>>();

export function isValidLogoUrl(url?: string | null): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('ipfs://')
  );
}

export function resolveCanonicalMint(mint?: string, symbol?: string): string | undefined {
  const cleanMint = mint?.trim();
  if (cleanMint && cleanMint.length >= 32 && cleanMint.length <= 48 && !cleanMint.includes(':')) {
    return cleanMint;
  }
  const cleanSym = symbol?.trim().toUpperCase().replace(/-?PERP$/i, '');
  if (cleanSym && CANONICAL_SYMBOL_TO_MINT[cleanSym]) {
    return CANONICAL_SYMBOL_TO_MINT[cleanSym];
  }
  return undefined;
}

async function fetchFromJupiter(mint: string): Promise<string | null> {
  try {
    const res = await fetch(`https://tokens.jup.ag/token/${encodeURIComponent(mint)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = (await res.json()) as { logoURI?: string; icon?: string };
      if (isValidLogoUrl(data?.logoURI)) return data.logoURI;
      if (isValidLogoUrl(data?.icon)) return data.icon;
    }
  } catch {
    // Try Jupiter Lite API v2
  }

  try {
    const res = await fetch(
      `https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (res.ok) {
      const list = (await res.json()) as Array<{ id?: string; icon?: string; logoURI?: string }>;
      if (Array.isArray(list) && list.length > 0) {
        const hit = list.find((t) => t.id === mint) ?? list[0];
        if (isValidLogoUrl(hit?.icon)) return hit.icon;
        if (isValidLogoUrl(hit?.logoURI)) return hit.logoURI;
      }
    }
  } catch {
    // Non-blocking
  }
  return null;
}

async function fetchFromDexScreener(mint: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      pairs?: Array<{ info?: { imageUrl?: string }; liquidity?: { usd?: number } }>;
    };
    const pairs = Array.isArray(data?.pairs) ? data.pairs : [];
    for (const pair of pairs) {
      if (isValidLogoUrl(pair?.info?.imageUrl)) {
        return pair.info.imageUrl;
      }
    }
  } catch {
    // Non-blocking
  }
  return null;
}

async function fetchFromSolanaRpc(mint: string): Promise<string | null> {
  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'foldexc-logo',
        method: 'getAsset',
        params: { id: mint },
      }),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: {
        content?: {
          links?: { image?: string };
          files?: Array<{ uri?: string }>;
        };
      };
    };
    const linkImg = data?.result?.content?.links?.image;
    if (isValidLogoUrl(linkImg)) return linkImg;
    const fileUri = data?.result?.content?.files?.[0]?.uri;
    if (isValidLogoUrl(fileUri)) return fileUri;
  } catch {
    // Non-blocking
  }
  return null;
}

/**
 * Resolve a token logo URL via the 4-tier waterfall:
 *   1. existingUrl (@tokens Registry)
 *   2. Jupiter Token API
 *   3. DexScreener Token Profile
 *   4. Solana On-Chain Metaplex / DAS RPC
 */
export async function resolveTokenLogo(opts: {
  mint?: string;
  symbol?: string;
  existingUrl?: string | null;
}): Promise<string | null> {
  if (isValidLogoUrl(opts.existingUrl)) {
    return opts.existingUrl.trim();
  }

  const mint = resolveCanonicalMint(opts.mint, opts.symbol);
  if (!mint) return null;

  const cached = logoCache.get(mint);
  if (cached) {
    const ttl = cached.url ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS;
    if (Date.now() - cached.at < ttl) {
      return cached.url;
    }
  }

  const pending = inFlight.get(mint);
  if (pending) return pending;

  const work = (async (): Promise<string | null> => {
    const jup = await fetchFromJupiter(mint);
    if (jup) {
      logoCache.set(mint, { url: jup, at: Date.now() });
      return jup;
    }

    const dex = await fetchFromDexScreener(mint);
    if (dex) {
      logoCache.set(mint, { url: dex, at: Date.now() });
      return dex;
    }

    const rpc = await fetchFromSolanaRpc(mint);
    if (rpc) {
      logoCache.set(mint, { url: rpc, at: Date.now() });
      return rpc;
    }

    logoCache.set(mint, { url: null, at: Date.now() });
    return null;
  })();

  inFlight.set(mint, work);
  try {
    return await work;
  } finally {
    inFlight.delete(mint);
  }
}

/**
 * Batch-resolve missing `imageUrl` fields on token lists using cached
 * lookups + bounded parallel waterfall resolution.
 */
export async function fillMissingTokenLogos<
  T extends { mint?: string; symbol?: string; imageUrl?: string },
>(items: T[], maxLookups = 24): Promise<void> {
  const missing: T[] = [];
  for (const item of items) {
    if (isValidLogoUrl(item.imageUrl)) continue;
    const mint = resolveCanonicalMint(item.mint, item.symbol);
    if (!mint) continue;
    const cached = logoCache.get(mint);
    if (cached && cached.url && Date.now() - cached.at < POSITIVE_TTL_MS) {
      item.imageUrl = cached.url;
    } else {
      missing.push(item);
    }
  }

  const targets = missing.slice(0, maxLookups);
  await Promise.all(
    targets.map(async (item) => {
      const resolved = await resolveTokenLogo({
        mint: item.mint,
        symbol: item.symbol,
        existingUrl: item.imageUrl,
      });
      if (resolved) {
        item.imageUrl = resolved;
      }
    }),
  );
}
