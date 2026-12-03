import { FoldexcLogo } from './FoldexcLogo';

export interface FoldexcMascotProps {
  /** Rendered width & height in pixels. */
  size?: number;
  className?: string;
}

/** Official FOLDEXC brand mark wrapper (delegates to FoldexcLogo). */
export function FoldexcMascot({ size = 24, className = '' }: FoldexcMascotProps) {
  return <FoldexcLogo size={size} className={className} />;
}
