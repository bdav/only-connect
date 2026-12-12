import { type ReactNode, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

/** As `duration-200` below. */
const SLIDE_MS = 200;

/**
 * Slides its children open and shut, to their own height. Once shut, they're
 * kept until the slide ends, but hidden from assistive tech and the keyboard
 * straight away. With reduced motion it opens and shuts at once.
 */
export function SlideOpen({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);

  useEffect(() => {
    if (open) return;
    const timer = setTimeout(() => setPresent(false), SLIDE_MS);
    return () => clearTimeout(timer);
  }, [open]);

  if (!present) return null;
  return (
    <div
      aria-hidden={!open}
      inert={!open}
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
        // From shut, as it first appears, so opening slides too
        'starting:grid-rows-[0fr] starting:opacity-0',
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
      )}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
