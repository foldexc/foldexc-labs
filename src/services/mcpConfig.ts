/**
 * MCP server configuration generator.
 *
 * Produces a ready-to-paste `mcpServers` JSON block for Claude Desktop,
 * Cursor, or any MCP-compatible client so an AI agent can pay per call
 * through the FOLDEXC pay.sh gateway.
 */

import { CONFIG } from './config';

export interface McpServerConfig {
  mcpServers: Record<string, unknown>;
}

export function buildMcpConfig(opts: { baseUrl?: string; receiver?: string; network?: string } = {}): McpServerConfig {
  const endpoint = opts.baseUrl ?? 'https://foldexc.xyz/api/mcp';
  const receiver = opts.receiver ?? CONFIG.payshReceiver;
  const network = opts.network ?? CONFIG.network;

  return {
    mcpServers: {
      foldexc: {
        command: 'npx',
        args: ['-y', 'mcp-remote', endpoint],
        env: {
          SOLANA_NETWORK: network,
          PAYSH_RECEIVER: receiver,
          PAYSH_ASSET: 'USDC',
        },
      },
    },
  };
}

export function buildMcpConfigCurl(): McpServerConfig {
  return {
    mcpServers: {
      foldexc: {
        command: 'npx',
        args: ['-y', 'mcp-remote', 'https://foldexc.xyz/api/mcp'],
      },
    },
  };
}

export function buildCursorConfig(): McpServerConfig {
  return {
    mcpServers: {
      foldexc: {
        command: 'npx',
        args: ['-y', 'mcp-remote', 'https://foldexc.xyz/api/mcp'],
      },
    },
  };
}

export function toJson(config: McpServerConfig): string {
  return JSON.stringify(config, null, 2);
}
