import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';

/** Botão flutuante de adicionar, só no celular. Fica fora da página para não herdar animações dela. */
const Fab = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(({ label, ...props }, ref) =>
  createPortal(
    <button
      ref={ref}
      type="button"
      aria-label={label}
      {...props}
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-black/30 transition-transform active:scale-95 disabled:opacity-50 sm:hidden"
    >
      <Plus className="h-6 w-6" />
    </button>,
    document.body,
  ));
Fab.displayName = 'Fab';
export default Fab;
