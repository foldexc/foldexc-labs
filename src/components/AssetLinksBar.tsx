import { Globe, Info } from 'lucide-react';
import { resolveAssetLinks } from '../utils/resolveAssetLinks';

export function AssetLinksBar({
  symbol,
  mint,
  category,
  perpCoin,
  websites,
  twitter,
  onOpenInfo,
  className = '',
}: {
  symbol: string;
  mint?: string;
  category?: string;
  perpCoin?: string | null;
  websites?: string[];
  twitter?: string;
  onOpenInfo?: () => void;
  className?: string;
}) {
  const links = resolveAssetLinks({
    symbol,
    mint,
    category,
    perpCoin,
    websites,
    twitter,
  });

  const btnCls =
    'inline-flex h-6 w-6 items-center justify-center rounded-md text-[#6E6A61] transition-colors hover:bg-black/5 hover:text-[#141413] dark:text-[#A39E93] dark:hover:bg-white/10 dark:hover:text-[#F2EFE9]';

  return (
    <div className={`inline-flex items-center gap-1 ${className}`.trim()}>
      <a
        href={links.explorerUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={links.explorerLabel}
        aria-label={links.explorerLabel}
        onClick={(e) => {
          if (onOpenInfo && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
            // Keep direct Solscan/TradingView navigation on link click; expose info trigger if needed
          }
        }}
        className={btnCls}
      >
        <Info className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </a>

      <a
        href={links.xUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={links.xLabel}
        aria-label={links.xLabel}
        className={btnCls}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className="h-3.5 w-3.5"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </a>

      <a
        href={links.websiteUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={links.websiteLabel}
        aria-label={links.websiteLabel}
        className={btnCls}
      >
        <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </a>
    </div>
  );
}
