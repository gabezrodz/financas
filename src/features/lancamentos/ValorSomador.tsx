import { useRef, useState } from 'react';
import { parseValorBRL, roundMoney } from './lancamentos-domain.ts';
import { formatBRL } from '../../shared/format.ts';
import { sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';

export interface SomadorStats {
  somaConfirmada: number;
  pendingVal: number | null;
  total: number;
  count: number;
}

export function calcularTotalSomador(
  parcelas: readonly number[],
  pendingInput: string
): SomadorStats {
  let somaConfirmada = 0;
  for (const p of parcelas) {
    if (Number.isFinite(p) && p > 0) somaConfirmada += p;
  }
  somaConfirmada = roundMoney(somaConfirmada);

  let pendingVal: number | null = null;
  if (String(pendingInput || '').trim()) {
    try {
      const parsed = parseValorBRL(pendingInput);
      if (parsed > 0) pendingVal = parsed;
    } catch {
      pendingVal = null;
    }
  }

  const total = roundMoney(somaConfirmada + (pendingVal ?? 0));
  const count = parcelas.length + (pendingVal !== null ? 1 : 0);
  return { somaConfirmada, pendingVal, total, count };
}

export interface ValorSomadorProps {
  parcelas: readonly number[];
  pendingInput: string;
  onPendingInputChange: (val: string) => void;
  onAddParcela: (val: number) => void;
  onRemoveParcela: (idx: number) => void;
  onClearAll?: () => void;
  inputId?: string;
  compact?: boolean;
}

export function ValorSomador({
  parcelas,
  pendingInput,
  onPendingInputChange,
  onAddParcela,
  onRemoveParcela,
  onClearAll,
  inputId = 'somador-input',
  compact = false,
}: ValorSomadorProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [hintErr, setHintErr] = useState<string | null>(null);
  const stats = calcularTotalSomador(parcelas, pendingInput);

  function handleAdd() {
    const raw = String(pendingInput || '').trim();
    if (!raw) {
      setHintErr('Digite um valor para somar.');
      inputRef.current?.focus();
      return;
    }
    try {
      const num = parseValorBRL(raw);
      setHintErr(null);
      onAddParcela(num);
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch {
      setHintErr('Informe um valor válido maior que zero.');
      inputRef.current?.focus();
    }
  }

  return (
    <div className={`somador-box${compact ? ' compact' : ''}`}>
      <div className="somador-input-row">
        <div className="somador-field-wrap">
          <span className="somador-prefix" aria-hidden="true">R$</span>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            className="num somador-input"
            aria-label="Valor para adicionar à soma"
            placeholder="Ex.: 18,50"
            value={pendingInput}
            onChange={(e) => {
              setHintErr(null);
              onPendingInputChange(sanitizeMoneyInput(e.target.value));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                handleAdd();
              }
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-sm btn-accent-soft somador-add-btn"
          onClick={handleAdd}
        >
          <Icon name="plus" size={14} />
          Somar
        </button>
      </div>

      {hintErr ? (
        <span className="field-error" role="alert">
          <Icon name="alert" size={13} />
          {hintErr}
        </span>
      ) : null}

      {parcelas.length > 0 ? (
        <div className="chips somador-chips" role="list" aria-label="Valores somados">
          {parcelas.map((val, idx) => (
            <button
              key={`${idx}-${val}`}
              type="button"
              role="listitem"
              className="chip somador-chip num"
              aria-label={`Remover valor ${formatBRL(val)}`}
              onClick={() => onRemoveParcela(idx)}
            >
              <span>{formatBRL(val)}</span>
              <Icon name="x" size={12} />
            </button>
          ))}
        </div>
      ) : null}

      <div className="somador-summary">
        <span className="small num" aria-live="polite" aria-atomic="true">
          <strong>Total: {formatBRL(stats.total)}</strong>
          {stats.count > 0 ? (
            <span className="mut">
              {' '}· {stats.count} {stats.count === 1 ? 'valor' : 'valores'}
              {stats.pendingVal !== null ? ' (inclui digitado)' : ''}
            </span>
          ) : (
            <span className="mut"> · adicione cada valor acima</span>
          )}
        </span>
        {parcelas.length > 0 && onClearAll ? (
          <button type="button" className="link-inline small" onClick={onClearAll}>
            Limpar soma
          </button>
        ) : null}
      </div>
    </div>
  );
}
