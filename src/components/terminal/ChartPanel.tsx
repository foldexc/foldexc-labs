import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CandlestickChart,
  ChevronDown,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Maximize2,
  Newspaper,
  Pencil,
  Redo2,
  Ruler,
  Settings2,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Zap,
  ZoomIn,
} from 'lucide-react';
import {
  TIMEFRAME_LABEL,
  TERMINAL_TIMEFRAMES,
  type Candle,
  type ExecutionMode,
  type TerminalTimeframe,
} from '../../services/tradingTerminal';
import { CandleChart } from './CandleChart';

/**
 * Zone 2 — the Pro TradingView-style centre chart frame.
 *
 * Includes a 38px left vertical drawing rail, top editorial toolbar
 * (timeframes, chart type, fx Indicators, Price/MCap, annotations,
 * undo/redo, News pill, quick actions), in-canvas legend overlay,
 * and bottom range/clock/scale footer bar.
 */

export interface TerminalNewsEvent {
  time: number;
  title: string;
  source: string;
  url?: string;
}

export interface ChartPanelProps {
  symbol: string;
  mode?: ExecutionMode;
  candles: Candle[];
  livePrice: number;
  timeframe: TerminalTimeframe;
  onTimeframeChange: (tf: TerminalTimeframe) => void;
  newsEvents: TerminalNewsEvent[];
  onEventClick: (event: TerminalNewsEvent) => void;
}

type DrawingTool =
  | 'crosshair'
  | 'trend'
  | 'channel'
  | 'brush'
  | 'text'
  | 'ruler'
  | 'zoom';

const RANGE_JUMPS: Array<{ label: string; tf: TerminalTimeframe }> = [
  { label: '1Y', tf: '1d' },
  { label: '1M', tf: '4h' },
  { label: '1W', tf: '1h' },
  { label: '1D', tf: '15m' },
];

export function ChartPanel({
  symbol,
  candles,
  livePrice,
  timeframe,
  onTimeframeChange,
  newsEvents,
  onEventClick,
}: ChartPanelProps) {
  const [showEvents, setShowEvents] = useState(true);
  const [unitMode, setUnitMode] = useState<'price' | 'mcap'>('price');
  const [chartType, setChartType] = useState<'candles' | 'hollow' | 'line'>('candles');
  const [showIndicators, setShowIndicators] = useState(false);
  const [scaleMode, setScaleMode] = useState<'auto' | 'log' | 'pct'>('auto');
  const [activeTool, setActiveTool] = useState<DrawingTool>('crosshair');
  const [magnet, setMagnet] = useState(false);
  const [locked, setLocked] = useState(false);
  const [drawingLines, setDrawingLines] = useState<number[]>([]);
  const [chartRev, setChartRev] = useState(0);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('en-US', { hour12: false }),
  );

  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString('en-US', { hour12: false }));
    }, 1_000);
    return () => window.clearInterval(id);
  }, []);

  const eventTimes = useMemo(
    () => (showEvents ? newsEvents.map((e) => e.time) : []),
    [newsEvents, showEvents],
  );

  const canPlaceDrawing =
    !locked &&
    (activeTool === 'trend' ||
      activeTool === 'channel' ||
      activeTool === 'ruler' ||
      activeTool === 'brush');

  const railButtons: Array<{
    id: DrawingTool;
    icon: typeof Crosshair;
    label: string;
  }> = [
    { id: 'crosshair', icon: Crosshair, label: 'Crosshair' },
    { id: 'trend', icon: TrendingUp, label: 'Support / Trend Line' },
    { id: 'channel', icon: SlidersHorizontal, label: 'Price Channel / Fib' },
    { id: 'brush', icon: Pencil, label: 'Horizontal Marker' },
    { id: 'text', icon: Type, label: 'Text Annotation' },
    { id: 'ruler', icon: Ruler, label: 'Price Range Ruler' },
    { id: 'zoom', icon: ZoomIn, label: 'Zoom In' },
  ];

  return (
    <section
      ref={sectionRef}
      className="flex min-h-0 flex-1 flex-col [background:var(--term-panel)]"
      aria-label={`${symbol} price chart`}
    >
      {/* ── Top Chart Toolbar ────────────────────────────────────── */}
      <div
        className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b px-3 py-1.5
          [border-color:var(--term-line)]"
      >
        {/* Timeframes */}
        <div className="inline-flex items-center gap-0.5 rounded-full p-0.5 [background:var(--term-sunken)]">
          {TERMINAL_TIMEFRAMES.map((tf) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                data-active={active}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all duration-150 ${
                  active
                    ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                    : 'border-transparent [color:var(--term-fg-3)] hover:[color:var(--term-fg)]'
                }`}
              >
                {TIMEFRAME_LABEL[tf]}
              </button>
            );
          })}
        </div>

        {/* Chart type toggle */}
        <button
          type="button"
          onClick={() =>
            setChartType((t) =>
              t === 'candles' ? 'hollow' : t === 'hollow' ? 'line' : 'candles',
            )
          }
          title="Switch chart type (Candles / Hollow / Line)"
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize transition-colors [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]"
        >
          <CandlestickChart className="h-3 w-3" aria-hidden="true" />
          <span>{chartType}</span>
        </button>

        {/* fx Indicators toggle */}
        <button
          type="button"
          onClick={() => setShowIndicators((v) => !v)}
          aria-pressed={showIndicators}
          title="Toggle EMA 20 / EMA 50 indicators"
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
            showIndicators
              ? 'border-[#1B4D2E] bg-[#1B4D2E]/10 text-[#1B4D2E] dark:border-[#4ADE80] dark:text-[#4ADE80]'
              : '[border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]'
          }`}
        >
          <span className="font-serif italic font-bold">fx</span>
          <span>Indicators</span>
        </button>

        {/* Price / MCap toggle */}
        <button
          type="button"
          onClick={() => setUnitMode((u) => (u === 'price' ? 'mcap' : 'price'))}
          title="Switch between Price and MCap view"
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]"
        >
          <span>{unitMode === 'price' ? 'Price' : 'MCap'}</span>
          <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
        </button>

        {/* Hide / Show annotations toggle */}
        <button
          type="button"
          onClick={() => setShowEvents((v) => !v)}
          aria-pressed={!showEvents}
          title="Toggle chart annotations"
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
            !showEvents
              ? 'border-[#1B4D2E] bg-[#1B4D2E]/10 text-[#1B4D2E] dark:border-[#4ADE80] dark:text-[#4ADE80]'
              : '[border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]'
          }`}
        >
          {showEvents ? (
            <EyeOff className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Eye className="h-3 w-3" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">
            {showEvents ? 'Hide annotations' : 'Show annotations'}
          </span>
        </button>

        {/* Undo / Redo */}
        <div className="hidden items-center gap-0.5 md:flex">
          <button
            type="button"
            onClick={() => setDrawingLines((lines) => lines.slice(0, -1))}
            title="Undo last drawing"
            aria-label="Undo"
            className="flex h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <Undo2 className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setChartRev((r) => r + 1)}
            title="Redo / refresh chart"
            aria-label="Redo"
            className="flex h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <Redo2 className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>

        {/* Right controls: News pill + Quick Trade + Settings + Fullscreen + Snapshot */}
        <div className="ml-auto flex items-center gap-1">
          {newsEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEvents((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)]"
              title="Toggle news markers on the chart"
            >
              <Newspaper className="h-3 w-3" aria-hidden="true" />
              <span>News ({newsEvents.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowIndicators((v) => !v)}
            title="Quick Trade Overlay"
            aria-label="Quick Trade"
            className="flex h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <Zap className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowIndicators((v) => !v)}
            title="Chart settings"
            aria-label="Chart settings"
            className="hidden h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)] sm:flex"
          >
            <Settings2 className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!document.fullscreenElement) {
                void sectionRef.current?.requestFullscreen?.().catch(() => undefined);
              } else {
                void document.exitFullscreen?.().catch(() => undefined);
              }
            }}
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
            className="flex h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setChartRev((r) => r + 1)}
            title="Capture chart snapshot"
            aria-label="Capture chart snapshot"
            className="flex h-6 w-6 items-center justify-center rounded-full [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            <Camera className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ── Main Chart Body: 38px Left Drawing Rail + Canvas ─────── */}
      <div className="flex min-h-0 flex-1">
        {/* Left Vertical Drawing Rail */}
        <div
          className="flex w-[38px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r py-2
            [background:var(--term-panel)] [border-color:var(--term-line)]"
          aria-label="Chart drawing tools"
        >
          {railButtons.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                title={tool.label}
                aria-label={tool.label}
                aria-pressed={active}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                  active
                    ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                    : 'border-transparent [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            );
          })}

          <span className="my-0.5 h-px w-5 [background:var(--term-line)]" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setMagnet((v) => !v)}
            aria-pressed={magnet}
            title="Magnet mode"
            aria-label="Magnet mode"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
              magnet
                ? 'bg-[#1B4D2E]/15 text-[#1B4D2E] dark:text-[#4ADE80]'
                : '[color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setLocked((v) => !v)}
            aria-pressed={locked}
            title="Lock drawings"
            aria-label="Lock drawings"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
              locked
                ? 'bg-[#1B4D2E]/15 text-[#1B4D2E] dark:text-[#4ADE80]'
                : '[color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]'
            }`}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setShowEvents((v) => !v)}
            title={showEvents ? 'Hide annotations' : 'Show annotations'}
            aria-label="Toggle annotations"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg [color:var(--term-fg-3)] hover:[background:var(--term-sunken)] hover:[color:var(--term-fg)]"
          >
            {showEvents ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setDrawingLines([])}
            title="Clear all drawings"
            aria-label="Clear all drawings"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg [color:var(--term-fg-3)] hover:text-[#DC2626]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* SVG Chart Canvas */}
        <div key={chartRev} className="min-w-0 min-h-0 flex-1 overflow-hidden p-1">
          <CandleChart
            candles={candles}
            eventTimes={eventTimes}
            livePrice={livePrice}
            symbol={symbol}
            timeframe={timeframe}
            chartType={chartType}
            showIndicators={showIndicators}
            scaleMode={scaleMode}
            drawingLines={drawingLines}
            onPlaceLine={
              canPlaceDrawing
                ? (price) => setDrawingLines((prev) => [...prev, price])
                : undefined
            }
            onEventClick={(t) => {
              const hit = newsEvents.find((e) => e.time === t);
              if (hit) onEventClick(hit);
            }}
            height="fill"
          />
        </div>
      </div>

      {/* ── Bottom Chart Footer Bar ──────────────────────────────── */}
      <div
        className="flex h-8 shrink-0 items-center justify-between gap-2 border-t px-3 text-[11px]
          [background:var(--term-panel)] [border-color:var(--term-line)] [color:var(--term-fg-3)]"
      >
        {/* Left: Range jump buttons + Calendar */}
        <div className="flex items-center gap-1">
          {RANGE_JUMPS.map((r) => {
            const active = timeframe === r.tf;
            return (
              <button
                key={r.label}
                type="button"
                onClick={() => onTimeframeChange(r.tf)}
                className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold transition-colors ${
                  active
                    ? 'bg-[#E5E0D5] text-[#181816] dark:bg-[#262522] dark:text-[#F2EFE9]'
                    : 'hover:[color:var(--term-fg)]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
          <span className="ml-1 inline-flex items-center [color:var(--term-fg-3)]" title="Time range">
            <Calendar className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>

        {/* Right: + QUICK ORDER, live UTC+7 clock, and % / log / auto scale toggles */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (livePrice > 0) setDrawingLines((prev) => [...prev, livePrice]);
            }}
            className="hidden rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors [border-color:var(--term-line)] [color:var(--term-fg-2)] hover:[background:var(--term-sunken)] sm:inline-flex"
            title="Mark current price on chart"
          >
            + QUICK ORDER
          </button>

          <span className="term-num hidden text-[10.5px] md:inline">
            {clock} UTC+7
          </span>

          <div className="flex items-center gap-0.5">
            {(['pct', 'log', 'auto'] as const).map((m) => {
              const active = scaleMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setScaleMode(m)}
                  aria-pressed={active}
                  className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors ${
                    active
                      ? 'border-[#1B4D2E] bg-[#E2E6DC] text-[#1B4D2E] dark:border-[#4ADE80]/60 dark:bg-[#1D2620] dark:text-[#86EFAC]'
                      : 'border-transparent hover:[color:var(--term-fg)]'
                  }`}
                >
                  {m === 'pct' ? '%' : m}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
