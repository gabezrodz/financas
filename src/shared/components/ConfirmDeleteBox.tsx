import { useState } from 'react';
import { Icon } from './Icon.tsx';

export interface ConfirmDeleteBoxProps {
  title: string;
  description: string;
  expectedText: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export function ConfirmDeleteBox({
  title,
  description,
  expectedText,
  confirmLabel = 'Confirmar exclusão',
  cancelLabel = 'Cancelar',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDeleteBoxProps) {
  const [typed, setTyped] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const normalizedExpected = expectedText.trim().toLowerCase();
  const isMatch = typed.trim().toLowerCase() === normalizedExpected;
  const isBusy = busy || submitting;

  async function handleConfirm() {
    if (!isMatch || isBusy) return;
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="danger-box" role="region" aria-label={title}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Icon name="alert" size={16} />
        <strong>{title}</strong>
      </div>
      <p className="note" style={{ margin: '6px 0 10px' }}>
        {description}
      </p>
      <div className="field" style={{ marginBottom: 10 }}>
        <label className="field-label">
          Digite <code>{expectedText}</code> para confirmar:
        </label>
        <input
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={expectedText}
          autoComplete="off"
          disabled={isBusy}
        />
      </div>
      <div className="row wrap" style={{ gap: 8 }}>
        <button
          type="button"
          className={`btn btn-danger-solid btn-sm${isBusy ? ' is-busy' : ''}`}
          disabled={!isMatch || isBusy}
          aria-busy={isBusy || undefined}
          onClick={handleConfirm}
        >
          <Icon name="trash" size={14} />
          {confirmLabel}
        </button>
        <button type="button" className="btn btn-sm" disabled={isBusy} onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
