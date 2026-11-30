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
  const baseUrl = opts.baseUrl ?? `${CONFIG.payshBaseUrl}/mcp`;
  const receiver = opts.receiver ?? CONFIG.payshReceiver;
  const network = opts.network ?? CONFIG.network;

  return {
    mcpServers: {
      'paysh-foldexc-mcp': {
        command: 'npx',
        args: ['-y', '@foldexc/paysh-mcp-server@latest', '--gateway', baseUrl],
        env: {
          PAYSH_NETWORK: network,
          PAYSH_RECEIVER: receiver,
          PAYSH_ASSET: 'USDC',
          PAYSH_MAX_AMOUNT_MICROS: '5000000',
          PAYSH_REQUIRE_X402: 'true',
          FOLDEXC_CATALOG: '76-endpoints',
        },
      },
    },
  };
}

export function buildMcpConfigCurl(): McpServerConfig {
  return {
    mcpServers: {
      'paysh-foldexc-mcp': {
        command: 'npx',
        args: ['-y', 'mcp-remote', `${CONFIG.payshBaseUrl}/mcp`],
        env: {
          PAYSH_NETWORK: CONFIG.network,
          PAYSH_RECEIVER: CONFIG.payshReceiver,
        },
      },
    },
  };
}

export function buildCursorConfig(): McpServerConfig {
  return {
    mcpServers: {
      'paysh-foldexc-mcp': {
        url: `${CONFIG.payshBaseUrl}/mcp`,
        env: {
          PAYSH_NETWORK: CONFIG.network,
          PAYSH_RECEIVER: CONFIG.payshReceiver,
        },
      },
    },
  };
}

export function toJson(config: McpServerConfig): string {
  return JSON.stringify(config, null, 2);
}
