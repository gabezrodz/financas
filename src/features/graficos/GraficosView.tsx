import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import {
  calcularDadosGraficosMes,
  calcularSomaCategorias,
  type MetaRealLinha,
} from './graficos-domain.ts';
import { formatPctBR } from '../../shared/charts.ts';
import { formatBRL, formatBRLShort, formatDataBR, todayISO } from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { StackedBar } from '../../shared/components/StackedBar.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export function GraficosView() {
  const { data, mes, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();

  const [bucket, setBucket] = useState<string>('lib');
  const [alocShowTotal, setAlocShowTotal] = useState(false);
  const [modoPag, setModoPag] = useState<'todos' | 'pix' | 'cartao'>('todos');
  const [verTodasCats, setVerTodasCats] = useState(false);
  const [selCatsOverride, setSelCatsOverride] = useState<string[] | null>(null);
  const [nomeCombo, setNomeCombo] = useState('');
  const [selFluxo, setSelFluxo] = useState<string | null>(null);
  const [selMetaReal, setSelMetaReal] = useState<string | null>(null);
  const [selCompItem, setSelCompItem] = useState<string | null>(null);
  const [selCat, setSelCat] = useState<string | null>(null);
  const [selCf, setSelCf] = useState<string | null>(null);
  const [somaDetAberto, setSomaDetAberto] = useState(false);

  useEffect(() => {
    setSelFluxo(null);
    setSelMetaReal(null);
    setSelCat(null);
    setSelCf(null);
    setSelCatsOverride(null);
    setSomaDetAberto(false);
  }, [mes]);

  const dados = useMemo(() => {
    if (!snap) return null;
    return calcularDadosGraficosMes({
      mes,
      hojeISO: todayISO(),
      lancamentos: snap.Lancamentos,
      recorrentes: snap.Recorrentes,
      categorias: snap.Categorias,
      valoresInvestimento: snap.ValoresInvestimento,
      contas: snap.Contas,
      saldos: snap.Saldos,
      config: snap.config,
    });
  }, [mes, snap]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !dados) return <SkeletonView />;

  const allCatNames = dados.gastosPorCategoria.map((c) => c.nome);
  const selCats = selCatsOverride ?? allCatNames.slice(0, 4);

  const fatiaAtiva =
    dados.alocacaoInvestimentos.fatias.find((f) => f.id === bucket) ||
    dados.alocacaoInvestimentos.fatias[1];
  const maxItemComp = Math.max(1, ...(fatiaAtiva.itens || []).map((i) => i.valor));

  const valByModo = (c: { pix: number; cartao: number; total: number }) =>
    modoPag === 'pix' ? c.pix : modoPag === 'cartao' ? c.cartao : c.total;
  const catsOrd = dados.gastosPorCategoria
    .filter((c) => valByModo(c) > 0)
    .sort((a, b) => valByModo(b) - valByModo(a));
  const maxCatVal = catsOrd.length ? valByModo(catsOrd[0]) : 1;
  const totCatVal = catsOrd.reduce((acc, c) => acc + valByModo(c), 0);
  const catsVisiveis = verTodasCats ? catsOrd : catsOrd.slice(0, 8);

  const maxCf = Math.max(1, ...dados.custosFixos.itens.map((c) => c.valor));
  const somaRes = calcularSomaCategorias({
    categoriasSelecionadas: selCats,
    gastosPorCategoria: dados.gastosPorCategoria,
  });
  const somasSalvas = snap.config.somas_salvas || [];

  const grupoFluxoSel = selFluxo ? dados.fluxoPorGrupo.find((g) => g.nome === selFluxo) : null;
  const allMrLinhas: MetaRealLinha[] = [...dados.metaVsReal.linhas, dados.metaVsReal.total];
  const mrSel = selMetaReal ? allMrLinhas.find((l) => l.nome === selMetaReal) : null;

  async function handleSaveCombo(e: FormEvent) {
    e.preventDefault();
    const nome = nomeCombo.trim();
    if (!nome || selCats.length === 0) return;
    try {
      const current = snap!.config.somas_salvas || [];
      const next = [
        ...current.filter((s) => s.nome.toLowerCase() !== nome.toLowerCase()),
        { id: `soma-${Date.now().toString(36)}`, nome, categorias: selCats.slice() },
      ];
      await data.saveConfig({ somas_salvas: next });
      setNomeCombo('');
      showToast(`Combinação "${nome}" salva!`);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  async function handleDeleteCombo(id: string) {
    try {
      const next = (snap!.config.somas_salvas || []).filter((s) => s.id !== id);
      await data.saveConfig({ somas_salvas: next });
      showToast('Combinação removida.');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    }
  }

  function renderMetaRealRow(l: MetaRealLinha, bold = false) {
    const ativo = selMetaReal === l.nome;
    return (
      <button
        key={l.nome}
        type="button"
        className="chart-click-row"
        data-graf-mr={l.nome}
        aria-pressed={ativo}
        style={
          bold
            ? { borderTop: '1px solid var(--line)', marginTop: 4, paddingTop: 10, borderRadius: 0 }
            : undefined
        }
        onClick={() => setSelMetaReal(ativo ? null : l.nome)}
      >
        <div className="mr-row" style={{ padding: 0 }}>
          <span style={{ fontSize: 13.5, fontWeight: bold ? 700 : 500 }}>{l.nome}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="mr-bar-line">
              <div className="mr-track">
                <span
                  style={{
                    width: `${Math.min(100, (l.metaPct / dados!.metaVsReal.escalaMax) * 100).toFixed(1)}%`,
                    background: 'var(--meta)',
                  }}
                />
              </div>
              <span className="mr-val num muted">{l.metaPct}%</span>
            </div>
            <div className="mr-bar-line">
              <div className="mr-track">
                <span
                  style={{
                    width: `${Math.min(100, (l.realPct / dados!.metaVsReal.escalaMax) * 100).toFixed(1)}%`,
                    background: l.cor,
                  }}
                />
              </div>
              <span className={`mr-val num ${l.acima ? 'val-warn' : ''}`} style={{ fontWeight: 700 }}>
                {formatPctBR(l.realPct)}
              </span>
            </div>
          </div>
        </div>
      </button>
    );
  }

  return (
    <>
      <div className="hrow" style={{ marginBottom: 0 }}>
        <span className={`badge ${dados.ehFuturo ? 'badge-warn' : ''}`}>{dados.seloPeriodo}</span>
        <span className="note">Toque ou clique em qualquer segmento ou barra para inspecionar os valores exatos.</span>
      </div>

      <section className="band">
        <div><span className="k">Entradas</span><b className="val-in">{formatBRLShort(dados.kpis.entradas)}</b></div>
        <div><span className="k">Saídas</span><b>{formatBRLShort(dados.kpis.saidas)}</b></div>
        <div><span className="k">Investido no mês</span><b className="val-accent">{formatBRLShort(dados.kpis.investidoMes)}</b></div>
        <div><span className="k">Balanço do mês</span><b className={dados.kpis.balanco < 0 ? 'val-warn' : ''}>{formatBRLShort(dados.kpis.balanco)}</b></div>
        <div><span className="k">Saldo em conta</span><b>{formatBRLShort(dados.kpis.saldoEmConta)}</b></div>
      </section>

      <div className="split">
        <section className="panel">
          <div className="hrow">
            <div>
              <h2>Para onde foi o dinheiro</h2>
              <p className="note">Clique num segmento ou grupo para ver as categorias.</p>
            </div>
            {grupoFluxoSel ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSelFluxo(null)}>
                Ver total
              </button>
            ) : null}
          </div>
          <div className="stacked-block">
            <StackedBar
              barId="fluxo"
              selectedKey={grupoFluxoSel?.nome || null}
              parts={dados.fluxoPorGrupo}
              summaryLabel={grupoFluxoSel ? grupoFluxoSel.nome : 'Saídas do mês'}
              summaryValue={formatBRLShort(grupoFluxoSel ? grupoFluxoSel.valor : dados.kpis.saidas)}
              summarySub={grupoFluxoSel ? formatPctBR(grupoFluxoSel.pct) : ''}
              ariaLabel={`Saídas por grupo: ${dados.fluxoPorGrupo.map((g) => `${g.nome} ${formatPctBR(g.pct)}`).join(', ')}`}
              onSelect={(k) => setSelFluxo((cur) => (cur === k ? null : k))}
            />
            <div className="donut-legend" style={{ gap: 4 }}>
              {dados.fluxoPorGrupo.map((g) => (
                <button
                  key={g.nome}
                  type="button"
                  className="chart-click-row donut-leg-row"
                  data-graf-fluxo={g.nome}
                  aria-pressed={selFluxo === g.nome}
                  onClick={() => setSelFluxo((cur) => (cur === g.nome ? null : g.nome))}
                >
                  <span className="dot" style={{ background: g.cor }} />
                  <span style={{ flex: 1 }}>{g.nome}</span>
                  <strong className="num">{formatBRLShort(g.valor)}</strong>
                  <span className="muted num" style={{ minWidth: 48, textAlign: 'right' }}>
                    {formatPctBR(g.pct)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {grupoFluxoSel ? (
            <div className="det">
              <div className="hrow" style={{ margin: 0 }}>
                <strong>
                  {grupoFluxoSel.nome} · {formatBRL(grupoFluxoSel.valor)} ({formatPctBR(grupoFluxoSel.pct)})
                </strong>
              </div>
              {grupoFluxoSel.categorias.length === 0 ? (
                <span className="muted">Nenhum lançamento neste grupo no mês.</span>
              ) : (
                grupoFluxoSel.categorias.map((c) => (
                  <div key={c.nome} className="row" style={{ justifyContent: 'space-between' }}>
                    <span>{c.nome}</span>
                    <span className="num">
                      <strong>{formatBRL(c.valor)}</strong>{' '}
                      <span className="muted">({formatPctBR(c.pctGrupo)})</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          ) : null}
        </section>

        <section className="panel">
          <div className="hrow">
            <h2>Meta × real (% da renda)</h2>
            <div className="chart-legend" style={{ margin: 0 }}>
              <span><i className="swl" style={{ background: 'var(--meta)' }} />Meta</span>
              <span><i className="swl" style={{ background: 'var(--accent)' }} />Real (cor do grupo)</span>
            </div>
          </div>
          <div>
            {dados.metaVsReal.linhas.map((l) => renderMetaRealRow(l))}
            {renderMetaRealRow(dados.metaVsReal.total, true)}
          </div>
          {mrSel ? (
            <div className="det">
              <div className="hrow" style={{ margin: 0 }}>
                <strong>{mrSel.nome}</strong>
                <span className={`st ${mrSel.acima ? 'bad' : 'ok'}`}>
                  <Icon name={mrSel.acima ? 'alert' : 'check'} size={13} />
                  {mrSel.acima
                    ? `passou ${formatBRL(Math.abs(mrSel.diferenca))}`
                    : `folga de ${formatBRL(Math.abs(mrSel.diferenca))}`}
                </span>
              </div>
              <div className="row wrap num" style={{ justifyContent: 'space-between' }}>
                <span>Real: <strong>{formatBRL(mrSel.valor)}</strong> ({formatPctBR(mrSel.realPct)})</span>
                <span>Meta: <strong>{formatBRL(mrSel.metaValor)}</strong> ({mrSel.metaPct}%)</span>
              </div>
            </div>
          ) : (
            <p className="note">
              Clique em qualquer linha para comparar valores exatos em R$. Escala de 0 a {dados.metaVsReal.escalaMax}%.
            </p>
          )}
        </section>
      </div>

      <div className="split">
        <section className="panel">
          <div className="hrow">
            <div>
              <h2>Alocação dos investimentos</h2>
              <p className="note">Posição de hoje — clique num segmento ou botão para ver a composição.</p>
            </div>
            <strong
              className="num"
              style={{ fontSize: 15 }}
              data-tooltip={`Total investido hoje somando Reserva, Liberdade financeira e Metas: ${formatBRL(dados.alocacaoInvestimentos.total)}`}
            >
              Total: {formatBRLShort(dados.alocacaoInvestimentos.total)}
            </strong>
          </div>
          <div className="stacked-block">
            <StackedBar
              barId="aloc"
              selectedKey={alocShowTotal ? null : fatiaAtiva.id}
              parts={dados.alocacaoInvestimentos.fatias}
              summaryLabel={alocShowTotal ? 'Total investido' : fatiaAtiva.nome}
              summaryValue={formatBRLShort(alocShowTotal ? dados.alocacaoInvestimentos.total : fatiaAtiva.total)}
              summarySub={alocShowTotal ? '100%' : formatPctBR(fatiaAtiva.pct)}
              ariaLabel={`Alocação: ${dados.alocacaoInvestimentos.fatias.map((f) => `${f.nome} ${formatPctBR(f.pct)}`).join(', ')}`}
              onSelect={(k) => {
                if (!alocShowTotal && bucket === k) {
                  setAlocShowTotal(true);
                } else {
                  setAlocShowTotal(false);
                  setBucket(k);
                }
                setSelCompItem(null);
              }}
            />
            <div className="donut-legend" style={{ gap: 8 }}>
              {dados.alocacaoInvestimentos.fatias.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="alloc-btn"
                  style={{ '--c': f.cor } as CSSProperties}
                  aria-pressed={!alocShowTotal && f.id === fatiaAtiva.id}
                  onClick={() => {
                    setAlocShowTotal(false);
                    setBucket(f.id);
                    setSelCompItem(null);
                  }}
                >
                  <span className="dot" style={{ background: f.cor, width: 12, height: 12 }} />
                  <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <strong>{f.nome}</strong>
                    <span className="muted num">{formatBRLShort(f.total)}</span>
                  </span>
                  <strong className="num" style={{ fontSize: 17 }}>{formatPctBR(f.pct)}</strong>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="hrow">
            <h2>Composição</h2>
            <div className="seg" role="group" aria-label="Escolha o grupo">
              {dados.alocacaoInvestimentos.fatias.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`seg-btn${f.id === fatiaAtiva.id ? ' active' : ''}`}
                  aria-pressed={f.id === fatiaAtiva.id}
                  onClick={() => {
                    setAlocShowTotal(false);
                    setBucket(f.id);
                    setSelCompItem(null);
                  }}
                >
                  {f.curto}
                </button>
              ))}
            </div>
          </div>
          <div className="meta-items">
            <strong>{fatiaAtiva.nome}</strong>
            <span className="muted num">{formatBRL(fatiaAtiva.total)}</span>
            <span className="muted num">{formatPctBR(fatiaAtiva.pct)} do investido</span>
          </div>
          {fatiaAtiva.id === 'res' && fatiaAtiva.reservaInfo ? (
            <>
              <div className="bar-track" style={{ height: 14, marginBottom: 4 }}>
                <div
                  className="bar-fill"
                  style={{ width: `${fatiaAtiva.reservaInfo.pctIdeal.toFixed(1)}%`, background: fatiaAtiva.cor }}
                />
                <div className="bar-target" style={{ left: `${fatiaAtiva.reservaInfo.posMinPct.toFixed(1)}%` }} />
              </div>
              <div className="row num muted small" style={{ justifyContent: 'space-between' }}>
                <span>R$ 0</span>
                <span>Mínimo {formatBRLShort(fatiaAtiva.reservaInfo.minimo)}</span>
                <span>Ideal {formatBRLShort(fatiaAtiva.reservaInfo.ideal)}</span>
              </div>
              <p
                style={{ margin: '6px 0 0', fontWeight: 600 }}
                className={fatiaAtiva.reservaInfo.status === 'abaixo_minimo' ? 'val-warn' : 'val-accent'}
              >
                {fatiaAtiva.reservaInfo.mensagem}
              </p>
            </>
          ) : fatiaAtiva.itens.length === 0 ? (
            <div className="muted">Nenhum valor registrado neste grupo ainda.</div>
          ) : (
            <div className="col" style={{ gap: 6 }}>
              {fatiaAtiva.itens.map((it) => {
                const pct = fatiaAtiva.total > 0 ? (it.valor / fatiaAtiva.total) * 100 : 0;
                const compKey = `${fatiaAtiva.id}:${it.nome}`;
                const ativo = selCompItem === compKey;
                return (
                  <div key={compKey}>
                    <button
                      type="button"
                      className="chart-click-row"
                      aria-pressed={ativo}
                      onClick={() => setSelCompItem(ativo ? null : compKey)}
                    >
                      <div className="col" style={{ gap: 5 }}>
                        <div className="row" style={{ justifyContent: 'space-between', fontSize: 13.5 }}>
                          <span>{it.nome}</span>
                          <span className="num">
                            <strong>{formatPctBR(pct)}</strong>{' '}
                            <span className="muted">· {formatBRLShort(it.valor)}</span>
                          </span>
                        </div>
                        <div className="bar-track" style={{ height: 8 }}>
                          <div
                            className="bar-fill"
                            style={{ width: `${Math.min(100, (it.valor / maxItemComp) * 100).toFixed(1)}%`, background: fatiaAtiva.cor }}
                          />
                        </div>
                      </div>
                    </button>
                    {ativo ? (
                      <div className="det">
                        <div className="row wrap num" style={{ justifyContent: 'space-between' }}>
                          <span>Valor hoje: <strong>{formatBRL(it.valor)}</strong></span>
                          <span>Aportado: <strong>{formatBRL(it.aportado)}</strong></span>
                          <span>
                            Rendimento:{' '}
                            <strong className={it.rendimento < 0 ? 'val-warn' : 'val-in'}>
                              {it.rendimento >= 0 ? '+' : '−'} {formatBRL(Math.abs(it.rendimento))}
                              {it.rendimentoPct !== null ? ` (${formatPctBR(it.rendimentoPct)})` : ''}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="split">
        <section className="panel">
          <div className="hrow">
            <h2>Gastos por categoria</h2>
            <div className="seg" role="group" aria-label="Filtrar por forma de pagamento">
              {([
                ['todos', 'Todos'],
                ['pix', 'Pix/dinheiro'],
                ['cartao', 'Cartão'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`seg-btn${modoPag === id ? ' active' : ''}`}
                  aria-pressed={modoPag === id}
                  onClick={() => setModoPag(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="chart-legend" style={{ justifyContent: 'space-between', margin: 0 }}>
            <div className="row wrap" style={{ gap: 16 }}>
              <span><i className="swl" style={{ background: 'var(--pix)' }} />Pix e dinheiro</span>
              <span><i className="swl" style={{ background: 'var(--card)' }} />Cartão</span>
            </div>
            <span className="num">Total: <strong>{formatBRLShort(totCatVal)}</strong></span>
          </div>
          {catsVisiveis.length === 0 ? (
            <div className="muted">Nenhum gasto registrado com este filtro.</div>
          ) : (
            <div className="col" style={{ gap: 4 }}>
              {catsVisiveis.map((c) => {
                const v = valByModo(c);
                const pct = totCatVal > 0 ? (v / totCatVal) * 100 : 0;
                const ativo = selCat === c.nome;
                return (
                  <div key={c.nome}>
                    <button
                      type="button"
                      className="chart-click-row"
                      aria-pressed={ativo}
                      onClick={() => setSelCat(ativo ? null : c.nome)}
                    >
                      <div className="cat-row">
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{c.nome}</div>
                          <div className="muted" style={{ fontSize: 11.5 }}>{c.grupo}</div>
                        </div>
                        <div className="stack" style={{ height: 12 }}>
                          {modoPag !== 'cartao' && c.pix > 0 ? (
                            <span style={{ width: `${((c.pix / maxCatVal) * 100).toFixed(1)}%`, background: 'var(--pix)' }} />
                          ) : null}
                          {modoPag !== 'pix' && c.cartao > 0 ? (
                            <span style={{ width: `${((c.cartao / maxCatVal) * 100).toFixed(1)}%`, background: 'var(--card)' }} />
                          ) : null}
                        </div>
                        <div className="col-right num" style={{ fontSize: 13.5 }}>
                          <strong>{formatBRLShort(v)}</strong>{' '}
                          <span className="muted">· {formatPctBR(pct)}</span>
                        </div>
                      </div>
                    </button>
                    {ativo ? (
                      <div className="det">
                        <div className="row wrap num" style={{ justifyContent: 'space-between' }}>
                          <span>Pix/dinheiro: <strong>{formatBRL(c.pix)}</strong></span>
                          <span>Cartão: <strong>{formatBRL(c.cartao)}</strong></span>
                          <span>Total: <strong>{formatBRL(c.total)}</strong> ({formatPctBR(pct)})</span>
                        </div>
                        {(c.itens || []).slice(0, 6).map((it, idx) => (
                          <div
                            key={`${it.data}-${idx}`}
                            className="row small"
                            style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 4 }}
                          >
                            <span className="muted num">{formatDataBR(it.data)} · {it.descricao}</span>
                            <strong className="num">{formatBRL(it.valor)}</strong>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
          {catsOrd.length > 8 ? (
            <button
              type="button"
              className="btn btn-sm"
              id="btn-graf-todas-cats"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setVerTodasCats((v) => !v)}
            >
              {verTodasCats ? 'Mostrar só as 8 maiores' : `Ver todas (${catsOrd.length})`}
            </button>
          ) : null}
        </section>

        <section className="panel">
          <div className="hrow">
            <h2>Custos fixos detalhados</h2>
            <strong className="num">{formatBRLShort(dados.custosFixos.total)}</strong>
          </div>
          {dados.custosFixos.itens.length === 0 ? (
            <div className="muted">Nenhum custo fixo registrado neste mês.</div>
          ) : (
            <div className="col" style={{ gap: 4 }}>
              {dados.custosFixos.itens.map((c) => {
                const ativo = selCf === c.nome;
                return (
                  <div key={c.nome}>
                    <button
                      type="button"
                      className="chart-click-row"
                      aria-pressed={ativo}
                      onClick={() => setSelCf(ativo ? null : c.nome)}
                    >
                      <div className="col" style={{ gap: 5 }}>
                        <div className="row" style={{ justifyContent: 'space-between', fontSize: 13.5 }}>
                          <span>{c.nome}</span>
                          <span className="num">
                            <strong>{formatBRLShort(c.valor)}</strong>{' '}
                            <span className="muted">· {formatPctBR(c.pct)}</span>
                          </span>
                        </div>
                        <div className="bar-track" style={{ height: 8 }}>
                          <div
                            className="bar-fill"
                            style={{ width: `${Math.min(100, (c.valor / maxCf) * 100).toFixed(1)}%`, background: 'var(--s-blue)' }}
                          />
                        </div>
                      </div>
                    </button>
                    {ativo ? (
                      <div className="det">
                        <div className="row wrap num" style={{ justifyContent: 'space-between' }}>
                          <span>Valor exato: <strong>{formatBRL(c.valor)}</strong></span>
                          <span>Dos custos fixos: <strong>{formatPctBR(c.pct)}</strong></span>
                          <span>Da renda: <strong>{formatPctBR(c.pctRenda)}</strong></span>
                        </div>
                        {(c.itens || []).slice(0, 6).map((it, idx) => (
                          <div
                            key={`${it.data}-${idx}`}
                            className="row small"
                            style={{ justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 4 }}
                          >
                            <span className="muted num">{formatDataBR(it.data)} · {it.descricao}</span>
                            <strong className="num">{formatBRL(it.valor)}</strong>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="panel">
        <div>
          <h2>Soma de categorias</h2>
          <p className="note">
            Combine categorias para ver o total de um tema (ex.: tudo de comida) no Pix e no cartão. Clique na barra para ver item a item.
          </p>
        </div>

        {somasSalvas.length > 0 ? (
          <div className="chips">
            {somasSalvas.map((s) => (
              <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="chip ring"
                  onClick={() => setSelCatsOverride(s.categorias.slice())}
                >
                  {s.nome} ({s.categorias.length})
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-icon btn-ghost"
                  aria-label={`Remover combinação ${s.nome}`}
                  onClick={() => void handleDeleteCombo(s.id)}
                >
                  <Icon name="x" size={14} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="chips" role="group" aria-label="Selecionar categorias para somar">
          {allCatNames.length === 0 ? (
            <span className="muted">Sem categorias com gasto neste mês.</span>
          ) : (
            allCatNames.map((nome) => {
              const active = selCats.includes(nome);
              return (
                <button
                  key={nome}
                  type="button"
                  className={`chip${active ? ' active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    const next = active ? selCats.filter((n) => n !== nome) : [...selCats, nome];
                    setSelCatsOverride(next);
                  }}
                >
                  {nome}
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          className="chart-click-row"
          aria-pressed={somaDetAberto}
          onClick={() => setSomaDetAberto((v) => !v)}
        >
          <div className="donut-wrap" style={{ gap: 20 }}>
            <div>
              <div className="muted">Total combinado</div>
              <div className="big-num" style={{ fontSize: 28 }}>{formatBRL(somaRes.total)}</div>
            </div>
            <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div
                className="stack"
                style={{ height: 16 }}
                role="img"
                aria-label={`Pix e dinheiro ${formatPctBR(somaRes.pctPix)}, cartão ${formatPctBR(somaRes.pctCartao)}`}
              >
                {somaRes.pctPix > 0 ? (
                  <span style={{ width: `${somaRes.pctPix.toFixed(1)}%`, background: 'var(--pix)' }} />
                ) : null}
                {somaRes.pctCartao > 0 ? (
                  <span style={{ width: `${somaRes.pctCartao.toFixed(1)}%`, background: 'var(--card)' }} />
                ) : null}
              </div>
              <div className="row wrap num small" style={{ justifyContent: 'space-between' }}>
                <span><strong>Pix e dinheiro</strong> {formatBRL(somaRes.pix)} · {formatPctBR(somaRes.pctPix)}</span>
                <span><strong>Cartão</strong> {formatBRL(somaRes.cartao)} · {formatPctBR(somaRes.pctCartao)}</span>
              </div>
            </div>
          </div>
        </button>

        {somaDetAberto && somaRes.detalhes.length > 0 ? (
          <div className="det">
            {somaRes.detalhes.map((d) => (
              <div key={d.nome} className="row wrap num" style={{ justifyContent: 'space-between' }}>
                <span>
                  <strong>{d.nome}</strong> <span className="muted small">({d.grupo})</span>
                </span>
                <span className="meta-items num">
                  <span>Pix {formatBRL(d.pix)}</span>
                  <span>Cartão {formatBRL(d.cartao)}</span>
                  <strong>{formatBRL(d.total)}</strong>
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <form
          id="form-salvar-soma"
          onSubmit={handleSaveCombo}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 12, borderTop: '1px solid var(--line)' }}
        >
          <input
            id="input-nome-soma"
            type="text"
            value={nomeCombo}
            onChange={(e) => setNomeCombo(e.target.value)}
            placeholder="Salvar combinação como (ex.: Comida)"
            style={{ flex: 1, minWidth: 180 }}
          />
          <button type="submit" className="btn btn-sm" disabled={selCats.length === 0}>
            Salvar combinação
          </button>
        </form>
      </section>
    </>
  );
}
