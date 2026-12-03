import { useState, type FormEvent } from 'react';
import { formatBRL, formatBRLInput, formatDataBR, formatMesLabel } from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import type { AvisoItem, AvisosDoDiaResult } from './avisos-domain.ts';

function ClockSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function AlertSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

function CheckSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </svg>
  );
}

function AwardSvg() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="5" />
      <path d="M8.5 12.5L7 21l5-2.5L17 21l-1.5-8.5" />
    </svg>
  );
}

function formatConquistaMensagem(c: { tipo: string; ref: string; valor: number }): string {
  if (c.tipo === 'meta') {
    return `Parabéns! Você alcançou a meta ${c.ref}: ${formatBRL(c.valor)}.`;
  }
  if (c.tipo === 'reserva_minimo') {
    return `Parabéns! Sua reserva de emergência chegou ao mínimo de ${formatBRL(c.valor)}.`;
  }
  if (c.tipo === 'reserva_ideal') {
    return `Parabéns! Sua reserva de emergência está completa: ${formatBRL(c.valor)}.`;
  }
  return `Parabéns! Você chegou a ${formatBRL(c.valor)} em patrimônio guardado.`;
}

function describeAviso(item: AvisoItem) {
  if (item.tipo === 'conquista') {
    return {
      icon: <AwardSvg />,
      cls: 'aviso-item aviso-conquista',
      text: formatConquistaMensagem(item.conquista),
    };
  }
  const l = item.lancamento;
  const nome = l?.descricao || l?.categoria || 'Lançamento';
  const valor = l?.valor ?? 0;
  const dataStr = l?.data || item.data;

  if (item.tipo === 'atrasado') {
    return {
      icon: <AlertSvg />,
      cls: 'aviso-item aviso-atrasado',
      text: `${nome} (${formatBRL(valor)}, dia ${formatDataBR(dataStr)}) ainda não foi atualizado.`,
    };
  }
  if (item.tipo === 'confirmado_hoje') {
    return {
      icon: <CheckSvg />,
      cls: 'aviso-item aviso-ok',
      text: `${nome} de hoje já foi confirmado (${formatBRL(valor)}).`,
    };
  }
  return {
    icon: <ClockSvg />,
    cls: 'aviso-item aviso-hoje',
    text: `Hoje está marcado: ${nome}, ${formatBRL(valor)}. Já aconteceu?`,
  };
}

export interface AvisosPanelProps {
  avisosData: AvisosDoDiaResult;
  onConfirmar: (id: string, valorReal: string) => Promise<void>;
  onRemarcar: (id: string, novaData: string) => Promise<void>;
  onExcluir: (id: string) => Promise<void>;
  onDispensar: (payload: { tipo: string; ref_id: string; data: string }) => Promise<void>;
  onFecharConquista: (id: string) => Promise<void>;
}

export function AvisosPanel({
  avisosData,
  onConfirmar,
  onRemarcar,
  onExcluir,
  onDispensar,
  onFecharConquista,
}: AvisosPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const [inline, setInline] = useState<{ kind: 'confirmar' | 'remarcar'; key: string; value: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const { itens = [], resumoMes } = avisosData;

  if (itens.length === 0) {
    const mesNome = formatMesLabel(resumoMes.mesISO).split(' ')[0].toLowerCase();
    const resumoTxt =
      resumoMes.restantesValor > 0
        ? `Tudo em dia. Faltam ${formatBRL(resumoMes.restantesValor)} previstos até o fim de ${mesNome}.`
        : `Tudo em dia neste mês. Nenhum lançamento previsto pendente até o fim de ${mesNome}.`;
    return (
      <div className="aviso-empty" role="status">
        <span className="aviso-icon val-accent">
          <CheckSvg />
        </span>
        <span>{resumoTxt}</span>
      </div>
    );
  }

  const visiveis = showAll ? itens : itens.slice(0, 3);
  const restantes = Math.max(0, itens.length - visiveis.length);

  async function runBusy(key: string, fn: () => Promise<void>) {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="avisos-panel" aria-label="Avisos do dia">
      {visiveis.map((item) => {
        const meta = describeAviso(item);
        const key = `${item.tipo}:${item.chave}`;
        const isConfirm = inline?.kind === 'confirmar' && inline.key === key;
        const isRemarcar = inline?.kind === 'remarcar' && inline.key === key;
        const isBusy = busyKey === key;

        const handleConfirmSubmit = (e: FormEvent) => {
          e.preventDefault();
          if (!inline) return;
          const val = inline.value;
          setInline(null);
          void runBusy(key, () => onConfirmar(item.ref_id, val));
        };

        const handleRemarcarSubmit = (e: FormEvent) => {
          e.preventDefault();
          if (!inline) return;
          const dt = inline.value;
          setInline(null);
          void runBusy(key, () => onRemarcar(item.ref_id, dt));
        };

        return (
          <div key={key} className={`${meta.cls}${isBusy ? ' is-busy-surface' : ''}`}>
            <div className="aviso-top">
              <span className="aviso-icon">{meta.icon}</span>
              <span className="aviso-text">{meta.text}</span>
            </div>
            <div className="aviso-actions">
              {item.tipo === 'conquista' ? (
                <button
                  type="button"
                  className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                  disabled={isBusy}
                  aria-busy={isBusy || undefined}
                  onClick={() => void runBusy(key, () => onFecharConquista(item.ref_id))}
                >
                  Fechar
                </button>
              ) : item.tipo === 'confirmado_hoje' ? (
                <button
                  type="button"
                  className={`btn btn-sm${isBusy ? ' is-busy' : ''}`}
                  disabled={isBusy}
                  aria-busy={isBusy || undefined}
                  onClick={() =>
                    void runBusy(key, () =>
                      onDispensar({ tipo: item.tipo, ref_id: item.ref_id, data: item.data })
                    )
                  }
                >
                  Dispensar
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={isBusy}
                    onClick={() =>
                      setInline({
                        kind: 'confirmar',
                        key,
                        value: formatBRLInput(item.lancamento?.valor ?? 0),
                      })
                    }
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={isBusy}
                    onClick={() =>
                      setInline({
                        kind: 'remarcar',
                        key,
                        value: item.data,
                      })
                    }
                  >
                    Remarcar
                  </button>
                  {item.tipo === 'atrasado' ? (
                    <button
                      type="button"
                      className={`btn btn-sm btn-danger${isBusy ? ' is-busy' : ''}`}
                      disabled={isBusy}
                      aria-busy={isBusy || undefined}
                      onClick={() => void runBusy(key, () => onExcluir(item.ref_id))}
                    >
                      Excluir
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`btn btn-sm${isBusy ? ' is-busy' : ''}`}
                    disabled={isBusy}
                    aria-busy={isBusy || undefined}
                    onClick={() =>
                      void runBusy(key, () =>
                        onDispensar({ tipo: item.tipo, ref_id: item.ref_id, data: item.data })
                      )
                    }
                  >
                    Dispensar
                  </button>
                </>
              )}
            </div>

            {isConfirm ? (
              <form className="aviso-inline" onSubmit={handleConfirmSubmit}>
                <label className="field-label" htmlFor={`av-val-${item.ref_id}`}>
                  Valor real (R$)
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id={`av-val-${item.ref_id}`}
                    inputMode="decimal"
                    value={inline.value}
                    onChange={(e) => setInline({ ...inline, value: sanitizeMoneyInput(e.target.value) })}
                    onBlur={() => setInline((prev) => (prev ? { ...prev, value: formatMoneyBlur(prev.value) } : prev))}
                    style={{ maxWidth: 160 }}
                    required
                  />
                  <button
                    type="submit"
                    className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                    disabled={isBusy}
                  >
                    Efetivar
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setInline(null)}>
                    Cancelar
                  </button>
                </div>
              </form>
            ) : null}

            {isRemarcar ? (
              <form className="aviso-inline" onSubmit={handleRemarcarSubmit}>
                <label className="field-label" htmlFor={`av-dt-${item.ref_id}`}>
                  Nova data
                </label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id={`av-dt-${item.ref_id}`}
                    type="date"
                    value={inline.value}
                    onChange={(e) => setInline({ ...inline, value: e.target.value })}
                    style={{ maxWidth: 180 }}
                    required
                  />
                  <button
                    type="submit"
                    className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                    disabled={isBusy}
                  >
                    Salvar data
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setInline(null)}>
                    Cancelar
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        );
      })}

      {restantes > 0 ? (
        <button
          type="button"
          className="btn btn-sm"
          id="btn-avisos-ver-todos"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setShowAll(true)}
        >
          Ver todos ({itens.length})
        </button>
      ) : showAll && itens.length > 3 ? (
        <button
          type="button"
          className="btn btn-sm"
          id="btn-avisos-menos"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => setShowAll(false)}
        >
          Mostrar menos
        </button>
      ) : null}
    </section>
  );
}
