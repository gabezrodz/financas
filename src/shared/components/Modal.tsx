import { useEffect, useRef, type ReactNode } from 'react';
import { attachSheetDragDismiss } from '../modal.ts';
import { usePresence } from '../hooks/usePresence.ts';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  role?: 'dialog' | 'menu';
  sheet?: boolean;
  id?: string;
  panelClassName?: string;
  children: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  ariaLabel,
  ariaLabelledBy,
  role = 'dialog',
  sheet = false,
  id,
  panelClassName = '',
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { mounted, visible } = usePresence(open, sheet ? 260 : 210);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || !sheet || !panelRef.current) return;
    return attachSheetDragDismiss(panelRef.current, () => onCloseRef.current());
  }, [open, sheet, mounted]);

  if (!mounted) return null;

  const headingId = ariaLabelledBy || (title ? `${id || 'modal'}-title` : undefined);
  const dataState = visible ? 'open' : 'closed';

  return (
    <div
      id={id}
      className={`modal-backdrop${sheet ? ' sheet-backdrop' : ''}`}
      data-state={dataState}
      aria-hidden={!open || undefined}
      onClick={(e) => {
        if (open && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`modal-panel${sheet ? ' sheet-panel' : ''}${panelClassName ? ` ${panelClassName}` : ''}`}
        data-state={dataState}
        role={open ? role : undefined}
        aria-modal={open && role === 'dialog' ? true : undefined}
        aria-label={ariaLabel}
        aria-labelledby={headingId}
      >
        {sheet ? <div className="sheet-handle" aria-hidden="true" /> : null}
        {title ? (
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2 id={headingId} className="card-title">{title}</h2>
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fechar">
              Fechar
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
