import { useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  CheckCircle2,
  Loader2,
  ExternalLink,
  Coffee,
  Heart,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  QrCode,
} from 'lucide-react';
import {
  buildSolanaPayUrl,
  executeTransfer,
  isValidSolanaAddress,
  type TransferResult,
} from '../services/solanaPay';
import { CONFIG, DEMO_WALLET } from '../services/config';
import { SolanaPayQr } from '../components/SolanaPayQr';
import { Avatar } from '../components/Avatar';
import { useFoldexcWallet } from '../context/WalletProvider';

const PROFILES: Record<
  string,
  {
    name: string;
    bio: string;
    address: string;
    perks: { label: string; amount: number }[];
  }
> = {
  minh_nguyen: {
    name: 'Minh Nguyen',
    bio: 'Solana builder. Building FOLDEXC — the payment & AI super-app for the Solana ecosystem.',
    address: DEMO_WALLET.address,
    perks: [
      { label: 'A cup of coffee', amount: 2 },
      { label: 'Support open source', amount: 5 },
      { label: 'Sponsor hackathon', amount: 25 },
    ],
  },
  solana_foundation: {
    name: 'Solana Foundation',
    bio: 'Supporting the Solana ecosystem. Every contribution funds community programs.',
    address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    perks: [
      { label: 'Open donation', amount: 10 },
      { label: 'Program donation', amount: 50 },
    ],
  },
  creator_vn: {
    name: 'Creator VN',
    bio: 'Web3 content creator. Support me to make a new video series.',
    address: 'CZTrPoJUDNSSBcyw72XQJFdTr7Q2B6kPQdJyZ6KQBXLV',
    perks: [
      { label: 'Thank you', amount: 1 },
      { label: 'Thank you so much', amount: 10 },
      { label: 'Sponsor video', amount: 100 },
    ],
  },
};

type Stage = 'idle' | 'sending' | 'sent' | 'confirmed' | 'error';

export default function PublicPayPage() {
  const params = useParams();
  const username = (params.username ?? 'minh_nguyen').replace(/^@/, '');
  const profile = PROFILES[username] ?? {
    name: `@${username}`,
    bio: 'A Solana payment address powered by FOLDEXC.',
    address: DEMO_WALLET.address,
    perks: [{ label: 'Support', amount: 5 }],
  };

  const { state, address, demo, connectDemo, signAndSend } = useFoldexcWallet();

  const [selected, setSelected] = useState(profile.perks[1] ?? profile.perks[0]);
  const [customAmount, setCustomAmount] = useState('');
  const [asset, setAsset] = useState<'USDC' | 'SOL'>('USDC');
  const [message, setMessage] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [result, setResult] = useState<TransferResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const amount = customAmount ? Number(customAmount) : selected.amount;
  const validAddress = isValidSolanaAddress(profile.address);

  const payUri = useMemo(
    () =>
      buildSolanaPayUrl({
        recipient: validAddress ? profile.address : DEMO_WALLET.address,
        label: profile.name,
        message: message || `Support ${profile.name}`,
        amount,
        asset,
        mint: asset === 'USDC' ? CONFIG.usdcMint : undefined,
        reference: `foldexc-${username}-${Date.now().toString(36)}`,
      }),
    [profile, validAddress, message, amount, asset, username],
  );

  async function handlePay() {
    setError(null);
    if (state === 'disconnected') {
      connectDemo();
      return;
    }
    setStage('sending');
    setResult(null);
    try {
      const res = await executeTransfer({
        asset,
        amount,
        recipient: validAddress ? profile.address : DEMO_WALLET.address,
        message,
        onStage: (s) => {
          if (s === 'demo-signed') setStage('sent');
          if (s === 'confirmed') setStage('confirmed');
        },
      });
      setResult(res);
      setStage('confirmed');
    } catch (e) {
      setStage('error');
      setError((e as Error).message);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      {/* ── Profile card ──────────────────────────────────────────── */}
      <div className="surface overflow-hidden">
        <div className="px-6 pb-6 pt-6">
          <div className="flex items-start gap-4">
            <Avatar seed={profile.address} label={profile.name} size={64} className="rounded-lg" />
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-semibold tracking-tight text-gray-950 dark:text-gray-50">
                {profile.name}
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                {profile.bio}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="chip">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />@
                  {username}
                </span>
                <span className="chip capitalize">{CONFIG.network}</span>
                {demo && (
                  <span className="chip border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    <Sparkles className="h-3 w-3" aria-hidden="true" /> Demo Mode
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* ── Perks ─────────────────────────────────────────────── */}
          <div className="mt-6">
            <span className="label" id="perk-label">
              Choose an amount
            </span>
            <div className="grid gap-2 sm:grid-cols-3" role="group" aria-labelledby="perk-label">
              {profile.perks.map((p) => {
                const active = !customAmount && selected.label === p.label;
                return (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelected(p);
                      setCustomAmount('');
                    }}
                    className={`rounded-lg border p-3 text-left transition ${
                      active
                        ? 'border-gray-950 bg-gray-50 dark:border-gray-50 dark:bg-ink-850'
                        : 'border-[var(--surface-line)] hover:border-gray-300 dark:hover:border-gray-700'
                    }`}
                  >
                    <div className="text-sm font-semibold text-gray-950 dark:text-gray-50">
                      {p.label}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-gray-600 dark:text-gray-400">
                      ${p.amount.toFixed(2)} USDC
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-3">
              <label className="label" htmlFor="custom">
                Or enter a custom amount
              </label>
              <input
                id="custom"
                className="input"
                inputMode="decimal"
                placeholder="Enter an amount…"
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value.replace(/[^0-9.]/g, ''))}
              />
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <span className="label" id="asset-label">
                  Asset
                </span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="asset-label">
                  {(['USDC', 'SOL'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      aria-pressed={asset === a}
                      onClick={() => setAsset(a)}
                      className={`btn !py-2 text-sm ${
                        asset === a
                          ? 'bg-gray-950 text-gray-50 dark:bg-gray-50 dark:text-gray-950'
                          : 'border border-[var(--surface-line)] text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-ink-850'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="label" htmlFor="msg">
                  Message
                </label>
                <input
                  id="msg"
                  className="input"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Thank you!"
                />
              </div>
            </div>
          </div>

          {/* ── Status ────────────────────────────────────────────── */}
          {stage === 'idle' && (
            <button onClick={handlePay} className="btn-primary mt-6 w-full !py-2.5">
              <Heart className="h-4 w-4" aria-hidden="true" />
              {state === 'disconnected' ? 'Connect wallet & send' : `Send ${amount || ''} ${asset}`}
            </button>
          )}

          {stage !== 'idle' && !result && (
            <div
              className="mt-6 rounded-lg border border-[var(--surface-line)] bg-gray-50 p-5 text-center dark:bg-ink-950"
              role="status"
              aria-live="polite"
            >
              <Loader2
                className="mx-auto h-7 w-7 animate-spin text-gray-400"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium text-gray-950 dark:text-gray-50">
                {stage === 'sending'
                  ? 'Preparing the transaction…'
                  : 'Waiting for confirmation on Solana…'}
              </p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                Signing and sending a micropayment on {CONFIG.network}
              </p>
            </div>
          )}

          {result && (
            <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50/60 p-5 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <CheckCircle2
                className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-semibold text-gray-950 dark:text-gray-50">
                Payment of {amount} {asset} succeeded
              </p>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                The transaction was confirmed on Solana{result.demo ? ' (Demo Mode)' : ''}
              </p>
              <code className="mt-3 block break-all rounded-md border border-[#DCD6C8] bg-[#EBE6DA] p-2.5 font-mono text-[10px] text-[#4A4741] dark:border-[#2A2926] dark:bg-[#1E1D1A] dark:text-[#B6B0A4]">
                {result.signature}
              </code>
              <a
                href={result.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost mt-3 !py-2 text-xs"
              >
                View on Solana Explorer <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          )}

          {error && (
            <div
              className="mt-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
              role="alert"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {error}
            </div>
          )}

          <div className="mt-5 flex items-center justify-center gap-4 border-t border-[var(--surface-line)] pt-4 text-xs text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />{' '}
              Secured by x402
            </span>
            <span className="flex items-center gap-1.5">
              <Coffee className="h-3.5 w-3.5" aria-hidden="true" /> No sign-up required
            </span>
          </div>
        </div>
      </div>

      {/* ── QR ────────────────────────────────────────────────────── */}
      <div className="surface mt-6 p-6">
        <div className="mb-4 flex items-center gap-2">
          <QrCode className="h-4 w-4 text-gray-500" aria-hidden="true" />
          <h2 className="font-display text-[17px] font-semibold text-gray-950 dark:text-gray-50">
            Scan the QR code to pay from a mobile wallet
          </h2>
        </div>
        <SolanaPayQr value={payUri} label="Solana Pay transfer request" size={184} />
      </div>

      <div className="mt-6 text-center text-xs text-gray-500 dark:text-gray-400">
        Supported by{' '}
        <span className="font-semibold text-gray-800 dark:text-gray-200">FOLDEXC</span> ·{' '}
        <Link to="/" className="text-emerald-700 hover:underline dark:text-emerald-400">
          Open FOLDEXC
        </Link>
      </div>
    </div>
  );
}
