import { useState } from 'react';

const DOMAIN_MAP: Array<[string, string]> = [
  ['jupiter perps', 'jup.ag'],
  ['jupiter', 'jup.ag'],
  ['jup.ag', 'jup.ag'],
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
  ['tokens', 'tokens.xyz'],
  ['axiom', 'axiom.trade'],
  ['photon', 'photon-sol.tinyastro.io'],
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
      if (rootDomain) return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(rootDomain)}&sz=128`;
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

  // Custom brand SVGs for providers without crisp external favicons
  if (lower.includes('x402') || lower === 'foldexc') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-label={provider}
        className={`shrink-0 ${className}`.trim()}
      >
        <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#161513" stroke="#2A2926" />
        <path d="M7 9.5h10M7 14.5h6.5" stroke="#4ADE80" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="16.5" cy="14.5" r="2" fill="#F3EFE6" />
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
        <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="#0F172A" />
        <path d="M7.5 6.5v11M16.5 6.5L10.5 12l6 5.5" stroke="#38BDF8" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  const url = resolveProviderLogoUrl(provider, serviceUrl);
  const initials = (provider || '?').trim().slice(0, 2).toUpperCase();

  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size }}
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-[#DDD7C9] bg-[#EAE4D7] font-mono text-[10px] font-bold text-[#141413] dark:border-[#2A2926] dark:bg-[#2A2926] dark:text-[#F2EFE9] ${className}`.trim()}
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
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-md object-contain ${className}`.trim()}
    />
  );
}
