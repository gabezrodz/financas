import type { GrupoNome, StatusLancamento } from '../../core/schema.ts';
import type { GrupoResumoMes } from '../dashboard/dashboard-domain.ts';
import type { ImpactoTetoSimulado } from '../orcamento/orcamento-domain.ts';
import { formatBRL, formatBRLShort } from '../../shared/format.ts';

export interface NovoLancamentoPreviewProps {
  isSaida: boolean;
  valorNum: number;
  descricao: string;
  grupo: GrupoNome;
  categoria: string;
  formaTxt: string;
  status: StatusLancamento;
  grupoResumo: GrupoResumoMes | undefined;
  depois: number;
  alvo: number;
  escala: number;
  impactosTeto: readonly ImpactoTetoSimulado[];
}

export function NovoLancamentoPreview({
  isSaida,
  valorNum,
  descricao,
  grupo,
  categoria,
  formaTxt,
  status,
  grupoResumo,
  depois,
  alvo,
  escala,
  impactosTeto,
}: NovoLancamentoPreviewProps) {
  return (
    <aside id="nl-preview" className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2 className="card-title">Prévia</h2>
      <div>
        <div className={`kpi-val ${isSaida ? 'val-out' : 'val-in'}`}>
          {isSaida ? '− ' : '+ '}
          {formatBRL(valorNum)}
        </div>
        <div style={{ fontWeight: 600, marginTop: 4 }}>{descricao || 'Sem descrição'}</div>
        <div className="muted" style={{ marginTop: 2 }}>
          {isSaida
            ? `${grupo} · ${categoria || 'Sem categoria'} · ${formaTxt}`
            : `Entrada · ${categoria || 'Sem subcategoria'}`}
          {status === 'previsto' ? ' · previsto' : ''}
        </div>
      </div>

      {isSaida && grupoResumo ? (
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <div className="row-sub" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <span>
              Impacto em <strong>{grupo}</strong> ({grupoResumo.porcentagem}%)
            </span>
            <span className="num">Alvo {formatBRLShort(alvo)}</span>
          </div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: `${Math.min(100, (depois / escala) * 100).toFixed(1)}%`, background: grupoResumo.cor }}
            />
            {alvo > 0 ? (
              <div className="bar-target" style={{ left: `${Math.min(100, (alvo / escala) * 100).toFixed(1)}%` }} />
            ) : null}
          </div>
          <div style={{ fontSize: 13, marginTop: 8, color: depois > alvo && alvo > 0 ? 'var(--warn)' : 'var(--accent)' }}>
            {alvo === 0
              ? 'Cadastre entradas no mês para calcular o alvo em reais.'
              : depois > alvo
                ? `Fica acima do alvo em ${formatBRLShort(depois - alvo)}`
                : `Ainda sobram ${formatBRLShort(alvo - depois)} no alvo do grupo`}
          </div>
        </div>
      ) : null}
      {isSaida && impactosTeto.length > 0 ? (
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="field-label">Impacto nos tetos do mês</span>
          {impactosTeto.map((imp) => {
            const barCor =
              imp.alertaDepois === 'estourado'
                ? 'var(--warn)'
                : imp.alertaDepois === 'atencao'
                  ? 'var(--grupo-conforto)'
                  : 'var(--accent)';
            const msgCls =
              imp.alertaDepois === 'estourado'
                ? 'val-warn'
                : imp.alertaDepois === 'atencao'
                  ? 'muted'
                  : 'val-accent';
            return (
              <div key={`${imp.escopo}:${imp.nome}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="row-sub" style={{ justifyContent: 'space-between' }}>
                  <span>
                    <strong>{imp.nome}</strong>{' '}
                    <span className="badge">{imp.escopo === 'grupo' ? 'Grupo' : 'Categoria'}</span>
                  </span>
                  <span className="num">
                    {formatBRLShort(imp.depois)} / {formatBRLShort(imp.teto)} ({imp.percentualDepois.toFixed(0)}%)
                  </span>
                </div>
                <div className="bar-track" style={{ height: 8 }}>
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.min(100, imp.percentualDepois).toFixed(1)}%`, background: barCor }}
                  />
                </div>
                <div className={`small ${msgCls}`} style={{ fontWeight: imp.alertaDepois === 'estourado' ? 600 : 500 }}>
                  {imp.restanteDepois < 0
                    ? `Estoura o teto em ${formatBRL(Math.abs(imp.restanteDepois))}`
                    : imp.alertaDepois === 'atencao'
                      ? `Próximo do limite — restam ${formatBRL(imp.restanteDepois)}`
                      : `Dentro do teto — restam ${formatBRL(imp.restanteDepois)}`}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </aside>
  );
}
