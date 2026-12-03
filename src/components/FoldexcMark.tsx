import { FoldexcLogo } from './FoldexcLogo';

export interface FoldexcMarkProps {
  /** Box size in pixels. */
  size?: number;
  className?: string;
  weight?: number;
}

/** Official FOLDEXC brand mark wrapper (delegates to FoldexcLogo). */
export function FoldexcMark({ size = 20, className = '' }: FoldexcMarkProps) {
  return <FoldexcLogo size={size} className={className} />;
}

/** Brand mark paired with the FOLDEXC wordmark. */
export function FoldexcWordmark({
  size = 20,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <FoldexcLogo size={size} />
      <span className="text-[15px] font-bold tracking-[0.04em] text-[var(--text-primary)]">
        FOLDEXC
      </span>
    </span>
  );
}
