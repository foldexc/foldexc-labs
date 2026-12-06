import { useEffect, useState } from 'react';

const LOCAL_ASSET_MAP: Array<[string, string]> = [
  ['claude code', '/media/landing/assets/claudecode-color.svg'],
  ['claude', '/media/landing/assets/claudecode-color.svg'],
  ['codex', '/media/landing/assets/codex-color.svg'],
  ['opencode', '/media/landing/assets/opencode.svg'],
  ['openclaw', '/media/landing/assets/openclaw-color.svg'],
  ['hermes agent', '/media/landing/assets/hermesagent.svg'],
  ['tokens.xyz', 'https://tokens.xyz/apple-touch-icon.png'],
  ['solana', 'https://assets.coingecko.com/coins/images/4128/small/solana.png'],
  ['usdc', 'https://assets.coingecko.com/coins/images/6319/small/usdc.png'],
  ['drift bet', 'https://www.google.com/s2/favicons?domain=drift.trade&sz=128'],
  ['drift protocol', 'https://www.google.com/s2/favicons?domain=drift.trade&sz=128'],
  ['drift', 'https://www.google.com/s2/favicons?domain=drift.trade&sz=128'],
  ['jupiter predict', 'https://static.jup.ag/jup/icon.png'],
  ['jupiter perps', 'https://static.jup.ag/jup/icon.png'],
  ['jupiter ultra', 'https://static.jup.ag/jup/icon.png'],
  ['jupiter terminal', 'https://static.jup.ag/jup/icon.png'],
  ['jupiter', 'https://static.jup.ag/jup/icon.png'],
  ['triad · solana', 'https://assets.coingecko.com/coins/images/4128/small/solana.png'],
  ['triad', 'https://assets.coingecko.com/coins/images/4128/small/solana.png'],
];

const DOMAIN_MAP: Array<[string, string]> = [
  ['jupiter perps', 'jup.ag'],
  ['jupiter predict', 'jup.ag'],
  ['jupiter ultra', 'jup.ag'],
  ['jupiter terminal', 'jup.ag'],
  ['jupiter', 'jup.ag'],
  ['jup.ag', 'jup.ag'],
  ['drift bet', 'drift.trade'],
  ['drift protocol', 'drift.trade'],
  ['drift', 'drift.trade'],
  ['helius', 'helius.dev'],
  ['birdeye', 'birdeye.so'],
  ['jito', 'jito.network'],
  ['pyth', 'pyth.network'],
  ['raydium', 'raydium.io'],
  ['orca', 'orca.so'],
  ['meteora', 'meteora.ag'],
  ['pump', 'pump.fun'],
  ['dexscreener', 'dexscreener.com'],
  ['triad', 'triadfi.co'],
  ['zeta', 'zeta.markets'],
  ['solscan', 'solscan.io'],
  ['rugcheck', 'rugcheck.xyz'],
  ['phantom', 'phantom.app'],
  ['solflare', 'solflare.com'],
  ['privy', 'privy.io'],
  ['tokens.xyz', 'tokens.xyz'],
  ['tokens', 'tokens.xyz'],
  ['coingecko', 'coingecko.com'],
  ['axiom', 'axiom.trade'],
  ['photon', 'photon-sol.tinyastro.io'],
  ['polymarket', 'polymarket.com'],
  ['kalshi', 'kalshi.com'],
  ['perplexity', 'perplexity.ai'],
  ['cursor', 'cursor.com'],
  ['anthropic', 'anthropic.com'],
  ['openai', 'openai.com'],
  ['arkham', 'arkhamintelligence.com'],
  ['apify', 'apify.com'],
  ['agentmail', 'agentmail.to'],
  ['agentic reservations', 'agentres.dev'],
  ['blockrun', 'blockrun.ai'],
  ['blocksize', 'blocksize.info'],
  ['brij', 'brij.fi'],
  ['clustly', 'clustly.ai'],
  ['cryptorefills', 'cryptorefills.com'],
  ['nansen', 'nansen.ai'],
  ['kaiko', 'kaiko.com'],
  ['foldexc', 'foldexc.xyz'],
];

export function resolveProviderLogoUrl(provider?: string | null, serviceUrl?: string | null): string | null {
  const s = (provider ?? '').toLowerCase().trim();
  if (s) {
    for (const [needle, localSrc] of LOCAL_ASSET_MAP) {
      if (s.includes(needle)) return localSrc;
    }
    for (const [needle, domain] of DOMAIN_MAP) {
      if (s.includes(needle)) {
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
      }
    }
  }
  if (serviceUrl) {
    try {
      const host = new URL(serviceUrl).hostname.replace(/^www\./, '');
      const parts = host.split('.');
      const rootDomain = parts.length > 2 ? parts.slice(-2).join('.') : host;
      if (rootDomain) {
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(rootDomain)}&sz=128`;
      }
    } catch {
      // fall through
    }
  }
  if (/^[a-z0-9-]+\.[a-z]{2,}$/i.test(s)) {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(s)}&sz=128`;
  }
  return null;
}

export function ProviderLogo({
  provider,
  serviceUrl,
  size = 24,
  className = '',
}: {
  provider: string;
  serviceUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const lower = (provider ?? '').toLowerCase().trim();

  useEffect(() => {
    setFailed(false);
  }, [provider, serviceUrl]);

  // Crisp brand badges for FOLDEXC / x402 MCP, Cursor, Photon, and Kaiko
  if (lower === 'foldexc' || lower.includes('foldexc wire')) {
    return (
      <img
        src="/logo.png"
        alt={provider}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className={`shrink-0 rounded-md object-cover ${className}`.trim()}
      />
    );
  }

  if (lower.includes('x402')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-label={provider}
        className={`shrink-0 ${className}`.trim()}
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#161513" stroke="#2A2926" />
        <path d="M6.5 9.5h11M6.5 14.5h6.5" stroke="#4ADE80" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="16.5" cy="14.5" r="2" fill="#F3EFE6" />
      </svg>
    );
  }

  if (lower.includes('cursor')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-label={provider}
        className={`shrink-0 ${className}`.trim()}
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#161513" stroke="#2A2926" />
        <path d="M12 5L18.5 8.75V15.25L12 19L5.5 15.25V8.75L12 5Z" stroke="#F3EFE6" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M12 5V12L18.5 8.75M12 12L5.5 8.75M12 12V19" stroke="#4ADE80" strokeWidth="1.35" strokeLinejoin="round" />
      </svg>
    );
  }

  if (lower.includes('kaiko')) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-label={provider}
        className={`shrink-0 ${className}`.trim()}
      >
        <rect x="1" y="1" width="22" height="22" rx="6" fill="#0F172A" />
        <path d="M7.5 6.5v11M16.5 6.5L10.5 12l6 5.5" stroke="#38BDF8" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  const url = resolveProviderLogoUrl(provider, serviceUrl);
  const initials = (provider || '?')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

  const isOpenCodeMono = url?.endsWith('/opencode.svg');

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) }}
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-[#DCD6C8] bg-[#EBE6DA] font-mono font-bold text-[#161513] dark:border-[#2A2926] dark:bg-[#2A2926] dark:text-[#F2EFE9] ${className}`.trim()}
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={provider}
      width={size}
      height={size}
      loading="lazy"
      onLoad={(e) => {
        const img = e.currentTarget;
        // Google Favicon default fallback globe is 16x16 even when sz=128 is requested
        if (url.includes('google.com/s2/favicons') && img.naturalWidth <= 16 && img.naturalHeight <= 16) {
          setFailed(true);
        }
      }}
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-md object-contain ${isOpenCodeMono ? 'dark:invert' : ''} ${className}`.trim()}
    />
  );
}
