# FOLDEXC — Cross-Asset Solana & Tokenized Equities Terminal

> **CoinGecko × Superteam Long Tail Solana Hackathon Submission (`Trading & Financial Markets`)**  
> **Primary Wedge:** For Solana traders rotating between Tokenized Wall Street Equities (`NVDAx`, `SPYx`, `TSLAx`) and Solana Long-Tail tokens, FOLDEXC provides a **1-Click Cross-Asset Basket & Risk Backtester** powered by the CoinGecko Analyst Pro API.

---

## Why FOLDEXC vs. Standalone Aggregators & Business Model

- **Why FOLDEXC:** Single-asset DEX aggregators (Jupiter) and standalone perp venues require traders to manually research correlations, compute portfolio volatility/drawdowns externally, and execute 3–5 separate swaps across tabs. FOLDEXC unifies **CoinGecko Analyst Pro** on-chain + equity market data with **7D/30D basket backtesting (Return, Max Drawdown %, Annualized Volatility %, Est. Slippage / Pool Depth, Sharpe Estimate)** and single-click batched execution in one terminal.
- **Business Model:**
  1. **Basket Routing Fee:** Small basis-point routing fee on multi-asset batched swaps.
  2. **Metered Agent API Fees:** Per-call USDC micropayments (`POST /api/mcp`) for external AI agents querying curated CoinGecko Analyst Pro & Solana telemetry.

---

## Live & Working Today (Dec 1–15 Hackathon Build)

Everything listed below is live in this repository and deployed on `https://app.foldexc.xyz`:

1. **1-Click Cross-Asset Basket & Risk Backtester (`/trade`, `/explore`, `POST /api/coingecko/basket`):**
   - Compose 2–5 asset weighted baskets across tokenized equities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`) and Solana long-tail DEX pools.
   - Computes real **7D / 30D historical return, Max Drawdown %, Annualized Volatility %, Estimated Slippage / Pool Depth, and Sharpe Estimate** from CoinGecko Analyst Pro `/coins/{id}/market_chart` and `/onchain/networks/solana/pools/{pool}/ohlcv/{tf}`, and executes a batched Solana Devnet Sandbox order.
2. **"Wall Street vs. Trenches" Cross-Asset Prediction Arena (`/predictions`, `GET /api/coingecko/battles`):**
   - Compares live 24h performance of tokenized equities (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`) against the top-6 Solana trending long-tail pool basket, displaying **Implied Odds %, Max Payout vs. Max Loss, Resolution Oracle Rules**, and persistent Devnet Sandbox `Buy Yes` / `Buy No` positions.
3. **Autonomous Alpha Hunter (`/chat` `/hunter`, `POST /api/coingecko/hunter`):**
   - Scans Solana trending & new pools (`/onchain/networks/solana/trending_pools` & `new_pools`) for volume/liquidity spikes, logs a Devnet Sandbox micropayment (`0.005 USDC`), unlocks CoinGecko Onchain OHLCV + RugCheck audit, and computes a **0–100 Conviction Score** with 1-click `/trade` handoff.
4. **Real-Time Market-Cap Heatmap & Token Explorer (`/markets`, `/explore`, `/trade`):**
   - **1-Second SSE Stream (`GET /api/markets/stream`):** Live CoinGecko Analyst Pro Top 200 Market-Cap Heatmap (`/api/coingecko/heatmap`) + 1s Hyperliquid/Jupiter spot ticks with `300ms` tile tick flashes.
   - **Single-Hop CoinGecko OHLCV & Metadata (`/api/coingecko/ohlcv`, `/api/terminal/market/:symbol`):** Live candlesticks (`15M`, `1H`, `4H`, `1D`), `X` / `Website` links, Market Cap, FDV, and two-way `?mint=` URL synchronization on `/trade`.
5. **Read-Only MCP Server (`POST /api/mcp`):**
   - Exposes read-only JSON-RPC 2.0 tools for AI clients (`coingecko_longtail_megafilter`, `coingecko_tokenized_stocks`, `coingecko_cross_asset_battles`, `coingecko_x402_alpha_hunter`, `coingecko_custom_basket`, `solana_perps_markets`, `tokens_xyz_audit`, `solana_prediction_markets`, `solana_breaking_news`).

### Live Product Screenshots

| Wall Street vs. Trenches (`/predictions`) | Autonomous Alpha Hunter (`/chat`) |
| --- | --- |
| ![Wall Street vs. Trenches](docs/screenshots/wall-street-vs-trenches.png) | ![Autonomous Alpha Hunter](docs/screenshots/x402-alpha-hunter.png) |

| 1-Click Custom Basket Builder (`/trade`) | CoinGecko Analyst Pro Heatmap (`/markets`) |
| --- | --- |
| ![1-Click Custom Basket Builder](docs/screenshots/custom-basket-builder.png) | ![CoinGecko Analyst Pro Heatmap](docs/screenshots/coingecko-markets-heatmap.png) |

---

## Roadmap (Post-Hackathon)

- **Production SPL USDC x402 Settlement Client:** Automated HTTP 402 payment signing client for external autonomous agents.
- **Write-Capable MCP Execution:** Optional session-key / hardware-wallet transaction signing for autonomous rebalancing via MCP.
- **On-Chain Automated Rebalancing Vaults:** Non-custodial Solana smart-contract vaults for scheduled equity/long-tail basket rebalancing.

---

## How CoinGecko API Is Used

- **Attribution:** Every view displaying CoinGecko data (`/predictions`, `/chat`, `/explore`, `/markets`, and `CustomBasketModal`) displays **`Data powered by CoinGecko`** linking to `https://www.coingecko.com?utm_source=foldexc&utm_medium=referral`.
- **Server-Only Key Handling (`COINGECKO_API_KEY`):** `process.env.COINGECKO_API_KEY` is read strictly on the backend (`server/coingeckoService.ts`) and sent via `x-cg-pro-api-key` to `https://pro-api.coingecko.com/api/v3`. Zero API keys ever enter client bundles or `VITE_*` variables.
- **Endpoints Used:**
  - `/onchain/networks/solana/trending_pools` & `/new_pools` — Solana long-tail pool discovery & Alpha Hunter scanning
  - `/onchain/networks/solana/pools/{poolAddress}/ohlcv/{timeframe}` & `/onchain/networks/solana/tokens/{mint}` — single-hop on-chain candles & pool metadata
  - `/coins/markets` (`category=tokenized-stock` + Top 200 `market_cap_desc`) — Tokenized Stocks, `SPYx` (`sp500-xstock`) battle pricing, and Market-Cap Heatmap
  - `/coins/{id}` & `/coins/{id}/ohlc` + `/market_chart` — Token metadata (`X` / `Website`, Market Cap, FDV) and 7D/30D Basket backtests

---

## How Solana Is Used

- **Solana Devnet Settlement (`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`):** Connects **Phantom** and **Solflare** wallets alongside a pre-funded **Devnet Sandbox** (`2,500.00 USDC` + `12.50 SOL`) with persistent local state across page reloads.
- **Solana Routing & Oracles:** Routes Spot swaps & tokenized xStocks (`NVDAx`, `TSLAx`, `AAPLx`, `SPYx`, Pre-IPO `ANT`/`SPCX`) via **Jupiter**, queries **Pyth Network** Hermes price feeds (for price/spread data), **RugCheck** / **Tokens.xyz** for SPL mint risk audits, and **Jupiter Predict / Triad** for prediction markets.

---

## Local Setup & `.env.example` Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` (`.env` is gitignored — zero real API keys or private keys are committed):
   ```bash
   cp .env.example .env
   ```
   Set `COINGECKO_API_KEY=` in `.env` (server-only) and optionally `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`.
3. **Run locally (Vite web `:5174` + Express gateway `:8787`):**
   ```bash
   npm run dev
   ```
4. **Verify production build & Node-safe bundle:**
   ```bash
   npm run build
   npx tsx scripts/rewrite-check.ts
   npx tsx scripts/production-check.ts
   ```
