import { Fragment, type ReactNode } from 'react';
import { CoinLogo } from './CoinLogo';
import { useMarketData } from '../context/MarketDataProvider';
import { useWorkspace } from '../context/WorkspaceProvider';
import { ALL_ASSETS } from '../data/terminalAssets';

/** Well-known tickers we always recognize even if market snapshot is still loading. */
const KNOWN_TICKERS = new Set([
  'BTC', 'ETH', 'SOL', 'HYPE', 'JUP', 'RAY', 'JTO', 'PYTH', 'WIF', 'BONK',
  'TRUMP', 'WLFI', 'XRP', 'BNB', 'SUI', 'DOGE', 'PEPE', 'AVAX', 'LINK', 'AAVE',
  'ONDO', 'TIA', 'SEI', 'APT', 'ARB', 'OP', 'TON', 'ADA', 'TRX', 'USDC', 'USDT',
  'NVDAx', 'AAPLx', 'TSLAx', 'QQQx', 'MSTRx', 'GOOGLx', 'COINx', 'SPYx', 'METAx',
  'AMZNx', 'MSFTx', 'PLTRx', 'HOODx', 'CRCLx', 'GLDx', 'SLVx',
  ...ALL_ASSETS.map((a) => a.symbol),
]);

const STOPWORD_TICKERS = new Set([
  'AI', 'ON', 'IN', 'UP', 'US', 'ME', 'SO', 'TO', 'DO', 'GO', 'BE', 'WE', 'HE',
  'IT', 'IS', 'AS', 'AT', 'BY', 'OR', 'AN', 'NO', 'OK', 'ALL', 'FOR', 'ARE',
  'CAN', 'HOW', 'WHY', 'NEW', 'NOW', 'TOP', 'BUY', 'SELL', 'LONG', 'SHORT',
  'HIGH', 'LOW', 'NEWS', 'FREE', 'LIVE', 'USD', 'USDC', 'USDT',
]);

/** Clean markdown renderer for AI Chat responses with inline CoinLogos in tables & text. */
export function ChatMarkdown({ text }: { text: string }) {
  const { bySymbol } = useMarketData();
  const { openTokenModal } = useWorkspace();

  const isKnownSymbol = (raw: string): string | null => {
    const isDollarPrefixed = raw.startsWith('$');
    const cleaned = raw.replace(/^\$/, '').replace(/-PERP$/i, '').replace(/USDT$/i, '').trim();
    if (!cleaned || cleaned.length < 2 || cleaned.length > 10) return null;
    const upper = cleaned.toUpperCase();
    if (!isDollarPrefixed && STOPWORD_TICKERS.has(upper)) return null;
    if (KNOWN_TICKERS.has(cleaned) || KNOWN_TICKERS.has(upper)) {
      return cleaned.endsWith('x') ? cleaned : upper;
    }
    if (bySymbol.has(upper)) return upper;
    return null;
  };

  const renderTokenPill = (display: string, sym: string, key: string) => {
    const coin = bySymbol.get(sym.toUpperCase());
    const seed = ALL_ASSETS.find((a) => a.symbol.toUpperCase() === sym.toUpperCase());
    return (
      <button
        key={key}
        type="button"
        onClick={() => openTokenModal(sym)}
        className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-[1px] align-middle font-mono text-[12px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
        title={`Open ${sym} details`}
      >
        <CoinLogo
          hash={coin?.icon}
          src={seed?.logoUri}
          symbol={sym}
          category={seed?.category ?? (sym.endsWith('x') ? 'stonk' : 'crypto')}
          size={16}
        />
        <span>{display}</span>
      </button>
    );
  };

  const renderPlainWithTickers = (segment: string, keyPrefix: string): ReactNode[] => {
    const tickerRegex =
      /\b(NVDAx|AAPLx|TSLAx|QQQx|MSTRx|GOOGLx|COINx|SPYx|METAx|AMZNx|MSFTx|PLTRx|HOODx|CRCLx|GLDx|SLVx|BTC|ETH|SOL|HYPE|JUP|RAY|JTO|PYTH|WIF|BONK|TRUMP|WLFI|XRP|BNB|SUI|DOGE|PEPE|AVAX|LINK|AAVE|ONDO|TIA|SEI|APT|ARB|OP|TON|ADA|TRX|USDC|USDT)\b/g;
    const nodes: ReactNode[] = [];
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    let count = 0;
    while ((match = tickerRegex.exec(segment)) !== null) {
      if (match.index > lastIdx) {
        nodes.push(
          <Fragment key={`${keyPrefix}-s-${count}`}>{segment.slice(lastIdx, match.index)}</Fragment>,
        );
      }
      const sym = match[1];
      nodes.push(renderTokenPill(sym, sym, `${keyPrefix}-tk-${count}`));
      lastIdx = match.index + sym.length;
      count += 1;
    }
    if (lastIdx < segment.length) {
      nodes.push(<Fragment key={`${keyPrefix}-end`}>{segment.slice(lastIdx)}</Fragment>);
    }
    return nodes;
  };

  const renderInline = (line: string, keyPrefix: string): ReactNode[] => {
    // Split on **bold**, `code`, or standalone known tickers inside text.
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const out: ReactNode[] = [];
    parts.forEach((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const inner = part.slice(2, -2);
        const sym = isKnownSymbol(inner);
        if (sym) {
          out.push(renderTokenPill(inner, sym, `${keyPrefix}-b-${idx}`));
        } else {
          out.push(
            <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[var(--text-primary)]">
              {inner}
            </strong>,
          );
        }
      } else if (part.startsWith('`') && part.endsWith('`')) {
        out.push(
          <code
            key={`${keyPrefix}-c-${idx}`}
            className="rounded bg-[var(--surface-sunken)] px-1 py-0.5 font-mono text-[12.5px] text-[var(--text-primary)]"
          >
            {part.slice(1, -1)}
          </code>,
        );
      } else if (part) {
        out.push(...renderPlainWithTickers(part, `${keyPrefix}-p-${idx}`));
      }
    });
    return out;
  };

  const renderTableCell = (rawCell: string, isFirstCol: boolean, key: string): ReactNode => {
    const trimmed = rawCell.trim();
    const stripped = trimmed.replace(/^\*\*|\*\*$/g, '').trim();
    const sym = isKnownSymbol(stripped);
    if (sym) {
      return renderTokenPill(stripped, sym, key);
    }
    if (isFirstCol) {
      // Handle cells like "BTC ($58,733)" or "SOL · Solana"
      const m = stripped.match(/^([A-Za-z]{2,8}x?)\b([\s\S]*)$/);
      if (m) {
        const leadSym = isKnownSymbol(m[1]);
        if (leadSym) {
          return (
            <span className="inline-flex items-center gap-1.5">
              {renderTokenPill(m[1], leadSym, `${key}-lead`)}
              {m[2] && <span className="text-[var(--text-tertiary)]">{m[2]}</span>}
            </span>
          );
        }
      }
    }
    return renderInline(trimmed, key);
  };

  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Markdown table block
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|/.test(lines[i + 1])
    ) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-3 overflow-x-auto rounded-[6px] border-[1.5px] border-[var(--ink-border)] bg-[var(--surface-card)]"
        >
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b-[1.5px] border-[var(--ink-border)] bg-[var(--surface-sunken)]">
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className={`px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--text-tertiary)] ${
                      hi > 0 ? 'text-right' : ''
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr
                  key={ri}
                  className="border-b border-[var(--surface-line)] last:border-b-0 hover:bg-[var(--surface-sunken)]"
                >
                  {headers.map((_, ci) => {
                    const cell = row[ci] ?? '';
                    const isNeg = /^-|\▼/.test(cell.trim()) && /%/.test(cell);
                    const isPos = /^\+|\▲/.test(cell.trim()) && /%/.test(cell);
                    return (
                      <td
                        key={ci}
                        className={`px-3 py-2 ${ci > 0 ? 'text-right font-mono tabular-nums' : ''}`}
                        style={{
                          color: isPos
                            ? 'var(--up)'
                            : isNeg
                              ? 'var(--down)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {renderTableCell(cell, ci === 0, `c-${i}-${ri}-${ci}`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings (Landing display font for H1/H2 report titles; clean Sans for H3)
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      blocks.push(
        <h3
          key={`h-${i}`}
          className={`text-[var(--text-primary)] ${
            level === 1
              ? 'font-landing-display mt-4 text-[19px] font-normal'
              : level === 2
                ? 'font-landing-display mt-3.5 text-[16.5px] font-normal'
                : 'mt-3 text-[14.5px] font-semibold'
          }`}
        >
          {renderInline(hMatch[2], `h-${i}`)}
        </h3>,
      );
      i += 1;
      continue;
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1 pl-5 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
        {renderInline(line, `p-${i}`)}
      </p>,
    );
    i += 1;
  }

  return <div className="prose-chat space-y-2">{blocks}</div>;
}
