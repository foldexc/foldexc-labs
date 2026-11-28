import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CopyButton } from './CopyButton';

export function SolanaPayQr({
  value,
  label = 'Solana Pay QR',
  size = 208,
}: {
  value: string;
  label?: string;
  size?: number;
}) {
  const [showRaw, setShowRaw] = useState(false);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative rounded-2xl bg-white p-3 shadow-lg">
        <QRCodeSVG value={value} size={size} level="M" bgColor="#ffffff" fgColor="#0a0e18" />
        <div className="pointer-events-none absolute inset-3 rounded-xl ring-1 ring-inset ring-black/5" />
      </div>
      <div className="text-center text-xs text-dim">{label}</div>
      <div className="flex gap-2">
        <CopyButton value={value} label="Copy URI" />
        <button onClick={() => setShowRaw((v) => !v)} className="btn-sunken !px-3 !py-2 text-xs">
          {showRaw ? 'Hide' : 'View URI'}
        </button>
      </div>
      {showRaw && (
        <code className="surface-muted max-h-24 w-full overflow-auto break-all p-3 text-left font-mono text-[10px] leading-relaxed text-slate-400">
          {value}
        </code>
      )}
    </div>
  );
}
