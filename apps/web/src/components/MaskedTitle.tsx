import { useState, type MouseEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * A question's private title, which can give it away, so it shows as dots
 * until asked. Hovering the dots shows an eye; pressing either shows the
 * title, and an eye that stays beside it hides it again. While `showAll`
 * is on, every title shows, and hiding them all hides this one too.
 */
export function MaskedTitle({
  title,
  codename,
  showAll,
}: {
  title: string | null;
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

  if (!title) return null;
  if (showAll) return <span className="truncate">{title}</span>;

  // In the bank, a click on a row opens the question; this one only toggles
  function toggle(event: MouseEvent) {
    event.stopPropagation();
    setRevealed((shown) => !shown);
  }

  if (revealed) {
    return (
      <span className="inline-flex min-w-0 items-center gap-1">
        <span className="truncate">{title}</span>
        <button
          type="button"
          onClick={toggle}
          aria-label={`Hide the title of ${codename}`}
          className="shrink-0 rounded-md p-1 text-neutral-500 hover:bg-neutral-100"
        >
          <EyeOff className="size-4" aria-hidden />
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Show the title of ${codename}`}
      // Padded like the Show titles button, and pulled back by as much, so
      // the dots still start where a shown title does
      className="group -mx-2 -my-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-500 hover:bg-neutral-100"
    >
      <span aria-hidden>••••••</span>
      <Eye
        className="size-4 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        aria-hidden
      />
    </button>
  );
}
