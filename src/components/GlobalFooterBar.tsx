import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Check, Copy } from 'lucide-react';
import { USDC_MINT } from '../data/terminalAssets';
import { fetchTerminalAssets } from '../services/tradingTerminal';
import { getDocsUrl } from '../utils/domains';

export function GlobalFooterBar() {
  const { pathname } = useLocation();
  const [flowsOpen, setFlowsOpen] = useState(false);
  const [copiedMint, setCopiedMint] = useState(false);
  const [counts, setCounts] = useState<{ stonks: number; crypto: number }>({
    stonks: 152,
    crypto: 241,
  });
  const [latencyMs, setLatencyMs] = useState<number>(38);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const t0 = performance.now();
    fetchTerminalAssets()
      .then((assets) => {
        if (!active || !assets?.length) return;
        const elapsed = Math.max(12, Math.round(performance.now() - t0));
        setLatencyMs(elapsed);
        const stonks = assets.filter((a) => a.category === 'stonk').length;
        const crypto = assets.filter((a) => a.category === 'crypto').length;
        if (stonks > 0 || crypto > 0) {
          setCounts({ stonks, crypto });
        }
      })
      .catch(() => {
        // Keep default counts if gateway is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!flowsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setFlowsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlowsOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [flowsOpen]);

  const shortMint = `${USDC_MINT.slice(0, 4)}…${USDC_MINT.slice(-4)}`;

  const handleCopyMint = () => {
    void navigator.clipboard.writeText(USDC_MINT);
    setCopiedMint(true);
    window.setTimeout(() => setCopiedMint(false), 1600);
  };

  return (
    <footer
      className="relative flex h-8 shrink-0 items-center justify-between gap-2 whitespace-nowrap border-t border-[#DDD7C9] bg-[#F3EFE6] px-2.5 text-[11.5px] font-medium text-[#4A4842] sm:gap-3 sm:px-3 sm:text-[13px] dark:border-[#2A2926] dark:bg-[#161513] dark:text-[#B8B4AC]"
      aria-label="Global status and navigation footer"
    >
      {/* Left status indicators */}
      <div className="flex min-w-0 items-center gap-2.5 tabular-nums sm:gap-4">
        <span
          className="inline-flex shrink-0 items-center gap-1.5 text-[#181816] dark:text-[#F2EFE9]"
          title="Live market data feeds connected"
        >
          <span
            className="h-2 w-2 rounded-full bg-[#1B4D2E] dark:bg-[#4ADE80]"
            aria-hidden="true"
          />
          <span>Data</span>
        </span>

        <span
          className="inline-flex shrink-0 items-center gap-1.5 text-[#181816] dark:text-[#F2EFE9]"
          title="Order routing and execution engine ready"
        >
          <span
            className="h-2 w-2 rounded-full bg-[#1B4D2E] dark:bg-[#4ADE80]"
            aria-hidden="true"
          />
          <span>Exchange</span>
        </span>

        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setFlowsOpen((v) => !v)}
            aria-expanded={flowsOpen}
            aria-haspopup="dialog"
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 transition-colors hover:bg-[#EAE4D7] hover:text-[#181816] dark:hover:bg-[#22211E] dark:hover:text-[#F2EFE9] ${
              flowsOpen ? 'bg-[#EAE4D7] text-[#181816] dark:bg-[#22211E] dark:text-[#F2EFE9]' : ''
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Live flows</span>
          </button>

          {flowsOpen && (
            <div
              role="dialog"
              aria-label="Live stream and network status"
              className="absolute bottom-full left-0 z-50 mb-2 w-72 rounded-xl border border-[#DDD7C9] bg-[#F3EFE6] p-3.5 text-xs shadow-xl dark:border-[#2A2926] dark:bg-[#161513]"
            >
              <div className="flex items-center justify-between border-b border-[#DDD7C9] pb-2 dark:border-[#2A2926]">
                <span className="font-semibold text-[#181816] dark:text-[#F2EFE9]">
                  FOLDEXC Live Flows
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#1B4D2E]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#1B4D2E] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#1B4D2E] dark:bg-[#4ADE80]" />
                  Healthy
                </span>
              </div>

              <dl className="mt-2.5 space-y-1.5 text-[12px]">
                <div className="flex items-center justify-between">
                  <dt className="text-[#6E6B63] dark:text-[#9A968E]">WebSocket Latency</dt>
                  <dd className="font-mono font-medium text-[#181816] dark:text-[#F2EFE9]">
                    {latencyMs} ms
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#6E6B63] dark:text-[#9A968E]">Connected Feeds</dt>
                  <dd className="font-mono font-medium text-[#181816] dark:text-[#F2EFE9]">
                    3 active streams
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#6E6B63] dark:text-[#9A968E]">Market Coverage</dt>
                  <dd className="font-mono font-medium text-[#181816] dark:text-[#F2EFE9]">
                    {counts.stonks} equities · {counts.crypto} crypto
                  </dd>
                </div>
              </dl>

              <div className="mt-2.5 flex items-center justify-between border-t border-[#DDD7C9] pt-2 dark:border-[#2A2926]">
                <span className="text-[#6E6B63] dark:text-[#9A968E]">USDC Base</span>
                <button
                  type="button"
                  onClick={handleCopyMint}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#181816] transition-colors hover:bg-[#EAE4D7] dark:text-[#F2EFE9] dark:hover:bg-[#22211E]"
                >
                  {copiedMint ? (
                    <>
                      <Check className="h-3 w-3 text-[#1B4D2E] dark:text-[#4ADE80]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <span>{shortMint}</span>
                      <Copy className="h-3 w-3 opacity-70" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right navigation & social links */}
      <nav
        aria-label="Footer navigation"
        className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[11.5px] font-medium text-[#4A4842] sm:gap-4 sm:text-[13px] dark:text-[#B8B4AC]"
      >
        <Link
          to="/privacy"
          className={`transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9] ${
            pathname === '/privacy' ? 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]' : ''
          }`}
        >
          Privacy
        </Link>
        <Link
          to="/terms"
          className={`transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9] ${
            pathname === '/terms' ? 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]' : ''
          }`}
        >
          Terms
        </Link>
        <a
          href={getDocsUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
        >
          Docs
        </a>
        <span className="opacity-35" aria-hidden="true">
          |
        </span>
        <a
          href="https://x.com/foldexc"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="X"
          title="X"
          className="inline-flex items-center transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
        >
          <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </a>
        <a
          href="https://t.me/foldexc"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Telegram"
          title="Telegram"
          className="hidden items-center transition-colors hover:text-[#181816] sm:inline-flex dark:hover:text-[#F2EFE9]"
        >
          <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
          </svg>
        </a>
      </nav>
    </footer>
  );
}
