/**
 * The FOLDEXC brand mark.
 *
 * A geometric "S" built from a single angular stroke: the horizontal
 * cap on the right, a diagonal down to the left, a vertical spine, and
 * a diagonal back out to the right. It reads as a stylised S and as a
 * market chart at the same time, which is the point — FOLDEXC is a
 * trading desk, not a chat app.
 *
 * The mark is deliberately *not* a sparkle or a robot. Those read as
 * "generic AI"; a crisp angular glyph reads as a financial instrument.
 */

/** Rendered size in pixels. */
export interface FoldexcMarkProps {
  /** Box size in pixels. */
  size?: number;
  /** The stroke colour. Defaults to `currentColor`. */
  className?: string;
  /** Stroke weight relative to the 24-unit viewBox. */
  weight?: number;
}

export function FoldexcMark({ size = 20, className = '', weight = 2.25 }: FoldexcMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M16.75 4.5H9.25L4.5 9.25v5.5L9.25 19.5h7.5"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap="square"
        strokeLinejoin="miter"
        strokeMiterlimit={4}
      />
      {/* The terminal tick — the mark's "quote" accent. */}
      <path
        d="M19.5 4.5v4"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap="square"
      />
    </svg>
  );
}

/**
 * The full lockup — the mark beside the wordmark.
 *
 * Used in the top bar and the left rail.
 */
export function FoldexcLockup({
  size = 20,
  className = '',
  showWordmark = true,
}: {
  size?: number;
  className?: string;
  showWordmark?: boolean;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <FoldexcMark size={size} />
      {showWordmark && (
        <span className="font-display text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          FOLDEXC
        </span>
      )}
    </span>
  );
}
