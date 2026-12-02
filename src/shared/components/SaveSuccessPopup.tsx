import { useEffect, useRef } from 'react';
import { formatBRL, formatDataBR } from '../format.ts';
import { usePresence } from '../hooks/usePresence.ts';
import { Icon } from './Icon.tsx';

export interface SaveSuccessPopupProps {
  open: boolean;
  title?: string;
  summary?: string;
  descricao?: string;
  valor?: number;
  tipo?: 'entrada' | 'saida';
  dataISO?: string;
  detalhe?: readonly string[];
  secondaryLabel?: string;
  onSecondary?: () => void;
  continueLabel?: string;
  onClose: () => void;
}

export function SaveSuccessPopup({
  open,
  title = 'Lançamento salvo!',
  summary,
  descricao,
  valor,
  tipo = 'saida',
  dataISO,
  detalhe = [],
  secondaryLabel,
  onSecondary,
  continueLabel = 'Continuar lançando',
  onClose,
}: SaveSuccessPopupProps) {
  const okBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { mounted, visible } = usePresence(open, 200);

  useEffect(() => {
    if (!open) return;
    okBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!mounted) return null;

  const isSaida = tipo === 'saida';
  const dataState = visible ? 'open' : 'closed';

  return (
    <div
      className="modal-backdrop save-popup-backdrop"
      id="save-success-popup"
      data-state={dataState}
      aria-hidden={!open || undefined}
      onClick={(e) => {
        if (open && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel save-popup"
        data-state={dataState}
        role={open ? 'dialog' : undefined}
        aria-modal={open ? true : undefined}
        aria-labelledby="save-popup-title"
      >
        <div className="save-popup-head">
          <span className="save-popup-check" aria-hidden="true">
            <Icon name="check" size={20} />
          </span>
          <div className="grow">
            <h2 id="save-popup-title" className="card-title">{title}</h2>
            <p className="note">Registrado com sucesso na planilha.</p>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-icon btn-ghost"
            aria-label="Fechar"
            onClick={onClose}
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        <div className="save-popup-summary">
          {descricao !== undefined && valor !== undefined ? (
            <>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                <strong>{descricao}</strong>
                <strong className={`num ${isSaida ? 'val-out' : 'val-in'}`}>
                  {isSaida ? '− ' : '+ '}
                  {formatBRL(valor)}
                </strong>
              </div>
              <div className="muted meta-items">
                {dataISO ? <span className="num">{formatDataBR(dataISO)}</span> : null}
                {detalhe.map((d, i) => (
                  <span key={`${d}-${i}`}>{d}</span>
                ))}
              </div>
            </>
          ) : (
            <p style={{ margin: 0 }}>{summary}</p>
          )}
        </div>

        <div className="save-popup-actions">
          {secondaryLabel && onSecondary ? (
            <button type="button" className="btn" onClick={onSecondary}>
              {secondaryLabel}
            </button>
          ) : null}
          <button
            ref={okBtnRef}
            type="button"
            className="btn btn-primary"
            id="save-popup-ok"
            onClick={onClose}
          >
            {continueLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
