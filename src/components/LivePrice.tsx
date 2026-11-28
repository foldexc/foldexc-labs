import { useEffect, useRef, useState } from 'react';

/**
 * A price that flashes when it changes.
 *
 * eqn.news flashes the cell green when a price ticks up and red when
 * it ticks down, and fades the flash back over about a second. It is
 * a small detail, but it is the thing that makes a live table feel
 * alive rather than periodically refreshed, so it is worth doing
 * properly.
 *
 * The flash is driven by a CSS animation that is re-triggered by
 * changing the element's `key`, because restarting a CSS animation
 * requires the element to actually change.
 */

/** How a price moved. */
export type TickDirection = 'up' | 'down' | 'flat';

/**
 * The live price cell.
 *
 * `value` is the current price. When it changes, the cell flashes in
 * the direction of the move and then fades back to normal.
 */
export function LivePrice({
  value,
  format,
  className,
}: {
  value: number;
  /** How the number is rendered. */
  format: (value: number) => string;
  className?: string;
}) {
  const [flash, setFlash] = useState<TickDirection>('flat');
  const [key, setKey] = useState(0);
  const previous = useRef(value);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = value;

    // The first render has nothing to compare against.
    if (before === value) return;

    const direction: TickDirection =
      value > before ? 'up' : value < before ? 'down' : 'flat';

    setFlash(direction);
    // A new key restarts the CSS animation.
    setKey((k) => k + 1);

    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setFlash('flat');
      timer.current = null;
    }, 900);

    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [value]);

  return (
    <span
      key={key}
      className={`live-price ${flash === 'up' ? 'is-up' : flash === 'down' ? 'is-down' : ''} ${className ?? ''}`}
    >
      {format(value)}
    </span>
  );
}
