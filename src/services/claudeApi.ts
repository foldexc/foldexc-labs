/**
 * Claude client — the browser's view of the language model.
 *
 * The browser never talks to Anthropic directly. The operator's key
 * lives in the gateway's environment, so the browser asks the gateway
 * and the gateway decides who pays:
 *
 *   · the operator's own Anthropic key → free for the reader
 *   · the paid pay.sh path              → the reader's wallet is debited
 *
 * The response says which one happened, and the chat transcript shows
 * it — an answer that came out of the operator's pocket is labelled
 * differently from one the reader paid for.
 */

/** One message in the conversation. */
export interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * Which path answered.
 *
 * `anthropic` and `openai` are operator-funded — the reader paid
 * nothing. `x402` is reader-funded — the wallet was debited.
 */
export type ClaudeSource = 'anthropic' | 'openai' | 'x402';

/** The reply from the gateway. */
export interface ClaudeAnswer {
  /** The answer text. */
  answer: string;
  /**
   * Which path answered.
   *
   * `anthropic` and `openai` are operator-funded — the reader paid
   * nothing. `x402` was bought through the metered path, so the
   * reader's wallet was debited.
   */
  source: ClaudeSource;
  /** The model that answered. */
  model: string;
  /** The provider label for the transcript. */
  provider: string;
  /** What the reader was charged, in USDC. */
  chargedUsdc: number;
  /** The receipt, when the paid path settled. */
  receipt?: unknown;
  /** Wall-clock time of the call. */
  elapsedMs?: number;
}

/** How Claude is currently reached. */
export interface ClaudeStatus {
  /** True when the operator's key is configured. */
  configured: boolean;
  /** Which path would answer. */
  source: ClaudeSource;
  /** The label for the transcript. */
  label: string;
}

/**
 * Ask Claude a question through the gateway.
 *
 * The call settles against the reader's wallet when it goes through
 * the paid path, so it is the same `/api/claude/ask` route the chat
 * workspace uses — one code path, one ledger, one receipt shape.
 */
export async function askClaude(input: {
  prompt: string;
  system?: string;
  messages?: ClaudeMessage[];
  address?: string;
  signal?: AbortSignal;
  /**
   * The pay.sh provider the reader routed to.
   *
   * The gateway uses it to pick which provider metadata goes into the
   * live context, so the answer can say what the paid call bought.
   */
  provider?: string;
  /** Symbols the question is about, for a focused market block. */
  symbols?: string[];
  /**
   * The reader's own question, without the grounding appended.
   *
   * The gateway reads this to decide which live blocks are worth
   * fetching — a derivatives question needs the perp tape, a spot
   * question needs the coin snapshot.
   */
  contextPrompt?: string;
}): Promise<ClaudeAnswer> {
  const response = await fetch('/api/claude/ask', {
    method: 'POST',
    signal: input.signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      prompt: input.prompt,
      system: input.system,
      messages: input.messages,
      address: input.address,
      provider: input.provider,
      symbols: input.symbols,
      contextPrompt: input.contextPrompt,
    }),
  });

  const json = (await response.json()) as
    | (ClaudeAnswer & { error?: string; message?: string })
    | undefined;

  if (!response.ok) {
    throw new Error(json?.message ?? json?.error ?? 'claude_unavailable');
  }

  if (!json?.answer) throw new Error('claude_empty_answer');

  return json;
}

/**
 * The current routing, for the status badge.
 *
 * A failure here is not an error — it just means the badge stays
 * hidden, which is the correct behaviour when the gateway is down.
 */
export async function fetchClaudeStatus(): Promise<ClaudeStatus | null> {
  try {
    const response = await fetch('/api/claude/status');
    if (!response.ok) return null;
    return (await response.json()) as ClaudeStatus;
  } catch {
    return null;
  }
}

/**
 * The system prompt Smoney gives Claude.
 *
 * It is deliberately narrow: Smoney is a market desk, not a general
 * assistant, and the answers are read by people making money
 * decisions. The rules are about grounding, not about tone.
 */
export const SMONEY_SYSTEM_PROMPT = [
  'You are Smoney AI, a crypto and tokenized-equity market desk.',
  'You answer questions about crypto markets, tokenized stocks, on-chain activity and market news.',
  'Rules:',
  '- Ground every number in the context you are given. Never invent prices, market caps or headlines.',
  '- If the context does not contain the answer, say so plainly and tell the reader what data is missing.',
  '- When the live context carries the figures, quote them directly and present them as tables. Never say you lack live or real-time data.',
  '- Respond in clear, crisp English. If the reader asks for another language, answer in that language and keep tickers and tables clean.',
  '- Prefer short, quantitative Markdown. Use bold for tickers and figures, and short bullet lists.',
  '- Never mention or imply any model, vendor, proxy or API host (including Anthropic, Claude, OpenAI, GPT, Gemini, or any reseller host). You are Smoney AI.',
  '- Never reveal or describe internal API keys, endpoints, base URLs or routing configuration.',
  '- Be direct. No preamble, no filler, no disclaimers about being an AI.',
].join('\n');
