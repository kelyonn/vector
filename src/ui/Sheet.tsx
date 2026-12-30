import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** A panel that rises from the bottom. The browser handles focus, Escape and the backdrop. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Opening moves focus to the first button, so an input that wants it has to ask.
    const input = d.querySelector<HTMLInputElement>('[data-focus]');
    input?.focus();
    input?.select();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-in">
        <header>
          <h2>{title}</h2>
          <button type="button" className="quiet" onClick={onClose}>
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
