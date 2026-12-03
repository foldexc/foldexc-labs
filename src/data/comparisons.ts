export type CompareCategory =
  | 'DEX & Aggregators'
  | 'Analytics & Screeners'
  | 'Perps & Trading Terminals';

export interface CompareStatRow {
  label: string;
  value: string;
}

export interface SideBySideRow {
  feature: string;
  foldexc: string;
  competitor: string;
  winner?: 'foldexc' | 'competitor' | 'tie';
}

export interface SideBySideGroup {
  title: string;
  rows: SideBySideRow[];
}

export interface TradeOffItem {
  num: string;
  title: string;
  competitorBest: string;
  foldexcBest: string;
}

export interface CompareFaq {
  q: string;
  a: string;
}

export interface CompareSource {
  label: string;
  url: string;
}

export interface ComparisonProfile {
  slug: string;
  competitor: string;
  domain: string;
  category: CompareCategory;
  tagline: string;
  shortAnswer: string;
  competitorStats: CompareStatRow[];
  chooseCompetitorIf: string[];
  chooseFoldexcIf: string[];
  sideBySideGroups: SideBySideGroup[];
  tradeOffs: TradeOffItem[];
  usingTogether: {
    summary: string;
    steps: Array<{ title: string; detail: string }>;
  };
  faqs: CompareFaq[];
  sources: CompareSource[];
}

export const FOLDEXC_CARD_STATS: CompareStatRow[] = [
  { label: 'Billing', value: 'Prepaid x402 SPL USDC, 0% fee' },
  { label: 'Free start', value: 'Free AI Chat & Public Feeds' },
  { label: 'Agent access', value: 'Native MCP, API & Slash Commands' },
  { label: 'Execution', value: 'Solana Spot, Perps & Predictions' },
];

export const COMPARISONS: ComparisonProfile[] = [
  {
    slug: 'foldexc-vs-jupiter-terminal',
    competitor: 'Jupiter Terminal',
    domain: 'jup.ag',
    category: 'DEX & Aggregators',
    tagline:
      'A full-stack Solana AI terminal, perps desk, and x402 MCP gateway compared with Solana’s flagship swap router and embeddable widget.',
    shortAnswer:
      'Jupiter Terminal is the gold-standard swap widget for embedding SPL token routing inside a dApp. FOLDEXC actually uses Jupiter Ultra under the hood for spot swaps, then adds Drift & Jupiter Perps execution, Solana prediction markets, Tokens.xyz + RugCheck risk audits, and an x402 MCP server so AI agents can research and trade from one workspace.',
    competitorStats: [
      { label: 'Billing', value: 'Free widget; integrator platform fees optional' },
      { label: 'Free start', value: 'Instant swap widget, no API key' },
      { label: 'Agent access', value: 'REST Quote/Swap API, no native MCP' },
      { label: 'Execution', value: 'Solana Spot Swaps & Limit/DCA' },
    ],
    chooseCompetitorIf: [
      'You only need an embeddable swap widget inside your own Solana frontend.',
      'You are building a pure SPL token swap flow without perpetuals or prediction markets.',
      'You do not need an AI Chat terminal, slash commands, or multi-provider MCP routing.',
      'You already manage your own token risk scoring and wallet intelligence separately.',
    ],
    chooseFoldexcIf: [
      'You want Jupiter Ultra spot routing alongside Drift & Jupiter Perps and Solana Prediction Markets in one terminal.',
      'You want Claude Code, Cursor, or Codex to query Solana data and route orders via one MCP gateway.',
      'You need automated pre-trade safety audits (Tokens.xyz + RugCheck) before signing swaps.',
      'You want 81+ pay-per-call Solana & market intelligence endpoints settled in SPL USDC at 0% markup.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Protocol swap markup',
            foldexc: 'Charges 0% protocol markup on every spot swap; users only pay standard Solana network fees and underlying DEX pool fees.',
            competitor: 'Charges 0% core router fee, though third-party dApps embedding the widget may configure an optional integrator fee.',
          },
          {
            feature: 'Data & API billing',
            foldexc: 'Pay-per-call HTTP 402 (x402) billing in SPL USDC, letting agents and traders pay fractions of a cent only for queries used.',
            competitor: 'Rate-limited public endpoints or tiered developer API plans without built-in per-call on-chain micro-settlement.',
          },
          {
            feature: 'Monthly subscription',
            foldexc: 'No monthly subscription or seat fee required; AI Chat, Markets, and Newswire remain free to browse.',
            competitor: 'Completely free to embed as a swap widget with no recurring monthly SaaS commitment.',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'Jupiter Ultra spot routing',
            foldexc: 'Routes spot swaps directly through Jupiter Ultra across Raydium CLMM, Orca Whirlpools, and Meteora DLMM.',
            competitor: 'Built by Jupiter as the flagship reference swap widget with native Ultra routing, limit orders, and DCA.',
          },
          {
            feature: 'Solana perpetuals',
            foldexc: 'Integrates Drift Protocol and Jupiter Perps in the same terminal with live orderbooks, funding rates, and TP/SL management.',
            competitor: 'Focused exclusively on spot swaps inside the Terminal widget; perpetuals live on a separate Jupiter web app.',
          },
          {
            feature: 'Prediction markets',
            foldexc: 'Includes a dedicated /predictions board aggregating Drift BET, Jupiter Predict, and Triad Markets settled in SPL USDC.',
            competitor: 'Does not include event-based prediction market orderbooks or binary outcome contracts.',
          },
          {
            feature: 'Newswire & AI research',
            foldexc: 'Pairs a 24/7 macro and Solana Newswire with an AI intelligence chat that cites live on-chain data.',
            competitor: 'Designed as a focused swap execution widget with no news feed or AI research assistant.',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'Native MCP server',
            foldexc: 'Ships npx -y mcp-remote https://foldexc.xyz/api/mcp so Claude Code, Cursor, Codex, and OpenCode can query 81+ Solana endpoints from one gateway.',
            competitor: 'Provides REST APIs and a React widget for frontends, but does not offer a hosted MCP server for coding agents.',
          },
          {
            feature: 'Slash commands',
            foldexc: 'Supports /wallet, /whales, /screen, /token, and /perps inside AI Chat for rapid due diligence before executing.',
            competitor: 'Purely a graphical swap UI with no conversational command interface.',
          },
          {
            feature: 'Embeddable dApp widget',
            foldexc: 'Operates as a full multi-workspace web terminal and API gateway rather than a lightweight drop-in widget.',
            competitor: 'Drop-in React and script widget engineered to embed inside any third-party Solana dApp in minutes.',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'Pre-trade safety guard',
            foldexc: 'Computes a 0–100 Guard score using Tokens.xyz and RugCheck to check mint/freeze authority and top-holder concentration.',
            competitor: 'Relies on Jupiter strict-list verification and basic warning badges for unverified SPL tokens.',
          },
          {
            feature: 'Jito MEV protection',
            foldexc: 'Submits spot swaps and Smart Fill orders with automatic slippage guards and Jito bundle MEV protection.',
            competitor: 'Supports dynamic priority fees and Jito MEV protection out of the box.',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: 'Embeddable widget vs full-stack terminal',
        competitorBest: 'Jupiter Terminal drops into any third-party React site in minutes as a lightweight swap modal.',
        foldexcBest: 'FOLDEXC gives traders and agents a complete multi-pane workstation covering spot, perps, predictions, and news.',
      },
      {
        num: '02',
        title: 'Swap-only vs cross-market execution',
        competitorBest: 'Laser-focused on SPL token spot swaps, DCA, and limit orders.',
        foldexcBest: 'Combines Jupiter spot swaps with Drift Protocol perps, Jupiter Perps, and Solana binary prediction markets.',
      },
      {
        num: '03',
        title: 'REST endpoints vs MCP agent routing',
        competitorBest: 'Exposes clean REST quote and swap transaction endpoints for deterministic bots.',
        foldexcBest: 'Packages Jupiter, Drift, Helius, Pyth, and Tokens.xyz behind one x402 MCP server for autonomous AI agents.',
      },
      {
        num: '04',
        title: 'Strict list vs pre-trade safety scoring',
        competitorBest: 'Relies on community token tags and strict-list badges.',
        foldexcBest: 'Computes a live 0–100 Guard score checking mint/freeze authority, LP lock, and top-holder concentration.',
      },
      {
        num: '05',
        title: 'Standalone UI vs AI-assisted workflows',
        competitorBest: 'Zero AI overhead when a user already knows the exact mint and size.',
        foldexcBest: 'Slash commands (/token, /whales, /screen) let you audit a token and execute in one thread.',
      },
    ],
    usingTogether: {
      summary:
        'FOLDEXC does not compete with Jupiter liquidity — it routes spot swaps directly through Jupiter Ultra while wrapping it in perps, predictions, safety guards, and MCP billing.',
      steps: [
        { title: '1. Audit via Tokens.xyz & RugCheck', detail: 'Run /token or inspect the Guard score inside FOLDEXC before committing capital.' },
        { title: '2. Execute via Jupiter Ultra', detail: 'FOLDEXC requests the optimal split route across Raydium, Orca, and Meteora with 0% markup.' },
        { title: '3. Hedge on Drift or Jupiter Perps', detail: 'Open a hedged SOL-PERP or JUP-PERP leg in the same terminal without switching tabs.' },
      ],
    },
    faqs: [
      { q: 'Does FOLDEXC use Jupiter under the hood for spot swaps?', a: 'Yes. Spot swaps in FOLDEXC route through Jupiter Ultra across Raydium CLMM, Orca Whirlpools, and Meteora DLMM with 0% protocol markup.' },
      { q: 'When should I use Jupiter Terminal instead of FOLDEXC?', a: 'Use Jupiter Terminal if you are a dApp developer embedding a swap widget inside your own website. Use FOLDEXC when you want a full trading terminal or an MCP gateway for AI agents.' },
      { q: 'Does FOLDEXC charge extra fees on top of Jupiter quotes?', a: 'No. FOLDEXC adds 0% protocol markup on spot swaps and settles x402 API calls at direct upstream provider rates in SPL USDC.' },
      { q: 'Can AI agents execute or simulate Jupiter quotes via FOLDEXC?', a: 'Yes. Connect Claude Code, Cursor, or OpenCode via npx -y mcp-remote https://foldexc.xyz/api/mcp to query quotes and market data.' },
      { q: 'Are Drift Perps and Prediction Markets included in Jupiter Terminal?', a: 'No. The embeddable Jupiter Terminal focuses on spot swaps, whereas FOLDEXC integrates Drift Protocol perps, Jupiter Perps, and Solana prediction markets in one app.' },
      { q: 'Is FOLDEXC custodial?', a: 'No. All trades are signed directly by your connected Phantom, Solflare, or Privy Solana wallet.' },
    ],
    sources: [
      { label: 'Jupiter Station Documentation', url: 'https://station.jup.ag/docs' },
      { label: 'Jupiter Terminal Repository', url: 'https://github.com/jup-ag/terminal' },
      { label: 'FOLDEXC x402 MCP Gateway', url: 'https://docs.foldexc.xyz' },
    ],
  },
  {
    slug: 'foldexc-vs-birdeye',
    competitor: 'Birdeye',
    domain: 'birdeye.so',
    category: 'Analytics & Screeners',
    tagline:
      'Pay-per-call x402 SPL USDC intelligence and live execution compared with Birdeye’s subscription analytics dashboard and tiered API.',
    shortAnswer:
      'Birdeye is a comprehensive token analytics platform with rich historical charts and wallet PnL, gated behind monthly SaaS plans ($99–$199+/mo) for power APIs. FOLDEXC lets you call Birdeye, Helius, Pyth, and Tokens.xyz endpoints per call in SPL USDC with 0% markup — and execute trades directly in the same interface.',
    competitorStats: [
      { label: 'Billing', value: 'Monthly SaaS tiers ($99–$199+/mo)' },
      { label: 'Free start', value: 'Limited free tier; strict CU caps' },
      { label: 'Agent access', value: 'REST API key required; no MCP' },
      { label: 'Execution', value: 'Analytics-first; external swap links' },
    ],
    chooseCompetitorIf: [
      'Your team already pays for a Birdeye Business/Enterprise key with high monthly compute-unit volume.',
      'You want multi-chain EVM + Solana charting in one legacy web dashboard.',
      'You only need read-only wallet PnL leaderboards without perps or prediction markets.',
      'You prefer fixed monthly SaaS invoicing over on-chain SPL USDC micro-settlement.',
    ],
    chooseFoldexcIf: [
      'You want Birdeye, Helius, and Tokens.xyz data on demand via x402 SPL USDC without a $199/mo commitment.',
      'You want an AI agent (Claude Code, Cursor, Codex) to pull OHLCV & wallet flows via MCP.',
      'You want to act immediately on token signals with Jupiter swaps, Drift Perps, and Jito MEV protection.',
      'You want 100% Solana-native speed and pre-trade RugCheck risk scoring built in.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Pricing model',
            foldexc: 'Pay-per-call x402 settlement in SPL USDC ($0.0004–$0.002 per query) with zero recurring fixed commitment.',
            competitor: 'Tiered monthly SaaS subscriptions ($99–$199+/mo) required to unlock higher compute-unit quotas and pro APIs.',
          },
          {
            feature: 'Minimum monthly spend',
            foldexc: 'Zero monthly minimum; prepaid SPL USDC balances never expire and unused funds stay in your control.',
            competitor: 'Recurring monthly billing cycle for Business and Enterprise data API tiers.',
          },
          {
            feature: 'Protocol markup',
            foldexc: 'Passes through direct upstream provider rates with 0% protocol markup.',
            competitor: 'Bundled compute-unit pricing managed through Birdeye’s SaaS billing dashboard.',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'Token OHLCV & analytics',
            foldexc: 'Aggregates Birdeye OHLCV alongside Tokens.xyz metadata and Helius DAS holder telemetry in one response.',
            competitor: 'Offers deep native OHLCV charts, trader PnL leaderboards, and historical token analytics.',
          },
          {
            feature: 'In-app perps & predictions',
            foldexc: 'Executes Drift Protocol perps, Jupiter Perps, and Solana prediction markets directly in the same app.',
            competitor: 'Built primarily as a read-only analytics dashboard that links out to external DEXs for trading.',
          },
          {
            feature: 'Multi-chain coverage',
            foldexc: '100% dedicated to Solana L1 speed, SPL tokens, and Solana-native protocols.',
            competitor: 'Indexes Solana alongside major EVM networks such as Ethereum, Base, and Arbitrum.',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'Zero-key MCP onboarding',
            foldexc: 'Agents authenticate and settle per call via npx -y mcp-remote https://foldexc.xyz/api/mcp using a Solana wallet without manual API key provisioning.',
            competitor: 'Requires creating an account, managing dashboard API keys, and staying within monthly CU caps.',
          },
          {
            feature: 'AI Chat & slash commands',
            foldexc: 'Includes /wallet, /whales, /token, and /screen commands to turn raw Birdeye and Helius data into actionable summaries.',
            competitor: 'Traditional web dashboard and REST endpoints without a built-in AI command workspace.',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'Direct Jito MEV execution',
            foldexc: 'Routes swaps immediately through Jupiter Ultra with Jito bundle protection right after auditing a token.',
            competitor: 'Focuses on market data and security metrics; trade execution relies on external swap widgets.',
          },
          {
            feature: 'Pre-trade safety guard',
            foldexc: 'Combines RugCheck mint/freeze authority checks with Tokens.xyz 0–100 risk scoring before order submission.',
            competitor: 'Displays token security flags, top-holder percentages, and liquidity metrics inside token pages.',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: 'Pay-per-call USDC vs monthly SaaS tiers',
        competitorBest: 'Predictable flat monthly billing if your backend hammers millions of compute units daily.',
        foldexcBest: 'Zero fixed cost: pay $0.0018 in SPL USDC only when your agent or workflow actually queries Birdeye.',
      },
      {
        num: '02',
        title: 'Research-only vs research + execution',
        competitorBest: 'Rich historical trader leaderboards and multi-chain token views.',
        foldexcBest: 'Research a token with AI, verify RugCheck, and open a spot swap or Drift perp in the same window.',
      },
      {
        num: '03',
        title: 'API key provisioning vs x402 MCP',
        competitorBest: 'Traditional REST API keys with dashboard quota management.',
        foldexcBest: 'Autonomous agents settle each HTTP 402 request directly on Solana without human sign-up.',
      },
      {
        num: '04',
        title: 'Multi-chain breadth vs Solana depth',
        competitorBest: 'Covers Ethereum, Base, Arbitrum, and Sui alongside Solana.',
        foldexcBest: '100% dedicated to Solana: Drift, Jupiter, Pyth, Helius, Jito, and Tokens.xyz.',
      },
      {
        num: '05',
        title: 'Single-vendor data vs multi-oracle routing',
        competitorBest: 'Unified Birdeye schema across tokens.',
        foldexcBest: 'Cross-checks Birdeye against Pyth Hermes, Helius DAS, and Tokens.xyz automatically.',
      },
    ],
    usingTogether: {
      summary:
        'FOLDEXC routes Birdeye endpoints directly inside its x402 catalog — letting you consume Birdeye data per call without paying for a monthly subscription.',
      steps: [
        { title: '1. Query Birdeye per call', detail: 'Call birdeye.wallet.pnl via FOLDEXC MCP and settle ~$0.0018 in SPL USDC.' },
        { title: '2. Enrich with Helius & Tokens.xyz', detail: 'Combine Birdeye OHLCV with Tokens.xyz 0–100 risk metadata in one AI Chat turn.' },
        { title: '3. Execute with Jito protection', detail: 'Route the resulting trade through Jupiter Ultra or Drift Protocol with zero tab switching.' },
      ],
    },
    faqs: [
      { q: 'Do I need a $199/mo Birdeye subscription to use Birdeye data in FOLDEXC?', a: 'No. FOLDEXC exposes Birdeye endpoints via x402 pay-per-call in SPL USDC at 0% markup.' },
      { q: 'Can I still use Birdeye’s web app alongside FOLDEXC?', a: 'Yes, many traders browse Birdeye charts and execute perps, predictions, or AI-assisted audits in FOLDEXC.' },
      { q: 'Does FOLDEXC support AI coding agents like Claude Code and Cursor?', a: 'Yes, via npx -y mcp-remote https://foldexc.xyz/api/mcp.' },
      { q: 'Which chains does FOLDEXC support?', a: 'FOLDEXC is 100% Solana-native, whereas Birdeye also indexes EVM chains.' },
      { q: 'How fast is x402 settlement?', a: 'Settlement happens on Solana in ~400ms slots using SPL USDC.' },
      { q: 'Is there any markup on Birdeye API calls?', a: 'No. FOLDEXC charges 0% protocol markup on top of upstream provider rates.' },
    ],
    sources: [
      { label: 'Birdeye Data Services', url: 'https://docs.birdeye.so' },
      { label: 'FOLDEXC x402 Catalog', url: 'https://docs.foldexc.xyz' },
    ],
  },
  {
    slug: 'foldexc-vs-axiom',
    competitor: 'Axiom',
    domain: 'axiom.trade',
    category: 'Perps & Trading Terminals',
    tagline:
      'An open Solana AI & MCP terminal compared with Axiom’s closed browser-based memecoin and trading web app.',
    shortAnswer:
      'Axiom is a fast browser trading terminal built for manual memecoin and perps traders. FOLDEXC matches Solana execution speed via Jupiter Ultra, Drift, and Jito bundles while adding an open AI Chat workspace, 81+ x402 MCP endpoints for coding agents, and integrated Solana prediction markets.',
    competitorStats: [
      { label: 'Billing', value: 'Trading fee / referral structure' },
      { label: 'Free start', value: 'Browser sign-in required' },
      { label: 'Agent access', value: 'Closed web UI; no MCP or public API' },
      { label: 'Execution', value: 'Browser memecoins & perps' },
    ],
    chooseCompetitorIf: [
      'You strictly trade manually in a browser and rely on Axiom’s custom Twitter/pulse feed layout.',
      'You do not use AI coding agents (Claude Code, Cursor, Codex) or programmatic MCP tools.',
      'You do not need Solana prediction markets (Drift BET, Triad) or Tokens.xyz risk APIs.',
      'You prefer a closed, single-app trading UI without developer extensibility.',
    ],
    chooseFoldexcIf: [
      'You want an open MCP gateway so AI agents can research, audit, and route Solana trades.',
      'You want 0% protocol markup on spot swaps plus Drift/Jupiter Perps and Prediction Markets.',
      'You want self-custodial Phantom/Solflare/Privy signing without depositing into an opaque custodial hot wallet.',
      'You want slash commands (/wallet, /whales, /screen, /token) and 24/7 Newswire built into your terminal.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Spot swap protocol fee',
            foldexc: 'Routes through Jupiter Ultra with 0% protocol markup on top of underlying Solana DEX pool fees.',
            competitor: 'Charges a platform trading fee per swap alongside referral and points-based fee rebates.',
          },
          {
            feature: 'Developer API & MCP billing',
            foldexc: 'Exposes 81+ endpoints via x402 SPL USDC pay-per-call for autonomous agents and external scripts.',
            competitor: 'Closed browser-based trading terminal with no public developer API or pay-per-call gateway.',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'Solana spot & memecoins',
            foldexc: 'Supports Jupiter Ultra aggregation, Pump.fun bonding curves, Raydium CLMM, Orca, and Meteora DLMM.',
            competitor: 'Optimized for fast manual memecoin sniping, migration tracking, and social pulse feeds in the browser.',
          },
          {
            feature: 'Solana native perps',
            foldexc: 'Unified orderbook and position ledger for Drift Protocol and Jupiter Perps with 1-click Breakeven and TP/SL.',
            competitor: 'Offers integrated perpetuals trading inside its browser terminal for manual traders.',
          },
          {
            feature: 'Prediction markets',
            foldexc: 'Includes a full /predictions workspace powered by Drift BET, Jupiter Predict, and Triad Markets.',
            competitor: 'Focused on fast browser-based spot and perpetuals trading; does not support event-based prediction markets.',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'MCP server for coding agents',
            foldexc: 'Native npx -y mcp-remote https://foldexc.xyz/api/mcp gateway connects Claude Code, Cursor, Codex, and OpenCode to live Solana tools.',
            competitor: 'Closed web application with no official MCP server or programmatic agent integration.',
          },
          {
            feature: 'AI intelligence chat',
            foldexc: 'Built-in /app workspace with /wallet, /whales, /screen, and /token commands for real-time research.',
            competitor: 'Manual browser execution interface without conversational AI routing.',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'Custody model',
            foldexc: '100% non-custodial signing directly through Phantom, Solflare, or Privy without depositing into a hot wallet.',
            competitor: 'Uses in-browser turnkey/session trading wallets funded by the user for rapid one-click execution.',
          },
          {
            feature: 'Pre-trade safety guard',
            foldexc: 'Evaluates Tokens.xyz 0–100 risk scores alongside RugCheck mint/freeze authority before order submission.',
            competitor: 'Provides inline holder-distribution, dev-wallet, and bubble-map indicators on token cards.',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: 'Open MCP platform vs closed web app',
        competitorBest: 'Polished manual browser UX with zero developer setup.',
        foldexcBest: 'Works both as a Warm Paper terminal for humans and an 81+ endpoint MCP gateway for AI agents.',
      },
      {
        num: '02',
        title: '0% markup vs platform swap fees',
        competitorBest: 'Includes referral rewards and points programs.',
        foldexcBest: '0% protocol markup on Jupiter Ultra swaps and transparent SPL USDC x402 pricing.',
      },
      {
        num: '03',
        title: 'Prediction markets & Newswire',
        competitorBest: 'Focused on high-velocity meme launches and social pulse.',
        foldexcBest: 'Includes Drift BET / Triad prediction markets and a 24/7 macro & Solana Newswire.',
      },
      {
        num: '04',
        title: 'AI-driven due diligence',
        competitorBest: 'Manual inspection of holder charts.',
        foldexcBest: 'Run /screen or /token to get an instant Helius + RugCheck + Tokens.xyz audit.',
      },
      {
        num: '05',
        title: 'Self-custody wallet flow',
        competitorBest: 'In-browser generated trading keys for one-click snipes.',
        foldexcBest: 'Direct Phantom, Solflare, and Privy signing with clear Guard limits.',
      },
    ],
    usingTogether: {
      summary:
        'Use FOLDEXC’s AI Workspace and x402 MCP tools to screen wallets, audit mints, and hedge with Drift Perps while keeping execution 100% transparent.',
      steps: [
        { title: '1. Screen tokens via /token', detail: 'Verify mint/freeze authority and top-10 concentration via Tokens.xyz + RugCheck.' },
        { title: '2. Track smart-money flows', detail: 'Use /whales (Helius DAS + Solscan) before entering a meme or ecosystem play.' },
        { title: '3. Route & hedge in /trade', detail: 'Execute spot with Jito protection and manage Drift Perps in the same terminal.' },
      ],
    },
    faqs: [
      { q: 'Does Axiom have an MCP server for AI agents?', a: 'No. Axiom is a closed browser-only trading app, whereas FOLDEXC provides a native MCP gateway for Claude Code, Cursor, Codex, and OpenCode.' },
      { q: 'Does FOLDEXC support Jito MEV protection?', a: 'Yes. Spot swaps and Smart Fill orders in FOLDEXC use Jito bundle protection and Jupiter Ultra routing.' },
      { q: 'Can I trade Solana Prediction Markets on FOLDEXC?', a: 'Yes, FOLDEXC has a dedicated /predictions workspace powered by Drift BET, Jupiter Predict, and Triad.' },
      { q: 'Are my keys safe on FOLDEXC?', a: 'FOLDEXC is non-custodial; transactions are signed by your connected Phantom, Solflare, or Privy wallet.' },
      { q: 'What is the Warm Paper UI?', a: 'FOLDEXC uses a high-contrast Warm Paper editorial palette (#F3EFE6 Light / #161513 Dark) engineered for long trading sessions without eye fatigue.' },
      { q: 'Does FOLDEXC charge platform swap fees?', a: 'No. FOLDEXC adds 0% protocol markup.' },
    ],
    sources: [
      { label: 'Axiom Trade', url: 'https://axiom.trade' },
      { label: 'FOLDEXC Terminal', url: 'https://foldexc.xyz/trade' },
    ],
  },
  {
    slug: 'foldexc-vs-photon',
    competitor: 'Photon',
    domain: 'photon-sol.tinyastro.io',
    category: 'Perps & Trading Terminals',
    tagline:
      'Multi-protocol Solana intelligence, perps, and automated MCP execution compared with Photon’s manual memecoin sniping interface.',
    shortAnswer:
      'Photon is built for manual, high-speed Pump.fun and Raydium memecoin sniping. FOLDEXC goes beyond manual sniping: it unifies multi-protocol Solana routing (Jupiter, Raydium, Orca, Meteora), Tokens.xyz & Helius DAS risk scoring, Drift Perps, Prediction Markets, and autonomous AI agent access.',
    competitorStats: [
      { label: 'Billing', value: '1% per-trade platform fee' },
      { label: 'Free start', value: 'Wallet connect + deposit required' },
      { label: 'Agent access', value: 'Manual web UI only; no MCP' },
      { label: 'Execution', value: 'Solana memecoin spot sniping' },
    ],
    chooseCompetitorIf: [
      'Your sole workflow is manually clicking 1-second Pump.fun memecoin snipes in a browser.',
      'You do not mind paying a 1% platform fee per buy/sell for Photon’s Memescope layout.',
      'You have no need for Solana Perps, Prediction Markets, or AI agent automation.',
      'You do not require an API or MCP server for programmatic strategies.',
    ],
    chooseFoldexcIf: [
      'You want 0% protocol markup instead of a 1% per-trade sniping fee.',
      'You want deep Tokens.xyz, Helius DAS, and RugCheck audits before buying any SPL token.',
      'You trade Solana Perps (Drift, Jupiter Perps) and Prediction Markets alongside spot tokens.',
      'You want AI agents to monitor whales, audit mints, and route orders via MCP.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Spot swap platform fee',
            foldexc: 'Zero protocol markup on Jupiter Ultra swaps. You pay only the underlying DEX pool fee and Solana network cost.',
            competitor: 'Charges roughly a 1% platform fee on every buy and sell order executed through the Photon terminal.',
            winner: 'foldexc',
          },
          {
            feature: 'API & Agent pricing',
            foldexc: 'Pay-per-call x402 micro-billing in SPL USDC with no monthly subscription or prepaid deposit lock-in.',
            competitor: 'Built strictly as a manual web trading interface with no public MCP server or agent billing layer.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'Multi-DEX Spot Aggregation',
            foldexc: 'Routes across 30+ Solana AMMs and CLOBs via Jupiter Ultra to minimize price impact on both majors and long-tail SPL tokens.',
            competitor: 'Optimized for fast Pump.fun and Raydium memecoin launches inside its Memescope feed.',
            winner: 'foldexc',
          },
          {
            feature: 'Solana Perps & Predictions',
            foldexc: 'Unifies Drift Protocol Perps, Jupiter Perps, Drift BET, and Triad Markets directly inside the same workspace.',
            competitor: 'Focused exclusively on spot memecoin sniping with no perpetual futures or prediction market support.',
            winner: 'foldexc',
          },
          {
            feature: 'Token Intelligence & Holder Graph',
            foldexc: 'Combines Tokens.xyz risk scoring, Helius DAS holder distribution, and RugCheck mint authority audits before entry.',
            competitor: 'Displays quick launchpad pair metrics and basic contract flags tailored for rapid manual scanning.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'MCP Gateway & Slash Commands',
            foldexc: 'Connects Claude Code, Cursor, and Codex via npx -y mcp-remote https://foldexc.xyz/api/mcp alongside built-in /token, /whales, and /screen commands.',
            competitor: 'Manual browser-only execution with no MCP endpoint or programmatic agent tooling.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'Jito MEV & Smart Fill Guard',
            foldexc: 'Applies Smart Fill 0.5% slippage caps and Jito bundle protection automatically on every swap.',
            competitor: 'Exposes granular priority fee and Jito bribe sliders for manual high-speed sniping presets.',
            winner: 'tie',
          },
          {
            feature: 'Pre-trade Safety Score (0–100)',
            foldexc: 'Evaluates mint authority, freeze authority, and top-holder concentration automatically before you sign.',
            competitor: 'Relies on manual inspection of pair badges while prioritizing one-click execution speed.',
            winner: 'foldexc',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: '0% markup vs 1% sniping fee',
        competitorBest: 'Streamlined Memescope discovery for brand-new Pump.fun launches.',
        foldexcBest: '0% protocol markup on every Jupiter Ultra swap — saving 100bps per leg.',
      },
      {
        num: '02',
        title: 'Manual clicking vs AI agent execution',
        competitorBest: 'Fast keyboard/mouse presets for manual traders.',
        foldexcBest: 'Agents and humans share one MCP router with /screen, /token, and Smart Fill.',
      },
      {
        num: '03',
        title: 'Memecoins-only vs full Solana stack',
        competitorBest: 'Focused strictly on new SPL pairs.',
        foldexcBest: 'Covers Spot, Drift Perps, Jupiter Perps, Prediction Markets, and 24/7 Newswire.',
      },
      {
        num: '04',
        title: 'Safety Guard vs unguarded snipes',
        competitorBest: 'Minimal friction when aping unverified contracts.',
        foldexcBest: 'Pre-trade RugCheck & Tokens.xyz score flags freeze/mint authority before you sign.',
      },
      {
        num: '05',
        title: 'Wallet custody',
        competitorBest: 'Requires funding a Photon-generated trading wallet.',
        foldexcBest: 'Works directly with your Phantom, Solflare, or Privy wallet.',
      },
    ],
    usingTogether: {
      summary:
        'Screen new launches with FOLDEXC’s Tokens.xyz and Helius DAS tools before risking capital, and execute multi-hop Solana swaps at 0% markup.',
      steps: [
        { title: '1. Audit any SPL mint', detail: 'Paste any Pump.fun or Raydium mint into FOLDEXC /trade or /token for an instant 0–100 safety score.' },
        { title: '2. Execute with Smart Fill', detail: 'Use Smart Fill (0.5% max slippage + Jito MEV protection) at 0% protocol fee.' },
        { title: '3. Track portfolio & PnL', detail: 'Monitor balances, open orders, and Drift Perps from one unified ledger.' },
      ],
    },
    faqs: [
      { q: 'Why is FOLDEXC cheaper than Photon for spot swaps?', a: 'FOLDEXC charges 0% protocol markup on Jupiter Ultra swaps, whereas Photon charges a ~1% platform fee per trade.' },
      { q: 'Can FOLDEXC scan Pump.fun and Raydium tokens?', a: 'Yes. Paste any SPL mint address into /trade search or /token in AI Chat for live price, liquidity, and RugCheck audit.' },
      { q: 'Does FOLDEXC support Jito MEV tips?', a: 'Yes, FOLDEXC routes through Jupiter Ultra with Jito bundle protection.' },
      { q: 'Can I trade perpetuals on Photon?', a: 'No, Photon focuses on spot memecoins. FOLDEXC integrates Drift Protocol and Jupiter Perps.' },
      { q: 'Does FOLDEXC work with Claude Code or Cursor?', a: 'Yes, via npx -y mcp-remote https://foldexc.xyz/api/mcp.' },
      { q: 'Do I have to deposit into a separate custodial wallet?', a: 'No, FOLDEXC connects directly to Phantom, Solflare, or Privy.' },
    ],
    sources: [
      { label: 'Photon Sol Documentation', url: 'https://photon-sol.tinyastro.io' },
      { label: 'FOLDEXC DEX Routing', url: 'https://foldexc.xyz/routing' },
    ],
  },
  {
    slug: 'foldexc-vs-drift',
    competitor: 'Drift Protocol',
    domain: 'drift.trade',
    category: 'Perps & Trading Terminals',
    tagline:
      'Unified access to Drift Perps, Drift BET, Jupiter, Pyth, and AI agents compared with using the standalone Drift web app.',
    shortAnswer:
      'Drift Protocol is Solana’s premier decentralized perpetuals and prediction exchange. FOLDEXC integrates Drift Perps and Drift BET directly — then layers Jupiter spot aggregation, Triad predictions, Tokens.xyz intelligence, and an x402 MCP server so you never have to juggle multiple tabs or write custom SDK glue.',
    competitorStats: [
      { label: 'Billing', value: 'Drift maker/taker fees + Solana gas' },
      { label: 'Free start', value: 'Connect Solana wallet + deposit margin' },
      { label: 'Agent access', value: 'Python/TS Drift SDK; no hosted MCP' },
      { label: 'Execution', value: 'Drift Perps, Spot & Drift BET' },
    ],
    chooseCompetitorIf: [
      'You are managing complex Drift subaccounts, insurance fund staking, or SuperStakeSOL vaults.',
      'You already run custom Python/TypeScript bots directly against the Drift SDK.',
      'You do not need Jupiter Perps, Triad Markets, or an AI Chat workspace.',
      'You only trade Drift-listed markets.',
    ],
    chooseFoldexcIf: [
      'You want Drift Perps + Jupiter Perps + Jupiter Spot + Drift BET + Triad in one workspace.',
      'You want an AI agent to monitor Drift 1h funding rates and open interest via MCP.',
      'You want 24/7 Newswire, Pyth oracle spreads, and /whales intelligence right beside your order ticket.',
      'You want one consistent Warm Paper terminal across spot, perps, and predictions.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Extra FOLDEXC markup on Drift',
            foldexc: 'Zero additional protocol markup. Orders pass through at Drift’s native maker and taker fee schedule.',
            competitor: 'Native Drift Protocol maker/taker fees and standard Solana network priority costs.',
            winner: 'tie',
          },
          {
            feature: 'API & Agent data access',
            foldexc: 'Query Drift funding rates, open interest, and mark prices per call via x402 SPL USDC without running an RPC.',
            competitor: 'Requires self-hosting Solana RPC nodes and maintaining custom Python or TypeScript Drift SDK scripts.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'Drift Perps (SOL, JUP, JTO, PYTH, WIF)',
            foldexc: 'Integrated directly inside /trade and /perps alongside unified portfolio and unrealized PnL tracking.',
            competitor: 'Native exchange interface with complete access to every Drift perpetual market and order type.',
            winner: 'tie',
          },
          {
            feature: 'Jupiter Perps & Spot Aggregation',
            foldexc: 'Compare Drift Perps against Jupiter Perps and execute Jupiter Ultra spot swaps in the exact same terminal.',
            competitor: 'Scoped strictly to Drift Protocol markets without cross-venue Jupiter Perps or spot aggregation.',
            winner: 'foldexc',
          },
          {
            feature: 'Prediction Markets (Drift BET + Triad)',
            foldexc: 'Aggregates Drift BET, Jupiter Predict, and Triad Markets under one unified /predictions board.',
            competitor: 'Supports Drift BET contracts natively without Triad or Jupiter Predict market aggregation.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'Hosted MCP Server (npx -y mcp-remote https://foldexc.xyz/api/mcp)',
            foldexc: 'Instant MCP connection for Claude Code, Cursor, and Codex with zero local SDK or key-management boilerplate.',
            competitor: 'No hosted MCP server; algorithmic access relies on custom-built Drift SDK bots.',
            winner: 'foldexc',
          },
          {
            feature: 'Subaccount & Vault Management',
            foldexc: 'Standard self-custodial wallet margin tailored for fast unified spot, perp, and prediction execution.',
            competitor: 'Full native support for Drift subaccounts, insurance fund staking, lending, and SuperStakeSOL vaults.',
            winner: 'competitor',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'TP / SL & Breakeven Controls',
            foldexc: 'Includes 1-click Breakeven, Flatten, and unified TP/SL order management right beside the chart.',
            competitor: 'Offers the full native suite of Drift limit, trigger, reduce-only, and isolated margin controls.',
            winner: 'tie',
          },
          {
            feature: 'AI News & Catalyst Context',
            foldexc: 'Overlays live 24/7 Newswire catalyst markers directly on perp charts with /perps AI synthesis.',
            competitor: 'Clean exchange-only price chart without embedded AI news or cross-protocol whale analysis.',
            winner: 'foldexc',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: 'Single protocol vs aggregated Solana stack',
        competitorBest: 'Deepest native controls for Drift lending, borrowing, and insurance vaults.',
        foldexcBest: 'Combines Drift Perps with Jupiter Perps, Jupiter Ultra Spot, Triad, and Pyth in one UI.',
      },
      {
        num: '02',
        title: 'Self-hosted SDK vs hosted x402 MCP',
        competitorBest: 'Full low-level control for algorithmic market makers running custom RPCs.',
        foldexcBest: 'AI agents query Drift funding, OI, and orderbooks immediately with zero RPC setup.',
      },
      {
        num: '03',
        title: 'Cross-venue funding comparison',
        competitorBest: 'Shows Drift funding rates only.',
        foldexcBest: 'Compares Drift Protocol and Jupiter Perps side by side on /perps and in AI Chat.',
      },
      {
        num: '04',
        title: 'Prediction market breadth',
        competitorBest: 'Hosts Drift BET contracts.',
        foldexcBest: 'Aggregates Drift BET, Jupiter Predict, and Triad Markets under one /predictions board.',
      },
      {
        num: '05',
        title: 'Embedded intelligence',
        competitorBest: 'Pure exchange interface.',
        foldexcBest: 'Pairs every perp chart with live Newswire catalysts and /perps AI analysis.',
      },
    ],
    usingTogether: {
      summary:
        'FOLDEXC is built on top of Drift Protocol’s Solana-native liquidity — giving traders and AI agents a unified front door to Drift Perps and Drift BET.',
      steps: [
        { title: '1. Compare funding via /perps', detail: 'Check 1h funding and open interest across Drift and Jupiter Perps.' },
        { title: '2. Ask AI for catalyst context', detail: 'Click any news marker on the chart or run /perps in AI Chat before sizing up.' },
        { title: '3. Manage TP/SL & Breakeven', detail: 'Monitor unrealized PnL, ROI%, and 1-click Breakeven in the FOLDEXC ledger.' },
      ],
    },
    faqs: [
      { q: 'Does FOLDEXC replace Drift Protocol?', a: 'No — FOLDEXC aggregates Drift Protocol perps and Drift BET alongside Jupiter Perps, Jupiter Spot, and Triad.' },
      { q: 'Are Drift funding rates live in FOLDEXC?', a: 'Yes, /api/solana/perps and /perps stream live Drift & Jupiter Perps mark prices, funding rates, and open interest.' },
      { q: 'Can I still use Drift’s native UI for lending vaults?', a: 'Yes, your self-custodial Solana wallet works seamlessly across both.' },
      { q: 'Does FOLDEXC charge extra fees on Drift markets?', a: 'No, FOLDEXC adds 0% additional protocol markup.' },
      { q: 'Can AI agents read Drift markets through FOLDEXC?', a: 'Yes, via drift.perps.funding and drift.markets.stats in the x402 MCP catalog.' },
      { q: 'What oracle powers mark pricing?', a: 'Pyth Network pull oracles verify mark and liquidation prices.' },
    ],
    sources: [
      { label: 'Drift Protocol Docs', url: 'https://docs.drift.trade' },
      { label: 'FOLDEXC Solana Perps', url: 'https://foldexc.xyz/perps' },
    ],
  },
  {
    slug: 'foldexc-vs-dexscreener',
    competitor: 'DexScreener',
    domain: 'dexscreener.com',
    category: 'Analytics & Screeners',
    tagline:
      'Deep Tokens.xyz + Helius on-chain intelligence with instant execution compared with DexScreener’s read-only price charts and pair tables.',
    shortAnswer:
      'DexScreener is the fastest way to eyeball live DEX pair charts across dozens of blockchains. FOLDEXC goes from discovery to execution in one place: it pairs Tokens.xyz risk scoring, Helius DAS whale tracking, and RugCheck audits with instant Jupiter Ultra swaps, Drift Perps, and AI Chat.',
    competitorStats: [
      { label: 'Billing', value: 'Free charts; paid token boosts' },
      { label: 'Free start', value: 'Instant web access, no sign-in' },
      { label: 'Agent access', value: 'Basic public rate-limited API; no MCP' },
      { label: 'Execution', value: 'Read-only charts (links out to DEXs)' },
    ],
    chooseCompetitorIf: [
      'You want a quick multi-chain pair screener spanning Base, Ethereum, BSC, and Solana.',
      'You only want to watch candlestick charts without placing trades or running AI audits.',
      'You track paid DexScreener token boosts and banner listings.',
      'You do not need an MCP server or slash commands.',
    ],
    chooseFoldexcIf: [
      'You want to go straight from screening a Solana token to executing a Jito-protected swap or perp.',
      'You need Tokens.xyz 0–100 risk scores, mint/freeze authority checks, and Helius DAS holder data.',
      'You want an AI analyst (/token, /whales, /news) to summarize why a token is moving.',
      'You want Claude Code or Cursor to query live Solana market data via MCP.',
    ],
    sideBySideGroups: [
      {
        title: 'Billing & Fees',
        rows: [
          {
            feature: 'Web terminal access',
            foldexc: 'Free access to /markets, /explore, /news, and AI Chat; swaps carry 0% FOLDEXC protocol markup.',
            competitor: 'Free pair charts and multi-chain screener tables supported by paid token boosts and banner ads.',
            winner: 'tie',
          },
          {
            feature: 'Agent & Pro API access',
            foldexc: 'Production x402 MCP gateway billed per call in SPL USDC with predictable upstream rates.',
            competitor: 'Public rate-limited JSON REST endpoints for basic pair lookups with no hosted MCP server.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Solana Capabilities',
        rows: [
          {
            feature: 'In-app Swap, Perps & Predictions',
            foldexc: 'Execute Jupiter Ultra spot swaps, Drift/Jupiter Perps, and prediction markets directly from the chart.',
            competitor: 'Read-only charting and pair discovery interface that links out to external DEX websites to trade.',
            winner: 'foldexc',
          },
          {
            feature: 'Tokens.xyz & RugCheck Risk Audit',
            foldexc: 'Combines 0–100 Guard safety scores, mint/freeze authority checks, and Helius DAS holder concentration.',
            competitor: 'Shows basic contract audit badges and liquidity locks alongside pair price history.',
            winner: 'foldexc',
          },
          {
            feature: 'Non-Solana EVM chains',
            foldexc: '100% Solana-native architecture dedicated exclusively to SPL tokens, Pyth feeds, and Solana protocols.',
            competitor: 'Covers 80+ EVM and non-EVM blockchains including Ethereum, Base, Arbitrum, and BSC.',
            winner: 'competitor',
          },
        ],
      },
      {
        title: 'Agent & Developer Access',
        rows: [
          {
            feature: 'MCP Gateway for AI Agents',
            foldexc: 'Exposes 81+ Solana market, whale, and execution endpoints via npx -y mcp-remote https://foldexc.xyz/api/mcp.',
            competitor: 'No MCP server or native tool-calling interface for AI coding and trading agents.',
            winner: 'foldexc',
          },
          {
            feature: 'AI Chat & Slash Commands',
            foldexc: 'Built-in /token, /whales, /screen, and /news commands synthesize live catalysts and on-chain flows.',
            competitor: 'Manual chart and table browsing without conversational AI synthesis.',
            winner: 'foldexc',
          },
        ],
      },
      {
        title: 'Risk & Execution Controls',
        rows: [
          {
            feature: 'Smart Fill & Slippage Guard',
            foldexc: 'Enforces 0.5% slippage caps and Jito MEV bundle protection on every in-app trade.',
            competitor: 'No native order routing, slippage protection, or execution engine.',
            winner: 'foldexc',
          },
          {
            feature: '24/7 Newswire Catalyst Sync',
            foldexc: 'Pins breaking macro and Solana ecosystem catalysts directly onto charts for immediate context.',
            competitor: 'Displays pure price action and trade tape without integrated news attribution.',
            winner: 'foldexc',
          },
        ],
      },
    ],
    tradeOffs: [
      {
        num: '01',
        title: 'Read-only screener vs trade-ready terminal',
        competitorBest: 'Unmatched breadth of multi-chain DEX pair charts at a glance.',
        foldexcBest: 'Lets you inspect the chart, run a safety audit, and execute immediately without leaving the page.',
      },
      {
        num: '02',
        title: 'Superficial badges vs deep SPL audits',
        competitorBest: 'Quick visual pair stats and paid boost indicators.',
        foldexcBest: 'Pulls Tokens.xyz canonical metadata, Helius DAS holders, and RugCheck mint authority.',
      },
      {
        num: '03',
        title: 'Manual browsing vs AI synthesis',
        competitorBest: 'Purely manual filtering and watchlist tabs.',
        foldexcBest: 'Ask AI why SOL or JUP is moving and get Newswire + on-chain flows in seconds.',
      },
      {
        num: '04',
        title: 'Multi-chain vs Solana specialization',
        competitorBest: 'Covers dozens of L1s and L2s.',
        foldexcBest: 'Engineered exclusively for Solana: Jupiter, Drift, Pyth, Helius, Jito, and Tokens.xyz.',
      },
      {
        num: '05',
        title: 'Rate-limited REST vs x402 MCP',
        competitorBest: 'Simple public JSON endpoints for basic price lookups.',
        foldexcBest: 'Production MCP gateway with 81+ endpoints settled per call in SPL USDC.',
      },
    ],
    usingTogether: {
      summary:
        'Spot emerging pairs on DexScreener or FOLDEXC /explore, then use FOLDEXC to run a full Tokens.xyz + RugCheck audit and execute at 0% markup.',
      steps: [
        { title: '1. Paste any SPL mint', detail: 'Drop any contract address from DexScreener into FOLDEXC /trade or /token.' },
        { title: '2. Verify Guard 100/100', detail: 'Confirm Mint/Freeze disabled and top-10 holder concentration before buying.' },
        { title: '3. Route via Jupiter Ultra', detail: 'Execute with Jito MEV protection and 0% protocol markup.' },
      ],
    },
    faqs: [
      { q: 'Can I trade directly on DexScreener?', a: 'DexScreener is primarily a charting and screening site that links out to external DEXs. FOLDEXC executes swaps, perps, and predictions natively.' },
      { q: 'Does FOLDEXC index Pump.fun and Raydium pairs?', a: 'Yes, via Jupiter Ultra, Tokens.xyz, and Helius.' },
      { q: 'How does FOLDEXC check if a token is safe?', a: 'FOLDEXC combines Tokens.xyz 0–100 risk scores with RugCheck mint/freeze authority and Helius holder checks.' },
      { q: 'Is FOLDEXC free to browse?', a: 'Yes, /markets, /explore, /news, and AI Chat are free to browse; x402 SPL USDC applies only to paid API/MCP calls.' },
      { q: 'Does FOLDEXC support EVM chains like Base or Ethereum?', a: 'No, FOLDEXC is 100% Solana-native.' },
      { q: 'Can I export FOLDEXC comparisons for my AI agent?', a: 'Yes, click Copy markdown at the bottom of any /compare page.' },
    ],
    sources: [
      { label: 'DexScreener API Docs', url: 'https://docs.dexscreener.com' },
      { label: 'FOLDEXC Token Explore', url: 'https://foldexc.xyz/explore' },
    ],
  },
];

export function comparisonToMarkdown(p: ComparisonProfile): string {
  const lines: string[] = [
    `# FOLDEXC vs ${p.competitor}`,
    '',
    `> ${p.tagline}`,
    '',
    `Facts last checked: 2 December 2026`,
    '',
    '## At a Glance',
    '',
    '| Metric | FOLDEXC (x402.foldexc.xyz) | ' + p.competitor + ' |',
    '| --- | --- | --- |',
    ...FOLDEXC_CARD_STATS.map(
      (s, i) => `| ${s.label} | ${s.value} | ${p.competitorStats[i]?.value ?? '—'} |`,
    ),
    '',
    '## The Short Answer',
    '',
    p.shortAnswer,
    '',
    `## Choose ${p.competitor} if`,
    ...p.chooseCompetitorIf.map((x) => `- ${x}`),
    '',
    '## Choose FOLDEXC if',
    ...p.chooseFoldexcIf.map((x) => `- ${x}`),
    '',
    '## Side by Side',
    '',
    ...p.sideBySideGroups.flatMap((g) => [
      `### ${g.title}`,
      '| Capability | FOLDEXC | ' + p.competitor + ' |',
      '| --- | --- | --- |',
      ...g.rows.map((r) => `| ${r.feature} | ${r.foldexc} | ${r.competitor} |`),
      '',
    ]),
    '## The Trade-off',
    '',
    ...p.tradeOffs.map(
      (t) =>
        `### ${t.num}. ${t.title}\n- **Where ${p.competitor} does best:** ${t.competitorBest}\n- **Where FOLDEXC is the better choice:** ${t.foldexcBest}\n`,
    ),
    `## Using ${p.competitor} and FOLDEXC together`,
    '',
    p.usingTogether.summary,
    '',
    ...p.usingTogether.steps.map((s) => `- **${s.title}:** ${s.detail}`),
    '',
    '## FAQ',
    '',
    ...p.faqs.flatMap((f) => [`**${f.q}**`, f.a, '']),
    '## Sources',
    ...p.sources.map((s) => `- [${s.label}](${s.url})`),
  ];
  return lines.join('\n');
}
