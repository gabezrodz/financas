import { useEffect, useRef } from 'react';
import { Icon } from './Icon.tsx';

export interface SaveSuccessPopupProps {
  open: boolean;
  title?: string;
  summary: string;
  onClose: () => void;
}

export function SaveSuccessPopup({
  open,
  title = 'Lançamento salvo!',
  summary,
  onClose,
}: SaveSuccessPopupProps) {
  const okBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    okBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop save-popup-backdrop"
      id="save-success-popup"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel save-popup-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-popup-title"
      >
        <div className="save-popup-icon" aria-hidden="true">
          <Icon name="check" size={26} />
        </div>
        <h2 id="save-popup-title" className="save-popup-title">
          {title}
        </h2>
        <p className="save-popup-summary">{summary}</p>
        <div className="save-popup-actions">
          <button
            ref={okBtnRef}
            type="button"
            className="btn btn-primary"
            id="save-popup-ok"
            onClick={onClose}
          >
            Continuar lançando
          </button>
        </div>
      </div>
    </div>
  );
}
