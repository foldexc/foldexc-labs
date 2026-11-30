/**
 * GamePay SDK — merchant checkout primitives.
 *
 * The SDK exposes a single embeddable component (`<FoldexcCheckoutButton />`)
 * so game developers can sell in-game items for USDC on Solana without
 * writing a single line of smart contract.
 */

import { CONFIG, sleep } from './config';

export interface GameItem {
  id: string;
  name: string;
  description: string;
  priceUsdc: number;
  /** rarity tier used for the visual treatment */
  tier: 'common' | 'rare' | 'epic' | 'legendary';
  perks: string[];
}

export const GAME_ITEMS: GameItem[] = [
  {
    id: 'diamond-pack',
      name: 'Diamond Pack',
    description: '2,500 Diamonds + the Excalibur skin for 30 days',
    priceUsdc: 9.99,
    tier: 'legendary',
    perks: ['2,500 Diamonds', 'Exclusive Excalibur skin', '+20% XP for 7 days', 'Cross-device support'],
  },
  {
    id: 'plasma-rifle',
    name: 'Plasma Rifle Mk-VII',
    description: 'Rank S weapon, 42 damage, requires Level 20',
    priceUsdc: 4.5,
    tier: 'epic',
    perks: ['42 damage', 'Unlimited ammo', '+30% durability', 'Holographic skin'],
  },
  {
    id: 'season-pass',
    name: 'Season Pass S12',
    description: 'Clear 100 seasonal levels with exclusive rewards',
    priceUsdc: 19.0,
    tier: 'rare',
    perks: ['+100 levels', 'Weekly exclusive skin', 'Battle pass bonus', 'Early access server'],
  },
  {
    id: 'starter-coins',
    name: 'Starter Coins',
    description: '5,000 in-game coins to upgrade right away',
    priceUsdc: 1.99,
    tier: 'common',
    perks: ['5,000 coins', 'Applied instantly', 'No extra confirmation'],
  },
];

export interface CheckoutSession {
  id: string;
  item: GameItem;
  reference: string;
  createdAt: string;
  status: 'pending' | 'paid' | 'failed';
  priceUsdc: number;
  network: string;
  payTo: string;
  /** Solana Pay transfer-request URI for the QR code */
  solanaPayUri: string;
}

export interface CheckoutResult {
  session: CheckoutSession;
  signature?: string;
  explorerUrl?: string;
  demo: boolean;
  gameDelivery: { grantId: string; deliveredAt: string; entitlements: string[] };
}

function fakeSignature(): string {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let out = '';
  for (let i = 0; i < 88; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
}

/** Create a checkout session for a game item. */
export async function createCheckoutSession(itemId: string, wallet?: string): Promise<CheckoutSession> {
  const item = GAME_ITEMS.find((i) => i.id === itemId) ?? GAME_ITEMS[0];
  await sleep(350);
  const reference = `gm_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const payTo = wallet ?? '2wHkF9kjHUbXvZQ9SDRrupQQhweGB1zvYy4YzeDFWVfZ';
  const params = new URLSearchParams();
  params.set('label', item.name);
  params.set('message', `FOLDEXC GamePay — ${item.name}`);
  params.set('amount', String(item.priceUsdc));
  params.set('spl-token', CONFIG.usdcMint);
  params.set('reference', reference);
  return {
    id: `cs_${reference}`,
    item,
    reference,
    createdAt: new Date().toISOString(),
    status: 'pending',
    priceUsdc: item.priceUsdc,
    network: CONFIG.network,
    payTo,
    solanaPayUri: `solana:${payTo}?${params.toString()}`,
  };
}

/** Simulate (or await) the payment and deliver the in-game entitlements. */
export async function completeCheckout(session: CheckoutSession): Promise<CheckoutResult> {
  await sleep(1500);
  const signature = fakeSignature();
  return {
    session: { ...session, status: 'paid' },
    signature,
    explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=${CONFIG.network}`,
    demo: true,
    gameDelivery: {
      grantId: `grant_${session.reference}`,
      deliveredAt: new Date().toISOString(),
      entitlements: session.item.perks,
    },
  };
}

/** The 5-line embed snippet surfaced in the GamePay docs page. */
export function embedSnippet(itemId = 'diamond-pack'): string {
  return `import { FoldexcCheckoutButton } from '@foldexc/gamepay-sdk';

<FoldexcCheckoutButton item="${itemId}" amount={9.99} asset="USDC"
  onPaid={(grant) => grant.entitlements} />`;
}
