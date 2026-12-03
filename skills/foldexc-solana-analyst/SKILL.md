---
name: foldexc-solana-analyst
description: Query live Solana Perps (Drift & Jupiter Perps), Tokens.xyz risk audits, Solana Prediction Markets, and 24/7 breaking news using the FOLDEXC MCP gateway.
---

# FOLDEXC Solana Analyst Skill

Use this skill whenever the user asks for live Solana perpetual futures telemetry, SPL token risk audits, Solana prediction market odds, or breaking crypto/macro catalysts.

## MCP Gateway Setup

Ensure the `foldexc` MCP server is connected (`https://foldexc.xyz/api/mcp`):

```bash
npx -y mcp-remote https://foldexc.xyz/api/mcp
```

## Available Tools & Workflow

1. **Perps & Funding (`solana_perps_markets`)**
   - Call `solana_perps_markets` to inspect mark price, 24h change, 1h funding rate, and open interest across `SOL-PERP`, `BTC-PERP`, `ETH-PERP`, `JUP-PERP`, `BONK-PERP`, `WIF-PERP`, `PYTH-PERP`, `RAY-PERP`, and `JTO-PERP`.
2. **Token Risk & Metadata (`tokens_xyz_audit`)**
   - Pass `{ "query": "<SYMBOL_OR_MINT>" }` to resolve canonical SPL mint variants and 0–100 risk scores before recommending any swap or perp trade.
3. **Binary Prediction Markets (`solana_prediction_markets`)**
   - Call `solana_prediction_markets` to inspect live Yes/No odds, liquidity, and Pyth/Switchboard oracle settlement rules across Drift BET, Jupiter Predict, and Triad.
4. **Breaking Newswire (`solana_breaking_news`)**
   - Call `solana_breaking_news` with `{ "limit": 5 }` to ground market commentary in real-time catalysts.

## Guidelines
- Never fabricate prices, funding rates, or risk scores; always cite the live tool response.
- Highlight mint/freeze authority warnings when `tokens_xyz_audit` flags elevated risk.
