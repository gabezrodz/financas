import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { resolveMetodoPagamento } from '../../core/schema.ts';
import { calcularResumoMes, calcularVisaoAnual } from './dashboard-domain.ts';

type ResumoMesAnual = ReturnType<typeof calcularVisaoAnual>[number];
import { calcularAvisosDoDia } from './avisos-domain.ts';
import { avaliarOrcamentoMes } from '../orcamento/orcamento-domain.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import {
  formatBRL,
  formatBRLShort,
  formatDataBR,
  formatMesLabel,
  shiftMes,
  todayISO,
} from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';
import { AvisosPanel } from './AvisosPanel.tsx';

function AnualChart({ meses }: { meses: readonly ResumoMesAnual[] }) {
  const maxVal = Math.max(1, ...meses.flatMap((m) => [m.entradas, m.saidas]));
  const w = 640;
  const h = 195;
  const colW = w / 12;
  const labels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Consolidado anual entradas e saídas">
      {meses.map((m, i) => {
        const x = i * colW + 10;
        const hIn = (m.entradas / maxVal) * 140;
        const hOut = (m.saidas / maxVal) * 140;
        return (
          <g key={m.mes}>
            <rect x={x} y={158 - hIn} width={14} height={hIn} rx={3} fill="var(--in)">
              <title>{`${labels[i]} Entradas: ${formatBRL(m.entradas)}`}</title>
            </rect>
            <rect x={x + 17} y={158 - hOut} width={14} height={hOut} rx={3} fill="var(--out)">
              <title>{`${labels[i]} Saídas: ${formatBRL(m.saidas)}`}</title>
            </rect>
            <text x={x + 15} y={180} textAnchor="middle" fontSize={12} fill="var(--muted)">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function DashboardView() {
  const { data, mes, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();
  const [modo, setModo] = useState<'mensal' | 'anual'>('mensal');
  const [aberto, setAberto] = useState<string | null>(null);

  useEffect(() => {
    setAberto(null);
  }, [mes]);

  const hoje = todayISO();

  const resumo = useMemo(() => {
    if (!snap) return null;
    return calcularResumoMes(mes, {
      lancamentos: snap.Lancamentos,
      recorrentes: snap.Recorrentes,
      cartoes: snap.Cartoes,
      porcentagens: snap.config.porcentagens,
      metodosPagamento: snap.config.metodos_pagamento,
    });
  }, [mes, snap]);

  const orcamentoAlertas = useMemo(() => {
    if (!snap) return [];
    return avaliarOrcamentoMes(mes, { lancamentos: snap.Lancamentos, tetos: snap.Orcamento }).filter(
      (a) => a.alerta !== 'ok'
    );
  }, [mes, snap]);

  const avisosData = useMemo(() => {
    if (!snap) return null;
    return calcularAvisosDoDia({
      hojeISO: hoje,
      lancamentos: snap.Lancamentos,
      avisos: snap.Avisos,
      conquistas: snap.Conquistas,
    });
  }, [hoje, snap]);

  const anoAtual = Number(mes.slice(0, 4));
  const anual = useMemo(() => {
    if (!snap || modo !== 'anual') return [];
    return calcularVisaoAnual(anoAtual, {
      lancamentos: snap.Lancamentos,
      recorrentes: snap.Recorrentes,
    });
  }, [anoAtual, modo, snap]);

  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !resumo || !avisosData) return <SkeletonView />;

  const proxMesLabel = formatMesLabel(shiftMes(mes, 1), true);
  const pctRealizado =
    resumo.saidasTotal > 0 ? Math.min(100, (resumo.saidasRealizadas / resumo.saidasTotal) * 100) : 0;
  const maxForma = Math.max(1, ...resumo.porFormaPagamento.map((f) => f.total));

  function formaNome(item: { forma_pagamento: string; cartao_id?: string }) {
    if (item.forma_pagamento === 'cartao' && item.cartao_id) {
      return cartaoById.get(item.cartao_id)?.nome || 'Cartão';
    }
    return resolveMetodoPagamento(item.forma_pagamento, snap!.config.metodos_pagamento).nome;
  }

  return (
    <>
      <div id="dash-avisos-root">
        <AvisosPanel
          avisosData={avisosData}
          onConfirmar={async (id, valorReal) => {
            const antesLancamentos = snap.Lancamentos;
            try {
              const confirmado = await data.confirmarPrevistoInline(id, valorReal, hoje);
              showToast('Lançamento confirmado!', 'success');
              if (confirmado.tipo === 'saida') {
                await notificarAlertasTeto({
                  data,
                  meses: confirmado.data.slice(0, 7),
                  antesLancamentos,
                  showToast,
                });
              }
            } catch (err) {
              handleMutationError(err, showToast, setAuthBanner);
            }
          }}
          onRemarcar={async (id, novaData) => {
            try {
              await data.remarcarLancamento(id, novaData);
              showToast('Lançamento remarcado.');
            } catch (err) {
              handleMutationError(err, showToast, setAuthBanner);
            }
          }}
          onExcluir={async (id) => {
            try {
              await data.deleteLancamento(id);
              showToast('Lançamento excluído.');
            } catch (err) {
              handleMutationError(err, showToast, setAuthBanner);
            }
          }}
          onDispensar={async (payload) => {
            try {
              await data.dispensarAviso(payload);
              showToast('Aviso dispensado.');
            } catch (err) {
              handleMutationError(err, showToast, setAuthBanner);
            }
          }}
          onFecharConquista={async (id) => {
            try {
              await data.marcarConquistaVista(id);
            } catch (err) {
              handleMutationError(err, showToast, setAuthBanner);
            }
          }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div className="mobile-subnav">
          <button type="button" className="chip" onClick={() => navigate('graficos')}>Gráficos</button>
          <button type="button" className="chip" onClick={() => navigate('recorrentes')}>Recorrentes</button>
          <button type="button" className="chip" onClick={() => navigate('orcamento')}>Orçamento</button>
          <button type="button" className="chip" onClick={() => navigate('patrimonio')}>Patrimônio</button>
          <button type="button" className="chip" onClick={() => navigate('ajuda')}>Ajuda</button>
        </div>
        <div className="seg" style={{ maxWidth: 260, marginLeft: 'auto' }}>
          <button
            type="button"
            className={`seg-btn${modo === 'mensal' ? ' active' : ''}`}
            data-tooltip="Resumo detalhado do mês selecionado"
            onClick={() => setModo('mensal')}
          >
            Mensal
          </button>
          <button
            type="button"
            className={`seg-btn${modo === 'anual' ? ' active' : ''}`}
            data-tooltip={`Consolidado mês a mês dos 12 meses de ${anoAtual}`}
            onClick={() => setModo('anual')}
          >
            Anual {anoAtual}
          </button>
        </div>
      </div>

      {modo === 'anual' ? (
        <section className="panel">
          <div className="hrow">
            <h2>Consolidado anual — {anoAtual}</h2>
            <span className="note">Verde: entradas · Neutro: saídas (inclui projeção de recorrentes)</span>
          </div>
          <AnualChart meses={anual} />
          <div className="scroll-x" style={{ marginTop: 8 }}>
            <div style={{ minWidth: 420 }}>
              <div className="table-head table-anual-head">
                <span>Mês</span>
                <span className="col-right" data-tooltip="Total de entradas (realizadas + previstas)">Entradas</span>
                <span className="col-right" data-tooltip="Total de saídas (realizadas + previstas + recorrentes)">Saídas</span>
                <span className="col-right" data-tooltip="Diferença entre entradas e saídas no mês">Saldo</span>
              </div>
              <div className="list">
                {anual.map((m) => (
                  <div key={m.mes} className="table-anual-row">
                    <strong>{formatMesLabel(m.mes)}</strong>
                    <span className="num col-right val-in">+ {formatBRLShort(m.entradas)}</span>
                    <span className="num col-right val-out">− {formatBRLShort(m.saidas)}</span>
                    <strong className={`num col-right ${m.saldo < 0 ? 'val-warn' : ''}`}>
                      {formatBRLShort(m.saldo)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {orcamentoAlertas.length > 0 ? (
            <div className="alert late">
              <span className="at">
                <strong className="val-warn">Alerta de orçamento</strong>
                <div className="note">
                  {orcamentoAlertas.map((a) => `${a.nome} (${a.percentual.toFixed(0)}%)`).join(' · ')}
                </div>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                data-tooltip="Abrir tela de tetos mensais"
                onClick={() => navigate('orcamento')}
              >
                Ver tetos
              </button>
            </div>
          ) : null}

          <section className="band">
            <div>
              <span className="k">
                Entradas {resumo.entradasPrevistas > 0 ? '(c/ prev.)' : ''}
                <button
                  type="button"
                  className="info-hint"
                  aria-label="Sobre entradas"
                  data-tooltip="Soma das entradas realizadas e previstas do mês. Serve de base para os alvos % dos grupos."
                >
                  ?
                </button>
              </span>
              <b className="val-in">{formatBRLShort(resumo.entradasBase)}</b>
              <span className="note num">Realizado: {formatBRLShort(resumo.entradasRealizadas)}</span>
            </div>
            <div>
              <span className="k">
                Saídas realizadas
                <button
                  type="button"
                  className="info-hint"
                  aria-label="Sobre saídas"
                  data-tooltip="Saídas já efetivadas no mês e valor adicional ainda previsto."
                >
                  ?
                </button>
              </span>
              <b>{formatBRLShort(resumo.saidasRealizadas)}</b>
              <span className="note num">
                {resumo.saidasPrevistas > 0
                  ? `+ ${formatBRLShort(resumo.saidasPrevistas)} previstos`
                  : 'Sem saídas previstas'}
              </span>
            </div>
            <div>
              <span className="k">
                Saldo do mês
                <button
                  type="button"
                  className="info-hint"
                  aria-label="Sobre saldo do mês"
                  data-tooltip="Entradas do mês menos todas as saídas (já descontando os lançamentos previstos)."
                >
                  ?
                </button>
              </span>
              <b className={resumo.saldoProjetado >= 0 ? 'val-accent' : 'val-warn'}>
                {formatBRLShort(resumo.saldoProjetado)}
              </b>
              <span className="note">
                {resumo.saidasPrevistas > 0
                  ? 'Já descontando os previstos'
                  : `Realizado: ${formatBRLShort(resumo.saldoRealizado)}`}
              </span>
            </div>
            <div>
              <span className="k">
                Realizado × previsto
                <button
                  type="button"
                  className="info-hint"
                  aria-label="Sobre realizado versus previsto"
                  data-tooltip="Quanto das saídas totais previstas para o mês já foi efetivado."
                >
                  ?
                </button>
              </span>
              <span className="num" style={{ fontWeight: 700, fontSize: 17 }}>
                {formatBRLShort(resumo.saidasRealizadas)}{' '}
                <span className="muted" style={{ fontWeight: 400 }}>
                  de {formatBRLShort(resumo.saidasTotal)}
                </span>
              </span>
              <div className="bar-track" style={{ marginTop: 8, height: 8 }}>
                <div className="bar-fill" style={{ width: `${pctRealizado.toFixed(1)}%`, background: 'var(--accent)' }} />
              </div>
            </div>
          </section>

          <div className="split w32">
            <section className="panel">
              <div className="hrow">
                <h2>Gastos por grupo × alvo</h2>
                <button type="button" className="btn btn-sm" onClick={() => navigate('graficos')}>
                  Ver todos os gráficos
                </button>
              </div>
              <div className="chart-legend" style={{ margin: 0 }}>
                <span><i className="swl" style={{ background: 'var(--ink-2)' }} />Realizado</span>
                <span><i className="swl prev" style={{ '--c': 'var(--ink-2)' } as CSSProperties} />Previsto</span>
                <span><i className="legend-mark" />Alvo do grupo</span>
                <span className="muted">· Clique para ver previstos</span>
              </div>
              <div className="list">
                {resumo.porGrupo.map((g, i) => {
                  const key = `g-${i}`;
                  const isOpen = aberto === key;
                  const escala = Math.max(g.alvo * 1.25, g.total, 1);
                  const wReal = Math.min(100, (g.realizado / escala) * 100);
                  const wPrev = Math.min(100 - wReal, (g.previsto / escala) * 100);
                  const wAlvo = g.alvo > 0 ? Math.min(100, (g.alvo / escala) * 100) : 0;
                  const pctReal =
                    resumo.entradasBase > 0
                      ? ((g.realizado / resumo.entradasBase) * 100).toFixed(1).replace('.', ',')
                      : '0,0';
                  const avisoTxt =
                    g.alvo > 0 && g.realizado > g.alvo
                      ? `Acima do alvo em ${formatBRLShort(g.realizado - g.alvo)}`
                      : g.excessoComPrevistos > 0
                        ? `Com os previstos, passa do alvo em ${formatBRLShort(g.excessoComPrevistos)}`
                        : '';

                  return (
                    <div key={g.nome} className="expand-row">
                      <button
                        type="button"
                        className="expand-btn"
                        aria-expanded={isOpen}
                        onClick={() => setAberto(isOpen ? null : key)}
                      >
                        <span className="expand-top">
                          <span className="expand-name">
                            <span className="dot" style={{ background: g.cor }} />
                            <span>{g.nome}</span>
                            <span className="muted" style={{ fontWeight: 400 }}>
                              alvo {g.porcentagem}% · real {pctReal}%
                            </span>
                          </span>
                          <span className="expand-vals num">
                            <strong>{formatBRLShort(g.realizado)}</strong>
                            {g.previsto > 0 ? <span className="muted">+ {formatBRLShort(g.previsto)} prev.</span> : null}
                            <span className="muted">/ {formatBRLShort(g.alvo)}</span>
                            <Icon name="down" size={16} className="chev" />
                          </span>
                        </span>
                        <span className="bar">
                          {wReal > 0 ? <span style={{ width: `${wReal.toFixed(1)}%`, background: g.cor }} /> : null}
                          {wPrev > 0 ? (
                            <span className="prev" style={{ width: `${wPrev.toFixed(1)}%`, '--c': g.cor } as CSSProperties} />
                          ) : null}
                          {g.alvo > 0 ? <span className="mark" style={{ left: `${wAlvo.toFixed(1)}%` }} /> : null}
                        </span>
                        {avisoTxt ? (
                          <span className="val-warn small" style={{ fontWeight: 600 }}>
                            {avisoTxt}
                          </span>
                        ) : null}
                      </button>
                      {isOpen ? (
                        <div className="expand-det">
                          {g.itensPrevistos.length === 0 ? (
                            <span className="muted">Nenhum gasto previsto neste grupo.</span>
                          ) : (
                            g.itensPrevistos.map((x) => (
                              <div key={x.id} className="expand-det-row">
                                <span className="num muted" style={{ minWidth: 44 }}>{formatDataBR(x.data)}</span>
                                <span style={{ flex: 1, minWidth: 0 }}>
                                  {x.descricao || x.categoria} <span className="muted">· {formaNome(x)}</span>
                                </span>
                                <strong className="num">{formatBRLShort(x.valor)}</strong>
                              </div>
                            ))
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="stk">
              <section className="panel">
                <div className="hrow">
                  <h2>Por forma de pagamento</h2>
                  <span
                    className="note"
                    data-tooltip="Compras no cartão são contabilizadas sempre pela data da compra, não da fatura"
                  >
                    Data da compra
                  </span>
                </div>
                <div className="chart-legend" style={{ margin: 0 }}>
                  <span><i className="swl" style={{ background: 'var(--ink-2)' }} />Realizado</span>
                  <span><i className="swl prev" style={{ '--c': 'var(--ink-2)' } as CSSProperties} />Previsto</span>
                </div>
                <div className="list">
                  {resumo.porFormaPagamento.map((f, i) => {
                    const key = `f-${i}`;
                    const isOpen = aberto === key;
                    const wReal = Math.min(100, (f.realizado / maxForma) * 100);
                    const wPrev = Math.min(100 - wReal, (f.previsto / maxForma) * 100);
                    return (
                      <div key={f.id || f.nome} className="expand-row">
                        <button
                          type="button"
                          className="expand-btn"
                          aria-expanded={isOpen}
                          onClick={() => setAberto(isOpen ? null : key)}
                        >
                          <span className="expand-top">
                            <span className="expand-name">
                              <span className="dot" style={{ background: f.cor, width: 12, height: 12 }} />
                              <span>{f.nome}</span>
                            </span>
                            <span className="expand-vals num">
                              <strong>{formatBRL(f.realizado)}</strong>
                              {f.previsto > 0 ? <span className="muted">+ {formatBRLShort(f.previsto)} prev.</span> : null}
                              <Icon name="down" size={16} className="chev" />
                            </span>
                          </span>
                          <span className="bar" style={{ height: 8 }}>
                            {wReal > 0 ? <span style={{ width: `${wReal.toFixed(1)}%`, background: f.cor }} /> : null}
                            {wPrev > 0 ? (
                              <span className="prev" style={{ width: `${wPrev.toFixed(1)}%`, '--c': f.cor } as CSSProperties} />
                            ) : null}
                          </span>
                        </button>
                        {isOpen ? (
                          <div className="expand-det">
                            {f.itensPrevistos.length === 0 ? (
                              <span className="muted">Nenhum gasto previsto aqui.</span>
                            ) : (
                              f.itensPrevistos.map((x) => (
                                <div key={x.id} className="expand-det-row">
                                  <span className="num muted" style={{ minWidth: 44 }}>{formatDataBR(x.data)}</span>
                                  <span style={{ flex: 1, minWidth: 0 }}>
                                    {x.descricao || x.categoria} <span className="muted">· {x.grupo || x.categoria}</span>
                                  </span>
                                  <strong className="num">{formatBRLShort(x.valor)}</strong>
                                </div>
                              ))
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel">
                <div className="hrow">
                  <h2>Compromissos de {proxMesLabel}</h2>
                  <button
                    type="button"
                    className="btn btn-sm"
                    data-tooltip="Gerenciar contas fixas permanentes e parcelamentos"
                    onClick={() => navigate('recorrentes')}
                  >
                    Ver todos
                  </button>
                </div>
                {resumo.proximasRecorrentes.length === 0 ? (
                  <div className="muted">Nenhuma recorrente projetada para o próximo mês.</div>
                ) : (
                  <div className="list">
                    {resumo.proximasRecorrentes.slice(0, 5).map((r, idx) => (
                      <div key={`${r.recorrencia_id}-${idx}`} className="row-item">
                        <div className="row-main">
                          <div className="row-title">{r.descricao}</div>
                          <div className="row-sub meta-items">
                            <span>{r.labelParcela ? `Parcela ${r.labelParcela}` : `Fixo, dia ${r.data.slice(8, 10)}`}</span>
                            {r.valor_variavel ? <span>estimado</span> : null}
                          </div>
                        </div>
                        <strong className={`num row-amount ${r.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
                          {r.tipo === 'entrada' ? '+' : '−'} {formatBRLShort(r.valor)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <div>
                <div className="muted">Patrimônio total</div>
                <div className="kpi-val num">{formatBRLShort(snap.patrimonio.total)}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-sm" onClick={() => navigate('patrimonio')}>
                  Ver Patrimônio
                </button>
                <button type="button" className="btn btn-sm" onClick={() => navigate('liberdade')}>
                  Liberdade financeira
                </button>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Lançamentos de {formatMesLabel(mes)}</h2>
              <button
                type="button"
                className="btn btn-sm"
                data-tooltip="Abrir extrato completo com filtros e busca"
                onClick={() => navigate('lancamentos')}
              >
                Ver todos ({resumo.lancamentosDoMes.length})
              </button>
            </div>
            {resumo.lancamentosDoMes.length === 0 ? (
              <div className="empty-state">
                <strong>Sem lançamentos neste mês ainda</strong>
                <button type="button" className="btn btn-primary" onClick={() => navigate('novo')}>
                  + Novo lançamento
                </button>
              </div>
            ) : (
              <>
                <div className="table-list-head">
                  <span>Descrição e classificação</span>
                  <span>Valor</span>
                </div>
                <div className="list">
                  {resumo.lancamentosDoMes.slice(0, 6).map((l) => {
                    const card = l.cartao_id ? cartaoById.get(l.cartao_id) : null;
                    return (
                      <div key={l.id} className="row-item">
                        <div className="row-main">
                          <div className="row-title">
                            {l.descricao || l.categoria || 'Sem descrição'}{' '}
                            {l.parcela ? <span className="badge">{l.parcela}</span> : null}{' '}
                            {l.status === 'previsto' ? <span className="badge badge-warn">Previsto</span> : null}
                          </div>
                          <div className="row-sub meta-items">
                            <span className="num">{formatDataBR(l.data)}</span>
                            {l.tipo === 'entrada' ? (
                              <>
                                <span>Entrada</span>
                                <span>{l.categoria}</span>
                              </>
                            ) : (
                              <>
                                <span>{l.grupo}</span>
                                <span>{l.categoria}</span>
                                <span>{card ? card.nome : resolveMetodoPagamento(l.forma_pagamento, snap.config.metodos_pagamento).nome}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <strong className={`num row-amount ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
                          {l.tipo === 'entrada' ? '+' : '−'} {formatBRL(l.valor)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
