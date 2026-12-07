import { useState, type MouseEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { type RoundType } from 'game';
import { MISSING_TITLE_LABELS } from '@/lib/questionLabels';

/**
 * A question's title, worked out from its content, which gives it away, so
 * it shows as dots until asked. Hovering the dots shows an eye; pressing
 * either shows the title, with an eye beside it, and pressing either hides
 * it again. While `showAll` is on, every title shows, and hiding them all
 * hides this one too. With no title yet, it says what's missing.
 */
export function MaskedTitle({
  title,
  roundType,
  codename,
  showAll,
}: {
  title: string | null;
  roundType: RoundType;
  codename: string;
  showAll: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  // Hiding them all hides one shown on its own, too
  const [wasShowingAll, setWasShowingAll] = useState(showAll);
  if (showAll !== wasShowingAll) {
    setWasShowingAll(showAll);
    setRevealed(false);
  }

  if (!title) {
    return (
      <span className="truncate text-neutral-500">
        {MISSING_TITLE_LABELS[roundType]}
      </span>
    );
  }
  if (showAll) return <span className="truncate">{title}</span>;

  // In the bank, a click on a row opens the question; this one only toggles
  function toggle(event: MouseEvent) {
    event.stopPropagation();
    setRevealed((shown) => !shown);
  }

  // One button either way, so focus stays on it as it toggles. Padded like
  // the Show titles button, and pulled back by as much, so the dots and a
  // shown title start where a title does while all are shown
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={revealed ? undefined : `Show the title of ${codename}`}
      className="group -mx-2 -my-1 inline-flex min-w-0 max-w-[calc(100%+1rem)] items-center gap-1 rounded-md px-2 py-1 text-left hover:bg-neutral-100"
    >
      {revealed ? (
        <>
          <span className="truncate">{title}</span>
          {/* Read out with the title, which the button's name then includes */}
          <span className="sr-only">. Hide the title of {codename}</span>
          <EyeOff className="size-4 shrink-0 text-neutral-500" aria-hidden />
        </>
      ) : (
        <>
          <span className="text-neutral-500" aria-hidden>
            ••••••
          </span>
          <Eye
            className="size-4 shrink-0 text-neutral-500 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden
          />
        </>
      )}
    </button>
  );
}
