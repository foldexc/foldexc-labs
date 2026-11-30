/**
 * 1-Bit Retro OS Pixel Folder/Document Mascot for FOLDEXC AI.
 *
 * Rendered on a crisp 16x16 pixel grid with `shape-rendering="crispEdges"`
 * so every pixel edge stays razor-sharp at any scale.
 */

export interface FoldexcMascotProps {
  /** Rendered width & height in pixels. */
  size?: number;
  className?: string;
}

export function FoldexcMascot({ size = 24, className = '' }: FoldexcMascotProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* Classic Mac folder tab + body outline (#181818 in light, currentColor/ink) */}
      {/* Top tab */}
      <rect x="2" y="2" width="5" height="1" fill="#181818" />
      <rect x="1" y="3" width="1" height="10" fill="#181818" />
      <rect x="7" y="3" width="1" height="1" fill="#181818" />
      <rect x="8" y="4" width="6" height="1" fill="#181818" />
      <rect x="14" y="5" width="1" height="8" fill="#181818" />
      <rect x="2" y="13" width="12" height="1" fill="#181818" />

      {/* Inner paper fill */}
      <rect x="2" y="3" width="5" height="1" fill="#DFDDD4" />
      <rect x="2" y="4" width="6" height="1" fill="#DFDDD4" />
      <rect x="2" y="5" width="12" height="1" fill="#181818" />
      <rect x="2" y="6" width="12" height="7" fill="#F4F3EE" />

      {/* Cute 1-bit pixel eyes & smile */}
      <rect x="5" y="8" width="1" height="2" fill="#181818" />
      <rect x="10" y="8" width="1" height="2" fill="#181818" />
      <rect x="6" y="11" width="4" height="1" fill="#181818" />

      {/* Subtle corner pixel highlight */}
      <rect x="3" y="7" width="1" height="1" fill="#DFDDD4" />
    </svg>
  );
}
