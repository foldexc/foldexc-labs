# FOLDEXC Labs — Solana-Native MCP Router & x402 SDK

[![Solana Mainnet](https://img.shields.io/badge/Solana-Mainnet%20%26%20Devnet-1B4D2E?style=flat-square)](https://foldexc.xyz)
[![MCP Compatible](https://img.shields.io/badge/MCP-JSON--RPC%202.0-161513?style=flat-square)](https://foldexc.xyz/api/mcp)
[![x402 SPL USDC](https://img.shields.io/badge/x402-SPL%20USDC-1B4D2E?style=flat-square)](https://foldexc.xyz/gateway)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-4A4741?style=flat-square)](./LICENSE)

Connect **Claude Code**, **Cursor**, **Codex**, and **OpenCode** directly to live Solana Perps, Prediction Markets, Pyth Oracles, Tokens.xyz risk audits, and 24/7 Newswire via one Model Context Protocol (MCP) endpoint.

- **Landing & Catalog:** [https://foldexc.xyz](https://foldexc.xyz)
- **Trading & AI Super-App:** [https://app.foldexc.xyz](https://app.foldexc.xyz)
- **Developer Docs:** [https://docs.foldexc.xyz](https://docs.foldexc.xyz)
- **Live MCP Endpoint:** `https://foldexc.xyz/api/mcp`

---

## Quickstart (One-Line CLI)

Connect any MCP-compatible AI coding agent in seconds:

```bash
npx -y mcp-remote https://foldexc.xyz/api/mcp
```

Or add directly in **Claude Code**:

```bash
claude mcp add foldexc -- npx -y mcp-remote https://foldexc.xyz/api/mcp
```

Ready-to-paste client configs are included in [`configs/`](./configs):
- [`configs/claude-code.mcp.json`](./configs/claude-code.mcp.json) (`.mcp.json`)
- [`configs/cursor-mcp.json`](./configs/cursor-mcp.json) (`.cursor/mcp.json`)
- [`configs/codex-config.toml`](./configs/codex-config.toml) (`~/.codex/config.toml`)
- [`configs/opencode.json`](./configs/opencode.json) (`opencode.json`)

---

## Available MCP Tools (`POST https://foldexc.xyz/api/mcp`)

| Tool Name | Description |
| :--- | :--- |
| `solana_perps_markets` | Live Drift Protocol & Jupiter Perps funding rates, mark prices, 24h change, and open interest. |
| `tokens_xyz_audit` | Canonical Solana token metadata, SPL mint variants, and 0–100 risk scoring via Tokens.xyz. |
| `solana_prediction_markets` | Live Solana binary event markets (Drift BET, Jupiter Predict, Triad) with Yes/No odds and liquidity. |
| `solana_breaking_news` | Latest 24/7 macro and Solana ecosystem headlines from the FOLDEXC Newswire. |

### Verify with `curl`

```bash
curl -X POST https://foldexc.xyz/api/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

---

## Example AI Agent Prompts

- *"Fetch live SOL-PERP, JUP-PERP, and PYTH-PERP funding rates and open interest via FOLDEXC, then rank the best basis trade."*
- *"Audit JUP and BONK with `tokens_xyz_audit` and check mint/freeze authority risk before sizing a position."*
- *"Pull the highest-volume Solana prediction markets and summarize where Pyth Oracle settlement probabilities shifted in the last 24h."*
- *"Summarize the latest breaking Solana & macro headlines from `solana_breaking_news`."*

---

## Agent Skill

Install [`skills/foldexc-solana-analyst/SKILL.md`](./skills/foldexc-solana-analyst/SKILL.md) into your agent workspace to give Claude Code, Cursor, Codex, or OpenCode structured Solana Perps, Tokens.xyz risk, and Prediction Market research workflows.

---

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
