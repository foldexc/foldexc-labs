import { type ReactNode } from 'react';
import { useWorkspace } from '../context/WorkspaceProvider';
import { RightRail } from './RightRail';
import { CommandBar } from './CommandBar';
import { MarketTicker } from './MarketTicker';
import { TokenDetailModal } from './TokenDetailModal';
import { TopNav } from './TopNav';

/* ────────────────────────────────────────────────────────────────────
   App shell
   ──────────────────────────────────────────────────────────────────── */

/**
 * The unified command workspace.
 *
 * Two columns with a clear job each:
 *
 *   centre — the active surface (what am I reading?)
 *   right  — live pulse and quick trade (what is happening?)
 *
 * The old left navigation rail is gone. Five links and a search box
 * fit comfortably in a 54px top bar, and reclaiming a 248px column
 * gives the candlestick chart, the order book and the news feed the
 * horizontal room they actually need.
 *
 * The AI command bar floats over the bottom of the centre column, so a
 * question can be asked without ever leaving the page.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { tokenModalSymbol, closeTokenModal, split, workspace } = useWorkspace();

  /**
   * The trading terminal owns the whole canvas.
   *
   * The terminal already carries a market ladder (zone 3) and an
   * execution ticket (zone 4), so the app shell's right rail would
   * duplicate both and squeeze the candlestick chart down to a third
   * of the width. The floating command bar would also cover the bottom
   * of the order book. Both are hidden while the terminal is the whole
   * surface — in split mode they come back, because the chat pane is
   * one of the two columns then.
   */
  const terminalFullBleed = workspace === 'trade' && !split;

  /**
   * The newswire owns its own right rail.
   *
   * The News page is a 1:1 clone of eqn.news' three-column newswire —
   * a 220px channel rail, a wide timeline and a 290px market rail —
   * and eqn's timeline is 776px wide. The app shell's own right rail
   * would take 320px of that away and squeeze the timeline down to
   * 512px, which is not the layout being cloned.
   *
   * The News page's own market rail carries the same information the
   * shell's rail does — the heatmap, the movers and the watchlist are
   * all still one click away — so nothing is lost by hiding it there.
   */
  const newswireFullBleed = workspace === 'news' && !split;

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--surface-canvas)]">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopNav />
        <MarketTicker />

        {/* The content row. `min-h-0` lets the centre column scroll
            inside the fixed-height shell instead of pushing the header
            off-screen. */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {children}
          </main>

          {/* The command bar floats over the bottom of the centre
              column. It is absolutely positioned so it stays put while
              the page content scrolls underneath it. */}
          {!terminalFullBleed && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 px-4 pb-3">
              <div className="pointer-events-auto mx-auto max-w-2xl">
                <CommandBar />
              </div>
            </div>
          )}

          {!terminalFullBleed && !newswireFullBleed && <RightRail />}
        </div>
      </div>

      {/* The token detail modal — one surface for every coin click in
          the app. It lives above the shell so it is never clipped by
          the scroll containers around it. */}
      <TokenDetailModal symbol={tokenModalSymbol} onClose={closeTokenModal} />
    </div>
  );
}
