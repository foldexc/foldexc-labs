import type { OpenOrder, OpenPosition } from '../components/terminal/LedgerDrawer';
import type { TradeRecord } from '../components/terminal/ExecutionPanel';

export const DEVNET_STATE_KEY = 'foldexc_devnet_state_v1';
export const DEVNET_SANDBOX_RESET_EVENT = 'foldexc:sandbox-reset';

export const DEFAULT_DEVNET_USDC = 2500;
export const DEFAULT_DEVNET_SOL = 12.5;

export interface PersistedPredictionPosition {
  id: string;
  eventId: string;
  symbol: string;
  question: string;
  side: 'yes' | 'no';
  shares: number;
  avgPrice: number;
  costUsdc: number;
  currentPrice: number;
  openedAt: number;
  txHash: string;
}

export interface DevnetSandboxState {
  usdc: number;
  sol: number;
  spotBalances: Record<string, number>;
  positions: OpenPosition[];
  openOrders: OpenOrder[];
  tradeHistory: TradeRecord[];
  predictionPositions: PersistedPredictionPosition[];
}

export function getDefaultDevnetSandboxState(): DevnetSandboxState {
  return {
    usdc: DEFAULT_DEVNET_USDC,
    sol: DEFAULT_DEVNET_SOL,
    spotBalances: { SOL: DEFAULT_DEVNET_SOL },
    positions: [],
    openOrders: [],
    tradeHistory: [],
    predictionPositions: [],
  };
}

export function loadDevnetSandboxState(): DevnetSandboxState {
  const defaults = getDefaultDevnetSandboxState();
  try {
    const raw = localStorage.getItem(DEVNET_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<DevnetSandboxState>;
    const usdc =
      typeof parsed.usdc === 'number' && Number.isFinite(parsed.usdc) && parsed.usdc >= 0
        ? parsed.usdc
        : defaults.usdc;
    const sol =
      typeof parsed.sol === 'number' && Number.isFinite(parsed.sol) && parsed.sol >= 0
        ? parsed.sol
        : defaults.sol;
    const spotBalances =
      parsed.spotBalances && typeof parsed.spotBalances === 'object'
        ? { ...parsed.spotBalances, SOL: typeof parsed.spotBalances.SOL === 'number' ? parsed.spotBalances.SOL : sol }
        : { SOL: sol };
    return {
      usdc,
      sol,
      spotBalances,
      positions: Array.isArray(parsed.positions) ? parsed.positions : [],
      openOrders: Array.isArray(parsed.openOrders) ? parsed.openOrders : [],
      tradeHistory: Array.isArray(parsed.tradeHistory) ? parsed.tradeHistory : [],
      predictionPositions: Array.isArray(parsed.predictionPositions) ? parsed.predictionPositions : [],
    };
  } catch {
    return defaults;
  }
}

export function saveDevnetSandboxState(patch: Partial<DevnetSandboxState>): DevnetSandboxState {
  const current = loadDevnetSandboxState();
  const next: DevnetSandboxState = {
    ...current,
    ...patch,
  };
  if (patch.spotBalances && typeof patch.spotBalances.SOL === 'number') {
    next.sol = patch.spotBalances.SOL;
  }
  try {
    localStorage.setItem(DEVNET_STATE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function resetDevnetSandboxState(): DevnetSandboxState {
  const defaults = getDefaultDevnetSandboxState();
  try {
    localStorage.setItem(DEVNET_STATE_KEY, JSON.stringify(defaults));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DEVNET_SANDBOX_RESET_EVENT));
  }
  return defaults;
}
