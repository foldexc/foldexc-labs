export interface FoldexcLogoProps {
  /** Square size in px. Defaults to 24. */
  size?: number;
  className?: string;
}

/**
 * Official FOLDEXC brand mark: deep charcoal (#161513) rounded-square badge
 * with warm paper (#F3EFE6) pixel-geometric folder and forest-green (#1B4D2E)
 * accent square. Includes a subtle #2A2926 hairline border in Dark Mode.
 */
export function FoldexcLogo({ size = 24, className = '' }: FoldexcLogoProps) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#161513] dark:border dark:border-[#2A2926] ${className}`.trim()}
    >
      <img
        src="/logo.png"
        alt="FOLDEXC"
        width={size}
        height={size}
        className="h-full w-full object-cover"
      />
    </span>
  );
}
