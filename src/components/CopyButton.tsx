import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Wallet } from 'lucide-react';

export function CopyButton({
  value,
  label = 'Copy',
  size = 'sm',
}: {
  value: string;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          // Fallback for browsers without clipboard API over insecure origins
          const ta = document.createElement('textarea');
          ta.value = value;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1600);
      }}
      className={size === 'sm' ? 'btn-ghost !px-3 !py-2 text-xs' : 'btn-ghost !px-4 !py-2.5 text-sm'}
      aria-label={copied ? `${label} — copied` : label}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-brand-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span aria-live="polite">{copied ? 'Copied' : label}</span>
    </button>
  );
}

export function WalletButton({
  connected,
  address,
  onClick,
  label = 'Connect wallet',
}: {
  connected: boolean;
  address: string | null;
  onClick: () => void;
  label?: string;
}) {
  const show = connected && address ? `${address.slice(0, 4)}…${address.slice(-4)}` : label;
  return (
    <button onClick={onClick} className={connected ? 'btn-ghost' : 'btn-primary'}>
      <Wallet className="h-4 w-4" aria-hidden="true" />
      <span className="font-mono text-xs">{show}</span>
    </button>
  );
}
