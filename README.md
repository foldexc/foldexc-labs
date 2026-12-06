# FOLDEXC — AI-Native Solana Financial Super-App & Execution Terminal

> **Superteam Vietnam Hackathon Submission**  
> **AI-powered market intelligence, `pay.sh` MCP / x402 micro-payments, and hybrid Spot + Perps execution in one unified terminal.**

---

## CoinGecko × Superteam Long Tail Hackathon Submission (Built Dec 1–15, 2026)

This repository includes a dedicated, cleanly separated **CoinGecko Analyst API** feature suite (`server/coingeckoService.ts` + `/api/coingecko/*`) built specifically for the **CoinGecko API × Superteam Long Tail Solana Hackathon (Dec 1–15, 2026)**.

### Architecture Separation & Security Boundary
- **Server-Only Key Handling:** `process.env.COINGECKO_API_KEY` is read strictly on the Node/Express/Vercel backend (`server/coingeckoService.ts`) and transmitted via the `x-cg-pro-api-key` header to `https://pro-api.coingecko.com/api/v3`. No CoinGecko key ever enters client bundles or `VITE_*` variables.
- **Isolated Service & Routes:** CoinGecko Analyst logic lives in `server/coingeckoService.ts` with dedicated cached endpoints (`GET /api/coingecko/longtail`, `GET /api/coingecko/stocks`, `GET /api/coingecko/ohlcv`) separate from the base `DexScreener` / `Hyperliquid` / `Drift` terminal services.

### CoinGecko Analyst Integrations Built
1. **Feature A — "Wall Street vs. Trenches" Cross-Asset Prediction Arena (`/predictions` & `GET /api/coingecko/battles`):**
   - Compares Solana tokenized equities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx` via `GET /coins/markets?category=tokenized-stock`) against the Solana top trending long-tail pool basket (`GET /onchain/networks/solana/trending_pools`) with live 24H % spread pricing and persistent `Buy Yes` / `Buy No` execution.
2. **Feature B — "Autonomous x402 Alpha Hunter" Agent (`/chat`, `/skills` `/hunter`, & `POST /api/coingecko/hunter`):**
   - Scans `/onchain/networks/solana/new_pools` & `trending_pools` for anomalous volume/liquidity spikes, autonomously settles an HTTP **`x402` micropayment (`0.005 USDC`)** on the Devnet Sandbox ledger, unlocks deep CoinGecko Onchain OHLCV (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`) + RugCheck audit, and computes a **0–100 Alpha Conviction Score**.
3. **Feature C — "1-Click Long-Tail & Tokenized Stock Basket Builder" (`/trade`, `/explore`, & `POST /api/coingecko/basket`):**
   - Lets users compose 3–5 asset weighted baskets across tokenized equities and Solana long-tail DEX pools, computes real **7D / 30D historical return, annualized volatility & Sharpe estimate** via CoinGecko Analyst `/coins/{id}/market_chart` and `/onchain/networks/solana/pools/{pool}/ohlcv/{tf}`, and executes a single batched Devnet Sandbox order.
4. **Explore Long-Tail Pools, Tokenized Stocks & 5 Live MCP Tools (`/api/mcp`, `/skills`, `/gateway`):**
   - Dedicated `Long-Tail Pools` & `Tokenized Stocks` lenses in `/explore` and `/markets`, sub-500ms cached Onchain OHLCV (`/api/coingecko/ohlcv`), and 5 CoinGecko MCP JSON-RPC 2.0 tools: `coingecko_longtail_megafilter`, `coingecko_tokenized_stocks`, `coingecko_cross_asset_battles`, `coingecko_x402_alpha_hunter`, and `coingecko_custom_basket`.

---

## 1. Overview & Value Proposition

**FOLDEXC** is an **AI-Native Solana Financial Super-App & Execution Terminal** built for traders, researchers, and autonomous agents.

Instead of juggling separate subscriptions, API keys, news aggregators, DEX scanners, and perp terminals, FOLDEXC unifies **79 metered intelligence & market data providers** (`Hyperliquid`, `Jupiter`, `FOLDEXC Wire`, `Arkham`, `Nansen`, `Birdeye`, `Exa`, `DexScreener`, and the `pay.sh` catalog) with **instant Spot & Perps execution** on Solana and Hyperliquid:

- **Zero API Keys, Zero Subscriptions:** Every AI query is routed through an **Auto-Intent Router** and settled per call in **Solana USDC** via **`pay.sh` MCP / x402 micro-payments** with verifiable on-chain-style settlement receipts.
- **Live Market Grounding:** The AI gateway (`server/liveContext.ts`) injects live prices, 24h movers, liquidations, Hyperliquid funding rates, and breaking headlines before answering—eliminating stale or hallucinated numbers.
- **One-Click Execution Handoffs:** Jump directly from an AI brief, breaking news story, or Explore scanner into **Quick Swap** or the 4-zone **Trade Terminal** (`Spot` via Jupiter V1 + `Perps` via Hyperliquid).
- **Judge-Ready Out of the Box:** Pre-funded Demo Wallet (`2,500.00 USDC` + `12.50 SOL`) with seeded `pay.sh` receipt history lets anyone test **Ask AI**, **Quick Swap**, **Spot (Jupiter)**, and **Perps (Hyperliquid)** immediately—while supporting real **Phantom** and **Solflare** wallet connections.

---

## 2. System Architecture

```mermaid
flowchart LR
    U["User / Judge Browser<br/>(Phantom, Solflare, or Demo Wallet)"] --> FE["React + Vite 5-Workspace Terminal<br/>AI Chat · News · Markets · Explore · Trade"]

    FE -->|"REST + SSE /api/*"| GW["Unified Gateway<br/>(server/index.ts & api/[...route].ts)"]

    subgraph Gateway["Express + Vercel Serverless Gateway"]
        GW --> EDGE["Edge CDN Cache<br/>s-maxage=15, stale-while-revalidate=30"]
        GW --> ROUTER["Auto-Intent Router & pay.sh x402 Settlement<br/>(src/services/aiRouter.ts · server/claude.ts)"]
        GW --> CTX["Live Grounding Engine<br/>(server/liveContext.ts · 6s Timeout + Fallbacks)"]
    end

    CTX --> EQN["eqn.news REST<br/>Headlines, Channels, Global Market & Liquidations"]
    CTX --> JUP["Jupiter Tokens / Price / Swap V1<br/>Solana Spot, xStocks & Ondo Tokenized Equities"]
    CTX --> HL["Hyperliquid Info & HIP-3<br/>L2 Order Book, Candles, Funding & xyz:* Perps"]
    CTX --> DEX["DexScreener API<br/>Live Solana DEX Pools & Volume"]
```

---

## 3. Core Modules Breakdown

### 1. AI Chat & Auto-Router (`src/pages/ChatWorkspace.tsx`, `src/services/aiRouter.ts`)
- **Natural-Language & Slash-Command Intelligence:** Supports free-form financial questions alongside explicit slash commands (`/whales`, `/news`, `/audit`, `/price`, `/wallet`, plus vendor pins like `/arkham`, `/nansen`, `/birdeye`, `/exa`).
- **4 High-Impact 1-Click Starter Cards:**
  - *Hyperliquid Perps & Liquidations* — Analyze BTC/ETH/SOL/HYPE funding & top liquidations
  - *Jupiter Pre-Trade Safety* — Scan SOL & NVDAx pre-trade safety via Jupiter Audit
  - *Breaking Binance & TradFi News* — Summarize breaking Binance & TradFi headlines
  - *Solana App & DEX Inflows* — Show top Solana app inflows on Explore
- **Transparent `pay.sh` x402 Settlement:** Every call displays the routed provider, latency, USDC micro-fee, and receipt ID in both the chat transcript and the top-bar `WalletPopover`.

### 2. 24/7 Newswire (`src/pages/NewsWorkspace.tsx`)
- **Multi-Channel Crypto & TradFi Wire:** Streams normalized headlines across `eqn.news` channels (`main`, `tradfi`, `binance`, `korea`, `tier2`, `tier3`, etc.) with per-channel activity counts.
- **In-App Article Reader & AI Summaries:** Click any headline for the full story, quoted tweet context, and live asset pills.
- **1-Click Handoffs:** Every story includes direct **Ask AI** and **Trade** actions that pre-fill the AI Chat or open the relevant ticker in the Trade Terminal.

### 3. Institutional Market Matrix (`src/pages/MarketsWorkspace.tsx`)
- **Market-Cap Treemap Heatmap:** Interactive treemap (`MarketCapMatrix`) visualizing crypto and tokenized RWA performance.
- **Sentiment & Derivatives Telemetry:** Live **Fear & Greed Index** gauge with 31-day history, **24h Liquidations Leaderboard** (`1h` / `4h` / `24h` windows + 30-day history), and exchange volume breakdown.
- **Unified Top Movers:** Filterable table across native crypto, stablecoins, derivatives, and tokenized RWAs.

### 4. App Flow & Discovery Radar (`src/pages/ExploreWorkspace.tsx`)
- **4 Discovery Lenses:**
  - **Tokens:** Live Solana DEX pools from DexScreener with volume, liquidity, and price-change sorting.
  - **Assets:** All terminal-routable crypto and tokenized equity pairs with live Jupiter prices.
  - **Channels:** Real-time `eqn.news` feed directory with daily story counts.
  - **APIs:** Complete **79-provider `pay.sh` + FOLDEXC** catalog with per-call USDC pricing and instant **Ask AI** launch.
- **Market Flow & App Attribution:** Tracks live Solana DEX & trading app activity (`GMGN`, `Axiom`, `Photon`, `Trojan`, `Phantom`, `Jupiter`).

### 5. Hybrid Execution Terminal (`src/pages/TradeWorkspace.tsx`, `server/terminalService.ts`, `server/hyperliquidService.ts`)
- **4-Zone Pro Terminal:** Asset list, interactive OHLCV candlestick chart (`CandleChart`), live L2 order book / recent trades (`OrderBookColumn`), and execution ticket (`ExecutionPanel`) + `LedgerDrawer`.
- **Jupiter Spot Execution:** Trade native Solana tokens (`SOL`, `JUP`, `BONK`, `WIF`, etc.) and tokenized equities (**Backed xStocks** & **Ondo Global Markets**: `NVDAx`, `AAPLx`, `TSLAx`, `QQQx`, etc.) with live Jupiter V1 quotes and token safety audits.
- **Hyperliquid Perps (`1x–20x`):** Trade crypto perps (`BTC`, `ETH`, `SOL`, `HYPE`) and **HIP-3 equity perps** (`xyz:NVDA`, `xyz:AAPL`, `xyz:TSLA`) with real Hyperliquid L2 order books, funding rates, and open interest.

---

## 4. Repository Structure

```text
foldexc-hackathon/
├── api/
│   └── [...route].ts          # Vercel Serverless catch-all entry point
├── server/
│   ├── adapter.ts             # Express-to-Vercel handler + Edge Cache-Control
│   ├── index.ts               # Unified Express gateway (/api/*) & x402/pay.sh ledger
│   ├── claude.ts              # Multi-provider LLM client + rule-based fallback
│   ├── liveContext.ts         # Real-time market/news/perps context injector
│   ├── terminalService.ts     # Jupiter Spot V1 quotes, token audits & candles
│   ├── hyperliquidService.ts  # Hyperliquid Info & HIP-3 perps client
│   ├── dexscreener.ts         # DexScreener live DEX board & search
│   ├── jupiterPrices.ts       # Batched Jupiter Price V3 client with fallback cache
│   └── marketService.ts       # eqn.news market snapshot & flow normalizer
├── src/
│   ├── pages/                 # ChatWorkspace, NewsWorkspace, MarketsWorkspace, ExploreWorkspace, TradeWorkspace, PublicPay
│   ├── components/            # AppShell, TopNav, WalletPopover, Composer, RightRail, terminal/*
│   ├── context/               # WalletProvider, BalanceProvider, ChatSessionProvider, MarketDataProvider, WorkspaceProvider
│   ├── services/              # aiRouter, workspaceApi, tradingTerminal, hyperliquid, jupiterSwap, x402, config
│   └── data/                  # payshCatalog (76+), foldexcProviders, terminalAssets, eqnChannels
├── scripts/
│   ├── vercel-check.ts        # Verifies all API routes through the Vercel adapter
│   ├── rewrite-check.ts       # Verifies vercel.json API & SPA rewrites
│   ├── production-check.ts    # Smoke-tests built dist/ + serverless gateway
│   └── bundle-check.ts        # Verifies Node-safe serverless bundle
└── vercel.json                # Vercel build, function maxDuration (60s) & rewrites
```

---

## 5. Local Development & Vercel Deployment Guide

### Prerequisites
- **Node.js 20+** and **npm**

### Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Key variables in `.env`:
   ```env
   # Demo mode (pre-funded 2,500.00 USDC + 12.50 SOL wallet, no Phantom required)
   VITE_DEMO_MODE=true
   VITE_SOLANA_NETWORK=devnet
   VITE_RPC_URL=https://api.devnet.solana.com

   # Production LLM Gateway (OpenAI-compatible endpoint; optional locally)
   LLM_API_KEY=
   LLM_BASE_URL=
   LLM_MODEL=
   ```
   > **Note:** If `LLM_API_KEY` is left blank locally, the gateway automatically falls back to rule-based market synthesis using live upstream data.

3. **Run the full-stack dev server (Vite web + Express API gateway):**
   ```bash
   npm run dev
   ```
   - Web UI: `http://localhost:5174`
   - API Gateway: `http://localhost:8787`

4. **Run production & Vercel pre-flight checks:**
   ```bash
   npm run build
   npm run check:vercel
   ```
   `check:vercel` runs all four verification suites (`vercel-check`, `rewrite-check`, `production-check`, and `bundle-check`).

### 1-Click Vercel Deployment

1. Push the repository to GitHub/GitLab/Bitbucket and import it into **[Vercel](https://vercel.com/new)**.
2. Vercel auto-detects `vercel.json` (`framework: "vite"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`).
3. Add the three backend environment variables in **Vercel Dashboard → Settings → Environment Variables**:
   - `LLM_API_KEY`
   - `LLM_BASE_URL`
   - `LLM_MODEL`
4. Click **Deploy**. All `/api/*` requests route to `api/[...route].ts` with CDN edge caching (`s-maxage=15, stale-while-revalidate=30`) and strict `6s` upstream fetch timeouts.
