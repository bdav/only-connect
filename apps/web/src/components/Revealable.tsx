import { type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * Something the host always sees, marked by whether the room has too.
 * Pressing it shows or hides it, when that can be done now.
 */
export function Revealable({
  revealed,
  label,
  onToggle,
  children,
}: {
  revealed: boolean;
  label: string;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const look = `flex h-full w-full flex-col gap-1 rounded-md border p-3 text-left ${
    revealed
      ? 'border-neutral-900 bg-white'
      : 'border-dashed border-neutral-300 bg-neutral-50 text-neutral-500'
  }`;
  // Pressable ones say what pressing does while hovered or focused, in the
  // status's place, so the card never changes size
  const swap = onToggle
    ? 'group-hover:hidden group-focus-visible:hidden'
    : undefined;
  const status = (
    <span className="mt-auto pt-1 text-xs">
      <span className={`inline-flex items-center gap-1 ${swap ?? ''}`}>
        {revealed ? (
          <>
            <Eye className="size-3.5" aria-hidden />
            Revealed
          </>
        ) : (
          <>
            <EyeOff className="size-3.5" aria-hidden />
            Hidden
          </>
        )}
      </span>
      {onToggle && (
        <span className="hidden items-center gap-1 text-neutral-950 group-hover:inline-flex group-focus-visible:inline-flex">
          {revealed ? (
            <>
              <EyeOff className="size-3.5" aria-hidden />
              Hide from the room
            </>
          ) : (
            <>
              <Eye className="size-3.5" aria-hidden />
              Show to the room
            </>
          )}
        </span>
      )}
    </span>
  );

  if (!onToggle) {
    return (
      <div className={look}>
        {children}
        {status}
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={revealed}
      onClick={onToggle}
      className={`${look} group cursor-pointer hover:border-solid hover:border-neutral-900 hover:shadow-sm`}
    >
      {children}
      {status}
    </button>
  );
}
