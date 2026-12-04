import { useEffect, useRef, useState } from 'react';
import { currentMesISO, formatMesLabel } from '../format.ts';
import { usePresence } from '../hooks/usePresence.ts';
import { Icon } from './Icon.tsx';

const MESES_GRADE = [
  { num: '01', curto: 'Jan', longo: 'Janeiro' },
  { num: '02', curto: 'Fev', longo: 'Fevereiro' },
  { num: '03', curto: 'Mar', longo: 'Março' },
  { num: '04', curto: 'Abr', longo: 'Abril' },
  { num: '05', curto: 'Mai', longo: 'Maio' },
  { num: '06', curto: 'Jun', longo: 'Junho' },
  { num: '07', curto: 'Jul', longo: 'Julho' },
  { num: '08', curto: 'Ago', longo: 'Agosto' },
  { num: '09', curto: 'Set', longo: 'Setembro' },
  { num: '10', curto: 'Out', longo: 'Outubro' },
  { num: '11', curto: 'Nov', longo: 'Novembro' },
  { num: '12', curto: 'Dez', longo: 'Dezembro' },
] as const;

export interface MonthPickerProps {
  mes: string;
  compact?: boolean;
  onChangeMes: (delta: number) => void;
  onSelectMes?: (nextMes: string) => void;
}

function diffMesesSimple(mesA: string, mesB: string): number {
  const [aY, aM] = mesA.split('-').map(Number);
  const [bY, bM] = mesB.split('-').map(Number);
  return (bY - aY) * 12 + (bM - aM);
}

export function MonthPicker({ mes, compact = false, onChangeMes, onSelectMes }: MonthPickerProps) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => Number(mes.slice(0, 4)) || new Date().getFullYear());
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const { mounted, visible } = usePresence(open, 180);

  const mesHoje = currentMesISO();

  useEffect(() => {
    if (open) {
      const anoAtual = Number(mes.slice(0, 4));
      if (Number.isFinite(anoAtual) && anoAtual >= 2000) {
        setViewYear(anoAtual);
      }
    }
  }, [mes, open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function pickMes(targetMes: string) {
    if (onSelectMes) {
      onSelectMes(targetMes);
    } else {
      const delta = diffMesesSimple(mes, targetMes);
      if (delta !== 0) onChangeMes(delta);
    }
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="month-picker-wrap">
      <div className="month-picker" role="group" aria-label="Selecionar mês">
        <button
          type="button"
          className="month-btn"
          id="mes-prev"
          aria-label="Mês anterior"
          data-tooltip="Ir para o mês anterior"
          onClick={() => onChangeMes(-1)}
        >
          <Icon name="left" size={18} />
        </button>
        <button
          ref={triggerRef}
          type="button"
          id="mes-picker-trigger"
          className={`month-label month-label-btn${open ? ' is-open' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="month-popover"
          data-tooltip="Clique para escolher o mês e o ano"
          onClick={() => setOpen((v) => !v)}
        >
          <span>{formatMesLabel(mes, compact)}</span>
          <Icon name="down" size={14} className="month-caret" />
        </button>
        <button
          type="button"
          className="month-btn"
          id="mes-next"
          aria-label="Próximo mês"
          data-tooltip="Ir para o próximo mês (projeta recorrentes)"
          onClick={() => onChangeMes(1)}
        >
          <Icon name="right" size={18} />
        </button>
      </div>

      {mounted ? (
        <div
          id="month-popover"
          className="month-popover"
          data-state={visible ? 'open' : 'closed'}
          role={open ? 'dialog' : undefined}
          aria-label="Escolher mês e ano"
          aria-hidden={!open || undefined}
        >
          <div className="month-popover-head">
            <button
              type="button"
              className="month-year-btn"
              aria-label="Ano anterior"
              onClick={() => setViewYear((y) => Math.max(2000, y - 1))}
            >
              <Icon name="left" size={16} />
            </button>
            <strong className="month-year-label num">{viewYear}</strong>
            <button
              type="button"
              className="month-year-btn"
              aria-label="Próximo ano"
              onClick={() => setViewYear((y) => Math.min(2100, y + 1))}
            >
              <Icon name="right" size={16} />
            </button>
          </div>

          <div className="month-grid" role="grid" aria-label={`Meses de ${viewYear}`}>
            {MESES_GRADE.map((m) => {
              const iso = `${viewYear}-${m.num}`;
              const isSelected = iso === mes;
              const isToday = iso === mesHoje;
              return (
                <button
                  key={m.num}
                  type="button"
                  className={`month-cell${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                  aria-label={`${m.longo} de ${viewYear}`}
                  aria-pressed={isSelected}
                  onClick={() => pickMes(iso)}
                >
                  {m.curto}
                </button>
              );
            })}
          </div>

          <div className="month-popover-foot">
            <button
              type="button"
              className="btn btn-sm btn-ghost month-today-btn"
              disabled={mes === mesHoje}
              onClick={() => pickMes(mesHoje)}
            >
              {mes === mesHoje
                ? `Mês atual (${formatMesLabel(mesHoje, true)})`
                : `Ir para mês atual (${formatMesLabel(mesHoje, true)})`}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
