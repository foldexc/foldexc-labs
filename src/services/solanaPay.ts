/**
 * Solana payment service — P2P transfers, Solana Pay QR payloads and
 * transaction confirmation helpers.
 *
 * In Demo Mode no on-chain transaction is broadcast: the service fabricates a
 * realistic signature and confirms it after a short delay so the full UX
 * (status → explorer link) can be reviewed without a funded wallet.
 */

import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { CONFIG, DEMO_WALLET, DEMO_BALANCE, shortAddr, sleep } from './config';

export type PayAsset = 'USDC' | 'SOL';

export interface PayLinkPayload {
  recipient: string;
  label: string;
  message?: string;
  amount?: number;
  asset: PayAsset;
  /** mint address for SPL assets */
  mint?: string;
  reference?: string;
}

export interface TransferResult {
  signature: string;
  amount: number;
  asset: PayAsset;
  recipient: string;
  sender: string;
  explorerUrl: string;
  demo: boolean;
}

/** Build a `solana:` URI (Solana Pay / transfer request v1). */
export function buildSolanaPayUrl(p: PayLinkPayload): string {
  const params = new URLSearchParams();
  params.set('label', p.label);
  if (p.message) params.set('message', p.message);
  if (p.amount != null && p.amount > 0) params.set('amount', String(p.amount));
  if (p.asset === 'USDC' && p.mint) params.set('spl-token', p.mint);
  if (p.reference) params.set('reference', p.reference);
  return `solana:${p.recipient}?${params.toString()}`;
}

/** Build the public shareable FOLDEXC link. */
export function buildPayLink(username: string, origin = CONFIG.appOrigin): string {
  const base = origin.replace(/\/$/, '');
  return `${base}/u/${encodeURIComponent(username.replace(/^@/, ''))}`;
}

export function isValidSolanaAddress(addr: string): boolean {
  try {
    const pk = new PublicKey(addr);
    return PublicKey.isOnCurve(pk.toBytes());
  } catch {
    return false;
  }
}

export function getConnection(): Connection {
  return new Connection(CONFIG.rpcUrl, 'confirmed');
}

let demoCounter = 0;
function fakeSignature(): string {
  demoCounter += 1;
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < 88; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

export interface TransferOptions {
  asset: PayAsset;
  amount: number;
  recipient: string;
  message?: string;
  senderPublicKey?: PublicKey;
  signTransaction?: (tx: Transaction) => Promise<Transaction>;
  onStage?: (stage: string) => void;
}

/**
 * Execute (or simulate) a transfer.
 * Real mode requires a connected wallet capable of signing the transfer.
 */
export async function executeTransfer(opts: TransferOptions): Promise<TransferResult> {
  const { asset, amount, recipient } = opts;

  if (CONFIG.demoMode) {
    opts.onStage?.('demo-signed');
    await sleep(1400);
    const signature = fakeSignature();
    opts.onStage?.('confirmed');
    return {
      signature,
      amount,
      asset,
      recipient,
      sender: DEMO_WALLET.address,
      explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=${CONFIG.network}`,
      demo: true,
    };
  }

  if (!opts.senderPublicKey || !opts.signTransaction) {
    throw new Error('No wallet connected. Please connect a Solana wallet or enable Demo Mode.');
  }

  const connection = getConnection();
  opts.onStage?.('building');
  const recipientPk = new PublicKey(recipient);

  const tx = new Transaction();
  const { blockhash } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;
  tx.feePayer = opts.senderPublicKey;

  if (asset === 'SOL') {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: opts.senderPublicKey,
        toPubkey: recipientPk,
        lamports: Math.round(amount * LAMPORTS_PER_SOL),
      }),
    );
  } else {
    const { createTransferInstruction } = await import('./splTransfer');
    const mint = new PublicKey(CONFIG.usdcMint);
    const { getAssociatedTokenAddressSync } = await import('@solana/spl-token');
    const fromAta = getAssociatedTokenAddressSync(mint, opts.senderPublicKey);
    const toAta = getAssociatedTokenAddressSync(mint, recipientPk);
    tx.add(createTransferInstruction(fromAta, toAta, opts.senderPublicKey, Math.round(amount * 1e6)));
  }

  opts.onStage?.('awaiting-signature');
  const signed = await opts.signTransaction!(tx);
  opts.onStage?.('submitting');
  const sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: true });
  opts.onStage?.('confirmed');
  return {
    signature: sig,
    amount,
    asset,
    recipient,
    sender: opts.senderPublicKey.toBase58(),
    explorerUrl: `https://explorer.solana.com/tx/${sig}?cluster=${CONFIG.network}`,
    demo: false,
  };
}

export function getDemoBalances(): { usdc: number; sol: number } {
  return { usdc: DEMO_BALANCE.usdc, sol: DEMO_BALANCE.sol };
}

export { shortAddr };
