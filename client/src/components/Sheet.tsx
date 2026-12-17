import { useEffect, type ReactNode } from 'react';

type Props = { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean };

/** Pannello che sale dal basso su smartphone e appare al centro su schermi grandi. */
export function Sheet({ title, onClose, children, footer, wide }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-6">
      <div className="absolute inset-0 bg-stone-900/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative flex max-h-[94dvh] w-full flex-col rounded-t-3xl bg-white shadow-xl md:rounded-3xl ${wide ? 'md:max-w-3xl' : 'md:max-w-xl'}`}
      >
        <div className="flex items-center gap-3 border-b border-stone-100 px-5 py-3.5">
          <div className="min-w-0 flex-1 text-lg font-semibold">{title}</div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 text-xl text-stone-600"
            aria-label="Chiudi"
          >
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="border-t border-stone-100 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  );
}
