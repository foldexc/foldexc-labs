import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Loader2, Terminal as TerminalIcon } from 'lucide-react';
import { callPaidEndpoint, PaymentEvent } from '../services/x402';

type Phase = 'idle' | 'running' | 'done' | 'error';

interface TerminalLine {
  id: number;
  kind: 'cmd' | 'info' | 'err' | 'ok' | 'warn' | 'muted';
  text: string;
  status?: number;
}

/**
 * A live HTTP 402 simulator, modelled on the pay.sh debugger.
 *
 * It replays the real x402 / MPP challenge–response cycle:
 *
 *   $ pay curl https://debugger.pay.sh/mpp/quote/AAPL
 *   402 Payment Required · 0.002 USDC (x402 / MPP)
 *   Signing with Solana Wallet...
 *   200 OK
 *
 * The request goes to the live debugger through the Vite proxy, so the
 * challenge, the price and the settlement timing are real whenever the
 * network is available.
 */
export function PaymentTerminal({
  path = '/mpp/quote/AAPL',
  label = 'Live 402 simulator',
  className = '',
}: {
  path?: string;
  label?: string;
  className?: string;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [lines, setLines] = useState<TerminalLine[]>([]);
  const [payload, setPayload] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const counter = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  const push = useCallback((kind: TerminalLine['kind'], text: string, status?: number) => {
    counter.current += 1;
    setLines((prev) => [...prev, { id: counter.current, kind, text, status }]);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, payload]);

  async function run() {
    counter.current = 0;
    setLines([]);
    setPayload(null);
    setElapsed(null);
    setPhase('running');

    try {
      const { result, challenge } = await callPaidEndpoint({
        path,
        onEvent: (e: PaymentEvent) => {
          if (e.phase === 'challenge') push('warn', e.line, e.status);
          else if (e.phase === 'signing') push('info', e.line);
          else if (e.phase === 'settling') push('muted', e.line);
          else if (e.phase === 'done') push('ok', e.line, e.status);
          else if (e.phase === 'error') push('err', e.line);
        },
      });

      setElapsed(result.elapsedMs);
      setPayload(JSON.stringify(result.body, null, 2));
      setPhase('done');

      if (!challenge.accepts.length) {
        push('muted', 'No payment required — provider answered directly.');
      }
    } catch (err) {
      push('err', (err as Error).message);
      setPhase('error');
    }
  }

  return (
    <div className={`surface overflow-hidden ${className}`}>
      {/* Title bar */}
      <div className="flex items-center gap-2 border-b border-[var(--surface-line)] px-4 py-2.5">
        <TerminalIcon className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
        <span className="text-xs font-medium text-gray-600">{label}</span>
        <span className="chip ml-auto !py-0 !text-[10px]">
          {phase === 'running' ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          )}
          {phase === 'running' ? 'running' : 'ready'}
        </span>
      </div>

      {/* Terminal body */}
      <div className="terminal h-[340px] overflow-y-auto px-4 py-4 text-[12px] leading-relaxed">
        {lines.length === 0 && phase === 'idle' && (
          <div className="terminal-dim flex flex-col gap-1">
            <p>$ foldexc curl https://x402.foldexc.app{path}</p>
            <p className="mt-1">Press “Run request” to replay the live 402 challenge.</p>
          </div>
        )}

        {lines.map((l) => (
          <p
            key={l.id}
            className={
              l.kind === 'cmd'
                ? 'terminal-prompt'
                : l.kind === 'err'
                  ? 'terminal-err'
                  : l.kind === 'ok'
                    ? 'terminal-ok'
                    : l.kind === 'warn'
                      ? 'terminal-warn'
                      : l.kind === 'muted'
                        ? 'terminal-dim'
                        : 'terminal-accent'
            }
          >
            {l.kind === 'cmd' ? '$ ' : l.status ? `${l.status} ` : ''}
            {l.text}
          </p>
        ))}

        {phase === 'running' && (
          <p className="terminal-dim animate-pulse">
            <span className="animate-caret-blink">▌</span>
          </p>
        )}

        {payload && (
          <pre className="terminal-accent mt-2 whitespace-pre-wrap break-words text-[11px] leading-relaxed">
            {payload}
          </pre>
        )}

        {elapsed !== null && (
          <p className="terminal-dim mt-2">
            settled in {elapsed}ms · network: solana · asset: USDC
          </p>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-t border-[var(--surface-line)] px-4 py-2.5">
        <code className="truncate font-mono text-[11px] text-gray-500">
          x402.foldexc.app{path}
        </code>
        <button
          onClick={run}
          disabled={phase === 'running'}
          className="btn-primary !px-3 !py-1.5 text-xs"
        >
          {phase === 'running' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Running
            </>
          ) : (
            <>
              {phase === 'done' ? (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {phase === 'done' ? 'Replay' : 'Run request'}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
