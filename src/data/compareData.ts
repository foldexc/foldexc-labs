export interface CompareRow {
  feature: string;
  foldexc: string;
  competitor: string;
  winner: 'foldexc' | 'tie' | 'competitor';
}

export interface CompareFaq {
  q: string;
  a: string;
}

export interface CompareProfile {
  slug: string;
  competitor: string;
  tagline: string;
  shortAnswer: string;
  foldexcStats: Array<{ label: string; value: string }>;
  competitorStats: Array<{ label: string; value: string }>;
  rows: CompareRow[];
  faqs: CompareFaq[];
}

export const COMPARE_PROFILES: CompareProfile[] = [
  {
    slug: 'foldexc-vs-jupiter-terminal',
    competitor: 'Jupiter Terminal',
    tagline: 'AI MCP Gateway + Perps + Predictions vs Swap-First DEX UI',
    shortAnswer:
      'Jupiter Terminal excels at pure Solana spot swaps and limit orders. FOLDEXC wraps Jupiter Ultra routing alongside Jupiter Perps, Solana Prediction Markets (Jupiter Predict, Triad), Helius DAS, Tokens.xyz security audits, and an x402 MCP gateway for AI agents — all in one Warm Paper workspace.',
    foldexcStats: [
      { label: 'AI Agent MCP Gateway', value: '12 live MCP tools (x402)' },
      { label: 'Perps Venues', value: 'Jupiter Perps + CoinGecko' },
      { label: 'Prediction Markets', value: 'Jupiter Predict · Triad · CoinGecko' },
      { label: 'Token Security', value: 'Tokens.xyz + RugCheck' },
    ],
    competitorStats: [
      { label: 'AI Agent MCP Gateway', value: 'None (Manual UI)' },
      { label: 'Perps Venues', value: 'Jupiter Perps only' },
      { label: 'Prediction Markets', value: 'Separate portal' },
      { label: 'Token Security', value: 'Basic token list' },
    ],
    rows: [
      { feature: 'Jupiter v6 / Ultra Swap Routing', foldexc: '✓ Built-in', competitor: '✓ Native', winner: 'tie' },
      { feature: 'x402 MCP Server for Claude Code / Cursor', foldexc: '✓ 1-command CLI', competitor: '— Not included', winner: 'foldexc' },
      { feature: 'AI Chat On-Chain Analyst (/app)', foldexc: '✓ Live SPL & Perps AI', competitor: '— None', winner: 'foldexc' },
      { feature: 'Jupiter Perps & Tokenized Stocks Dock', foldexc: '✓ 10-col Positions + TP/SL', competitor: '✓ Perps tab', winner: 'foldexc' },
      { feature: 'Solana Prediction Markets (/predictions)', foldexc: '✓ Built-in with Pyth', competitor: '— Separate', winner: 'foldexc' },
      { feature: '24/7 Real-Time Crypto Newswire (/news)', foldexc: '✓ Integrated + Chart dots', competitor: '— None', winner: 'foldexc' },
    ],
    faqs: [
      {
        q: 'Does FOLDEXC still route spot swaps through Jupiter?',
        a: 'Yes. Every spot swap on /trade and /routing uses Jupiter quote & execution rails with zero extra platform spread.',
      },
      {
        q: 'Why use FOLDEXC instead of opening 5 separate tabs?',
        a: 'FOLDEXC unifies Jupiter swaps, Jupiter Perps, Pyth Oracles, Tokens.xyz verification, and AI agent x402 tooling in one keyboard-first terminal.',
      },
    ],
  },
  {
    slug: 'foldexc-vs-birdeye',
    competitor: 'Birdeye',
    tagline: 'Pay-Per-Call x402 MCP + Execution vs $199/mo Analytics Seat',
    shortAnswer:
      'Birdeye is a strong analytics dashboard, but gating API access behind $199+/mo tiers creates friction for solo quants and AI agents. FOLDEXC provides live Solana token analytics, Tokens.xyz verification, and direct Jupiter/CoinGecko execution with pay-per-call SPL USDC micropayments and 0% markup.',
    foldexcStats: [
      { label: 'Pricing Model', value: '$0/mo · Pay per call (x402)' },
      { label: 'Direct Execution', value: 'Jupiter + CoinGecko' },
      { label: 'AI Agent Integration', value: 'Native MCP SDK & CLI' },
      { label: 'Token Verification', value: 'Tokens.xyz + RugCheck' },
    ],
    competitorStats: [
      { label: 'Pricing Model', value: '$99–$199+/mo subscription' },
      { label: 'Direct Execution', value: 'External DEX links' },
      { label: 'AI Agent Integration', value: 'Manual REST keys' },
      { label: 'Token Verification', value: 'Standard token badges' },
    ],
    rows: [
      { feature: 'Monthly Subscription Required', foldexc: '$0 (SPL USDC per call)', competitor: '$199/mo Pro API', winner: 'foldexc' },
      { feature: 'Solana OHLCV & Candlestick Charts', foldexc: '✓ TradingView Lightweight', competitor: '✓ Native', winner: 'tie' },
      { feature: 'Native Perps Orderbook & TP/SL', foldexc: '✓ Jupiter Perps + CoinGecko', competitor: '— Analytics only', winner: 'foldexc' },
      { feature: 'MCP Server for Autonomous Agents', foldexc: '✓ npx -y mcp-remote https://foldexc.xyz/api/mcp', competitor: '— Not native', winner: 'foldexc' },
      { feature: 'Pre-Trade RugCheck & Mint Guard', foldexc: '✓ 100/100 Safety Gate', competitor: '✓ Security tab', winner: 'tie' },
    ],
    faqs: [
      {
        q: 'Can my AI agent still query Birdeye data through FOLDEXC?',
        a: 'Yes! Birdeye is part of the FOLDEXC x402 MCP catalog — your agent pays fractions of a cent per call in SPL USDC instead of buying a monthly seat.',
      },
    ],
  },
  {
    slug: 'foldexc-vs-axiom',
    competitor: 'Axiom',
    tagline: 'Open Solana-Native AI & Perps Stack vs Closed Memecoin Terminal',
    shortAnswer:
      'Axiom focuses on fast memecoin sniping. FOLDEXC combines Solana DEX discovery (/explore) and Jito MEV-protected swaps with full Jupiter/CoinGecko Perps, Pyth-backed Prediction Markets, and an open x402 MCP gateway that lets Claude Code or Cursor automate your research.',
    foldexcStats: [
      { label: 'Agentic MCP Support', value: 'Full x402 MCP Gateway' },
      { label: 'Solana Perps & TP/SL', value: 'Jupiter Perps + CoinGecko' },
      { label: 'Non-Custodial Signing', value: 'Phantom / Solflare / Privy' },
      { label: 'Prediction Markets', value: 'Jupiter Predict · Triad · CoinGecko' },
    ],
    competitorStats: [
      { label: 'Agentic MCP Support', value: 'Closed web UI' },
      { label: 'Solana Perps & TP/SL', value: 'Basic perp wrapper' },
      { label: 'Non-Custodial Signing', value: 'Custodial session keys' },
      { label: 'Prediction Markets', value: 'None' },
    ],
    rows: [
      { feature: 'Solana DEX & Pump.fun Discovery', foldexc: '✓ /explore + Tokens.xyz', competitor: '✓ Pulse feed', winner: 'tie' },
      { feature: 'Open x402 MCP Protocol for AI Agents', foldexc: '✓ 12 live MCP tools', competitor: '— None', winner: 'foldexc' },
      { feature: 'Browser Extension Wallet Custody', foldexc: '✓ 100% client-side', competitor: 'Server-assisted', winner: 'foldexc' },
      { feature: 'Solana Prediction Markets', foldexc: '✓ /predictions', competitor: '— None', winner: 'foldexc' },
      { feature: 'Integrated AI Analyst (/app)', foldexc: '✓ /wallet, /whales, /perps', competitor: '— None', winner: 'foldexc' },
    ],
    faqs: [
      {
        q: 'Does FOLDEXC support Jito MEV protection for fast swaps?',
        a: 'Yes, /routing and /trade support Jito bundle protection and smart slippage guards.',
      },
    ],
  },
  {
    slug: 'foldexc-vs-photon',
    competitor: 'Photon',
    tagline: 'Full-Stack Solana AI Terminal vs Memecoin Speed Scanner',
    shortAnswer:
      'Photon is built for rapid memecoin launches. FOLDEXC goes beyond token sniping by offering institutional-grade Jupiter Perps & CoinGecko, Pyth oracle telemetry, Tokens.xyz verification, 24/7 news-correlated charts, and an x402 MCP gateway for AI coding agents.',
    foldexcStats: [
      { label: 'Scope', value: 'Perps + DEX + AI + MCP' },
      { label: 'Pre-Trade Safety', value: 'Tokens.xyz + RugCheck' },
      { label: 'Perps & Funding', value: 'SOL, JUP, JTO, PYTH, WIF...' },
      { label: 'Fee Transparency', value: '0% markup on x402 calls' },
    ],
    competitorStats: [
      { label: 'Scope', value: 'Memecoin DEX sniping' },
      { label: 'Pre-Trade Safety', value: 'LP & holder flags' },
      { label: 'Perps & Funding', value: 'None' },
      { label: 'Fee Transparency', value: '1% swap fee' },
    ],
    rows: [
      { feature: 'Solana Perps (Jupiter & CoinGecko)', foldexc: '✓ Up to 50x + TP/SL', competitor: '— None', winner: 'foldexc' },
      { feature: 'Solana DEX & New Pairs Screener', foldexc: '✓ /explore', competitor: '✓ New Pairs', winner: 'tie' },
      { feature: 'AI Agent MCP Gateway (x402)', foldexc: '✓ 12 live MCP tools', competitor: '— None', winner: 'foldexc' },
      { feature: 'News-Correlated Price Charts', foldexc: '✓ News dots on candles', competitor: '— None', winner: 'foldexc' },
      { feature: 'Solana Prediction Markets', foldexc: '✓ /predictions', competitor: '— None', winner: 'foldexc' },
    ],
    faqs: [
      {
        q: 'Can I paste any SPL mint address into FOLDEXC?',
        a: 'Yes. Paste any Solana mint into the global search bar to inspect Tokens.xyz verification, RugCheck safety score, and swap immediately.',
      },
    ],
  },
];
