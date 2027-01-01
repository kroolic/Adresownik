import { Info, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

interface InfoPopoverProps {
  title: string;
  description: string;
  details?: string;
  tip?: string;
  align?: 'left' | 'right';
}

export function InfoPopover({
  title,
  description,
  details,
  tip,
  align = 'left',
}: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<'left' | 'right'>(align);
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverId = useId();

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const popoverWidth = 320;
    const spaceRight = window.innerWidth - rect.left;
    const spaceLeft = rect.right;
    if (align === 'left' && spaceRight < popoverWidth + 16 && spaceLeft > spaceRight) {
      setPlacement('right');
    } else if (align === 'right' && spaceLeft < popoverWidth + 16 && spaceRight > spaceLeft) {
      setPlacement('left');
    } else {
      setPlacement(align);
    }
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <span ref={containerRef} className="relative inline-flex items-center align-middle">
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={`Szczegółowy opis opcji: ${title}`}
        title="Kliknij, aby zobaczyć szczegółowy opis opcji"
        className={`inline-flex items-center justify-center p-1 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
          open
            ? 'text-blue-700 bg-blue-100/80 dark:text-sky-300 dark:bg-sky-900/50'
            : 'text-slate-400 hover:text-blue-700 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-sky-300 dark:hover:bg-slate-700/70'
        }`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`Opis opcji ${title}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={`info-popover-bubble absolute top-full mt-2 z-50 w-72 sm:w-80 max-w-[calc(100vw-2rem)] p-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 shadow-lg text-left text-xs leading-relaxed text-slate-700 dark:text-slate-200 space-y-2 ${
            placement === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="font-display text-xs font-semibold text-slate-900 dark:text-slate-50 leading-snug">
              {title}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
              }}
              aria-label="Zamknij opis"
              className="p-0.5 -mr-1 -mt-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-slate-700 dark:text-slate-200 font-normal">{description}</p>

          {details && (
            <p className="text-slate-600 dark:text-slate-300 font-normal border-t border-slate-100 dark:border-slate-700 pt-2">
              {details}
            </p>
          )}

          {tip && (
            <div className="px-2.5 py-1.5 rounded-md bg-blue-50/70 dark:bg-sky-950/60 border border-blue-200/70 dark:border-sky-800/70 text-[11px] text-blue-900 dark:text-sky-200 font-normal">
              <strong className="font-semibold">Wskazówka:</strong> {tip}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
