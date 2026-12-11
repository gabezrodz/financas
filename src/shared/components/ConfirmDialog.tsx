import { useEffect, useRef, type ReactNode } from 'react';
import { usePresence } from '../hooks/usePresence.ts';
import { Icon } from './Icon.tsx';
import type { IconName } from '../icons.ts';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  summary?: ReactNode;
  icon?: IconName;
  tone?: 'danger' | 'primary';
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  summary,
  icon = 'trash',
  tone = 'danger',
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const { mounted, visible } = usePresence(open, 200);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    cancelBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onCancelRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [busy, open]);

  if (!mounted) return null;

  const dataState = visible ? 'open' : 'closed';

  return (
    <div
      className="modal-backdrop"
      id="confirm-dialog"
      data-state={dataState}
      aria-hidden={!open || undefined}
      onClick={(e) => {
        if (open && !busy && e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="modal-panel save-popup"
        data-state={dataState}
        role={open ? 'alertdialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
      >
        <div className="save-popup-head">
          <span
            className={`confirm-dialog-icon${tone === 'danger' ? ' is-danger' : ''}`}
            aria-hidden="true"
          >
            <Icon name={icon} size={19} />
          </span>
          <div className="grow">
            <h2 id="confirm-dialog-title" className="card-title">{title}</h2>
            <p id="confirm-dialog-desc" className="note" style={{ marginTop: 2 }}>
              {description}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-icon btn-ghost"
            aria-label="Fechar"
            disabled={busy}
            onClick={onCancel}
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        {summary ? <div className="save-popup-summary">{summary}</div> : null}

        <div className="save-popup-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger-solid' : 'btn-primary'}${busy ? ' is-busy' : ''}`}
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => void onConfirm()}
          >
            {tone === 'danger' ? <Icon name="trash" size={14} /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
