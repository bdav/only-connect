import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * A dialog over the page, which can't be used until it closes; rendering it
 * opens it. The browser moves focus into it, and back to where it was once
 * it's gone: whatever opens it takes the focus first, as Safari doesn't focus
 * a button that's clicked. Escape and a press on the backdrop ask to close it,
 * except while it's `busy`.
 */
export function ModalDialog({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Selecting a field's text can end outside the dialog, which isn't a press
  // on the backdrop, though the click that follows looks like one
  const pressedBackdrop = useRef(false);

  // Closed while it's still on the page, as that's what gives focus back
  useLayoutEffect(() => {
    const shown = dialog.current!;
    shown.showModal();
    return () => shown.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Closing is the page's to do, by no longer rendering it
        event.preventDefault();
        if (!busy) onClose();
      }}
      // A browser may close it itself on a second Escape, whatever is said
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (busy) event.currentTarget.showModal();
        else onClose();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const onBackdrop = event.target === event.currentTarget;
        if (onBackdrop && pressedBackdrop.current && !busy) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg bg-white shadow-xl backdrop:bg-black/50"
    >
      {/* Fills the dialog, so only the backdrop's presses land on it itself */}
      <div className="p-6">
        <h2 id={titleId} className="text-xl font-semibold">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
