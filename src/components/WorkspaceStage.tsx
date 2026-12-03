import { useWorkspace, type WorkspaceId } from '../context/WorkspaceProvider';
import ChatWorkspace from '../pages/ChatWorkspace';
import NewsWorkspace from '../pages/NewsWorkspace';
import MarketsWorkspace from '../pages/MarketsWorkspace';
import ExploreWorkspace from '../pages/ExploreWorkspace';
import TradeWorkspace from '../pages/TradeWorkspace';
import PredictionsWorkspace from '../pages/PredictionsWorkspace';

/**
 * The six Solana-native workspace surfaces, keyed by id.
 *
 * The same component is reused in both the single and split layouts, so
 * switching panes never remounts the chat transcript.
 */
const SURFACES: Record<WorkspaceId, () => React.JSX.Element | null> = {
  chat: ChatWorkspace,
  news: NewsWorkspace,
  markets: MarketsWorkspace,
  explore: ExploreWorkspace,
  trade: TradeWorkspace,
  predictions: PredictionsWorkspace,
};

/**
 * Single-pane or split-pane stage.
 *
 * In split mode the chat always occupies one pane: if the active
 * workspace is the chat it stays left, otherwise the active workspace
 * goes left and the chat slides in on the right so a prompt is always
 * one keystroke away.
 */
export function WorkspaceStage() {
  const { workspace, split, splitWorkspace } = useWorkspace();

  if (!split) {
    const Surface = SURFACES[workspace];
    return <Surface />;
  }

  const left = workspace === 'chat' ? 'chat' : workspace;
  const right = left === 'chat' ? splitWorkspace : 'chat';
  const Left = SURFACES[left];
  const Right = SURFACES[right];

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col border-r border-[var(--surface-line)]">
        <Left />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <Right />
      </div>
    </div>
  );
}
