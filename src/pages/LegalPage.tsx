import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { FoldexcMark } from '../components/FoldexcMark';
import { useTheme } from '../hooks/useTheme';
import { getAppUrl, getDocsUrl, getMarketingUrl } from '../utils/domains';

export interface LegalPageProps {
  mode: 'privacy' | 'terms';
}

interface LegalSection {
  title: string;
  body: string[];
}

const LEGAL_CONTENT: Record<
  'privacy' | 'terms',
  {
    eyebrow: string;
    title: string;
    subtitle: string;
    sections: LegalSection[];
  }
> = {
  privacy: {
    eyebrow: 'LEGAL & PRIVACY',
    title: 'Privacy Policy',
    subtitle: 'How FOLDEXC protects your keys, wallet identity, and local session data.',
    sections: [
      {
        title: '1. Non-Custodial Wallet Architecture',
        body: [
          'FOLDEXC is strictly non-custodial. All Solana transactions, swap authorizations, and x402 payment proofs are constructed in the client and signed locally inside your connected browser wallet (such as Phantom or Solflare).',
          'We never ask for, receive, transmit, or store private keys, mnemonic seed phrases, or custodial account credentials.',
        ],
      },
      {
        title: '2. Information We Process',
        body: [
          'When you connect a wallet, your public Solana address is used solely to query on-chain token balances, verify network state, and display your portfolio holdings inside the terminal.',
          'AI Chat prompts and market queries sent through the FOLDEXC Gateway are processed statelessly to route responses across our 81-endpoint x402 catalog without building behavioral advertising profiles.',
        ],
      },
      {
        title: '3. Local Browser Storage',
        body: [
          'Watchlists, starred tickers, recent asset searches, theme preference (Light or Dark mode), and local chat history are persisted in your browser localStorage so your workspace remains responsive across reloads without third-party tracking cookies.',
        ],
      },
      {
        title: '4. Third-Party Market Feeds',
        body: [
          'The terminal connects directly from your browser to public market WebSocket and metadata endpoints (such as live order books, trade tapes, and token icon CDNs). Standard network metadata such as IP addresses may be processed by those upstream infrastructure providers under their respective policies.',
        ],
      },
    ],
  },
  terms: {
    eyebrow: 'LEGAL & COMPLIANCE',
    title: 'Terms of Use',
    subtitle: 'Terms governing use of the FOLDEXC trading interface, AI desk, and x402 gateway.',
    sections: [
      {
        title: '1. Non-Custodial Interface',
        body: [
          'FOLDEXC provides a web-based research and execution interface for Solana spot liquidity, perpetual markets, and tokenized equities. FOLDEXC does not act as a broker, dealer, custodian, exchange, or fiduciary.',
          'You retain sole control and responsibility over your wallet, private keys, and every signature you approve.',
        ],
      },
      {
        title: '2. Solana Devnet & Mainnet Execution',
        body: [
          'Always verify the active network indicator (Devnet vs. Mainnet), token mint address, slippage parameters, and transaction simulation inside your wallet before signing. On-chain transactions are irreversible once confirmed by the Solana network.',
        ],
      },
      {
        title: '3. x402 API Micropayments',
        body: [
          'Certain intelligence endpoints settle via HTTP 402 Payment Required challenges denominated in USDC. Micropayments are final upon settlement and grant immediate access to the requested market data or AI synthesis payload.',
        ],
      },
      {
        title: '4. Risk & Non-Advisory Disclaimer',
        body: [
          'Digital assets, leveraged perpetual contracts, and tokenized equities carry substantial risk of financial loss. AI Chat outputs, RugCheck safety scores, and Smart Fill Guard indicators are informational tools only and do not constitute financial, legal, or investment advice.',
        ],
      },
    ],
  },
};

export default function LegalPage({ mode }: LegalPageProps) {
  const { theme, toggleTheme } = useTheme();
  const doc = LEGAL_CONTENT[mode];

  useEffect(() => {
    document.title = mode === 'privacy' ? 'Privacy Policy · FOLDEXC' : 'Terms of Use · FOLDEXC';
  }, [mode]);

  return (
    <div className="min-h-screen bg-[#F3EFE6] text-[#181816] dark:bg-[#161513] dark:text-[#F2EFE9]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#DCD6C8] bg-[#F3EFE6]/95 backdrop-blur-sm dark:border-[#2A2926] dark:bg-[#161513]/95">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <a href={getMarketingUrl()} className="flex items-center gap-2">
              <FoldexcMark size={20} />
              <span className="font-semibold tracking-tight">FOLDEXC</span>
            </a>
            <a
              href={getAppUrl('/app')}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DCD6C8] bg-[#EBE6DA] px-3 py-1 text-[12px] font-medium text-[#4A4842] transition-colors hover:border-[#1B4D2E]/40 hover:text-[#181816] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#B8B4AC] dark:hover:text-[#F2EFE9]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Open App
            </a>
          </div>

          <div className="flex items-center gap-4 text-[13px] font-medium text-[#4A4842] dark:text-[#B8B4AC]">
            <Link
              to="/privacy"
              className={`transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9] ${
                mode === 'privacy' ? 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]' : ''
              }`}
            >
              Privacy
            </Link>
            <Link
              to="/terms"
              className={`transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9] ${
                mode === 'terms' ? 'font-semibold text-[#1B4D2E] dark:text-[#4ADE80]' : ''
              }`}
            >
              Terms
            </Link>
            <a
              href={getDocsUrl()}
              className="transition-colors hover:text-[#181816] dark:hover:text-[#F2EFE9]"
            >
              Docs
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-xl border border-[#DCD6C8] bg-[#EBE6DA] p-1.5 text-[#4A4842] transition-colors hover:text-[#181816] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#B8B4AC] dark:hover:text-[#F2EFE9]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Article */}
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1B4D2E] dark:text-[#4ADE80]">
          {doc.eyebrow}
        </div>
        <h1 className="font-editorial mt-2 text-[38px] font-semibold leading-tight tracking-tight sm:text-[44px]">
          {doc.title}
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[#4A4842] dark:text-[#B8B4AC]">
          {doc.subtitle}
        </p>
        <div className="mt-4 inline-flex items-center rounded-full border border-[#DCD6C8] bg-[#EBE6DA] px-3 py-1 text-[12px] text-[#6E6B63] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#9A968E]">
          Last updated: December 1, 2026
        </div>

        <hr className="my-8 border-[#DCD6C8] dark:border-[#2A2926]" />

        <div className="space-y-6">
          {doc.sections.map((sec) => (
            <section
              key={sec.title}
              className="rounded-2xl border border-[#DCD6C8] bg-[#EBE6DA] p-6 dark:border-[#2A2926] dark:bg-[#1E1D1A]"
            >
              <h2 className="font-editorial text-[22px] font-semibold tracking-tight">
                {sec.title}
              </h2>
              <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-[#2D2C28] dark:text-[#D5D1C8]">
                {sec.body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
