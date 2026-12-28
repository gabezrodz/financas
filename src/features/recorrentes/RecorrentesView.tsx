import { useEffect, useMemo, useState } from 'react';
import { resolveMetodoPagamento, type Recorrente } from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';
import { calcularParcelaNoMes, projetarRecorrentesNoMes } from './recorrentes-domain.ts';
import { currentMesISO, formatBRL, formatMesLabel, shiftMes } from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDeleteBox } from '../../shared/components/ConfirmDeleteBox.tsx';
import { PaginationBar } from '../../shared/components/PaginationBar.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export function RecorrentesView() {
  const { data, mes, changeMes, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();
  const [aba, setAba] = useState<'ativas' | 'encerradas'>('ativas');
  const [buscaEnc, setBuscaEnc] = useState('');
  const [pageEnc, setPageEnc] = useState(1);
  const [pageSizeEnc, setPageSizeEnc] = useState(10);
  const [deleteRecId, setDeleteRecId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  const ativas = useMemo(() => (snap ? snap.Recorrentes.filter((r) => r.ativa !== false) : []), [snap]);
  const inativas = useMemo(() => (snap ? snap.Recorrentes.filter((r) => r.ativa === false) : []), [snap]);

  const permanentes = useMemo(
    () =>
      ativas.filter((r) => {
        if (r.modalidade !== 'permanente') return false;
        return calcularParcelaNoMes(r, mes).estado === 'ativa';
      }),
    [ativas, mes]
  );

  const temporarias = useMemo(
    () =>
      ativas.filter((r) => {
        if (r.modalidade !== 'temporaria') return false;
        return calcularParcelaNoMes(r, mes).estado === 'ativa';
      }),
    [ativas, mes]
  );

  const concluidas = useMemo(
    () => ativas.filter((r) => calcularParcelaNoMes(r, mes).estado === 'concluida'),
    [ativas, mes]
  );

  const encerradasTodas = useMemo(() => {
    const lista = [...concluidas, ...inativas];
    const q = buscaEnc.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((r) =>
      `${r.descricao} ${r.categoria} ${r.grupo}`.toLowerCase().includes(q)
    );
  }, [buscaEnc, concluidas, inativas]);

  useEffect(() => {
    setPageEnc(1);
  }, [buscaEnc, mes, aba]);

  const totalPagesEnc = Math.max(1, Math.ceil(encerradasTodas.length / pageSizeEnc));
  const safePageEnc = Math.min(pageEnc, totalPagesEnc);
  const encerradasPaginadas = useMemo(() => {
    const start = (safePageEnc - 1) * pageSizeEnc;
    return encerradasTodas.slice(start, start + pageSizeEnc);
  }, [encerradasTodas, pageSizeEnc, safePageEnc]);

  const projecaoMeses = useMemo(() => {
    if (!snap) return [];
    return [1, 2, 3].map((offset) => {
      const m = shiftMes(mes, offset);
      const itens = projetarRecorrentesNoMes(m, snap.Recorrentes, snap.Lancamentos);
      const total = roundMoney(itens.reduce((acc, i) => acc + (i.tipo === 'saida' ? i.valor : 0), 0));
      return { offset, mes: m, itens, total };
    });
  }, [mes, snap]);

  const totalPermanentes = useMemo(
    () => roundMoney(permanentes.reduce((acc, r) => acc + (r.tipo === 'saida' ? r.valor_estimado : 0), 0)),
    [permanentes]
  );

  const totalTemporarias = useMemo(
    () => roundMoney(temporarias.reduce((acc, r) => acc + (r.tipo === 'saida' ? r.valor_estimado : 0), 0)),
    [temporarias]
  );

  const totalRecorrenteMes = roundMoney(totalPermanentes + totalTemporarias);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap) return <SkeletonView />;

  const totalEncerradas = concluidas.length + inativas.length;

  async function handleToggle(rec: Recorrente) {
    if (busyId) return;
    setBusyId(rec.id);
    try {
      const desativando = rec.ativa !== false;
      const mesHoje = currentMesISO();
      const mesCorte = mes < mesHoje ? mes : mesHoje;
      await data.saveRecorrente(
        { ...rec, ativa: !desativando },
        desativando ? { mesCorte } : {}
      );
      if (!desativando) {
        await data.gerarPrevistos(mes);
      }
      setDeleteRecId(null);
      showToast(
        desativando
          ? 'Recorrente desativada e lançamentos previstos futuros removidos.'
          : 'Recorrente reativada.',
        desativando ? 'warning' : 'success'
      );
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete(rec: Recorrente) {
    if (busyId) return;
    setBusyId(rec.id);
    try {
      await data.deleteRecorrente(rec.id);
      setDeleteRecId(null);
      showToast(`Recorrente "${rec.descricao}" excluída (histórico realizado mantido).`, 'warning');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

  function renderRecRow(r: Recorrente) {
    const info = calcularParcelaNoMes(r, mes);
    const card = r.cartao_id ? cartaoById.get(r.cartao_id) : null;
    const isConfirmingDel = deleteRecId === r.id;
    const isBusy = busyId === r.id;
    const concluido = info.estado === 'concluida';
    const desativada = r.ativa === false;
    const mesInicioLabel = r.data_inicio ? formatMesLabel(r.data_inicio.slice(0, 7), true) : '';
    const pctParc = concluido
      ? 100
      : info.totalParcelas
        ? Math.min(100, Math.round(((info.numeroParcela || 0) / info.totalParcelas) * 100))
        : 0;

    return (
      <div
        key={r.id}
        className={`row-item${isBusy ? ' is-busy-surface' : ''}`}
        style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div className="row-main">
            <div className="row-title">
              {r.descricao}{' '}
              {r.valor_variavel ? (
                <span
                  className="badge"
                  data-tooltip="Gera lançamento previsto estimado; você confirma o valor real quando a conta chegar"
                >
                  Valor variável
                </span>
              ) : null}{' '}
              {info.labelParcela ? <span className="badge badge-ok">Parcela {info.labelParcela}</span> : null}{' '}
              {concluido ? <span className="badge">Concluído</span> : null}{' '}
              {desativada ? <span className="badge">Desativada</span> : null}
            </div>
            <div className="row-sub meta-items">
              <span>Dia {r.dia_vencimento}</span>
              {mesInicioLabel ? <span>Início: {mesInicioLabel}</span> : null}
              <span>{r.grupo || 'Entrada'}</span>
              {r.categoria ? <span>{r.categoria}</span> : null}
              {card ? (
                <span className="meta-chip">
                  <span className="dot" style={{ background: card.cor }} />
                  {card.nome}
                </span>
              ) : r.tipo === 'saida' ? (
                <span>{resolveMetodoPagamento(r.forma_pagamento, snap!.config.metodos_pagamento).nome}</span>
              ) : null}
            </div>
          </div>
          <div className="row-right" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <strong className={`num row-amount ${r.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
              {r.tipo === 'entrada' ? '+' : '−'} {formatBRL(r.valor_estimado)}
            </strong>
            {r.modalidade === 'temporaria' && info.ativaNoMes ? (
              <span className="muted num">Restante: {formatBRL(info.saldoRestante)}</span>
            ) : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-sm"
                data-tooltip="Abrir no formulário completo para editar valor, data de início, parcelas, categoria ou pagamento"
                disabled={isBusy}
                onClick={() => navigate('novo', `editRec=${encodeURIComponent(r.id)}`)}
              >
                Editar
              </button>
              <button
                type="button"
                className={`btn btn-sm${isBusy ? ' is-busy' : ''}`}
                disabled={isBusy}
                aria-busy={isBusy || undefined}
                data-tooltip={
                  r.ativa
                    ? 'Desativa e remove lançamentos previstos futuros (mantém o que já foi pago)'
                    : 'Reativar geração automática nos meses futuros'
                }
                onClick={() => handleToggle(r)}
              >
                {r.ativa ? 'Desativar' : 'Reativar'}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={isBusy}
                data-tooltip="Excluir esta recorrente e seus lançamentos previstos pendentes (mantém o histórico pago)"
                onClick={() => setDeleteRecId(isConfirmingDel ? null : r.id)}
              >
                <Icon name="trash" size={14} /> Excluir
              </button>
            </div>
          </div>
        </div>

        {r.modalidade === 'temporaria' && (info.totalParcelas || concluido) ? (
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${pctParc}%`, background: 'var(--accent)' }} />
          </div>
        ) : null}

        {isConfirmingDel ? (
          <ConfirmDeleteBox
            title={`Excluir "${r.descricao}"?`}
            description="Remove esta recorrência e seus lançamentos previstos ainda não pagos. Lançamentos já realizados continuam no histórico."
            expectedText={r.descricao}
            busy={isBusy}
            onConfirm={() => handleConfirmDelete(r)}
            onCancel={() => setDeleteRecId(null)}
          />
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className="row wrap" style={{ justifyContent: 'space-between', gap: 12 }}>
        <div className="seg" role="tablist" aria-label="Filtro de recorrentes">
          <button
            type="button"
            role="tab"
            className={`seg-btn${aba === 'ativas' ? ' active' : ''}`}
            aria-selected={aba === 'ativas'}
            onClick={() => setAba('ativas')}
          >
            <Icon name="repeat" size={15} />
            Ativas no mês
          </button>
          <button
            type="button"
            role="tab"
            className={`seg-btn${aba === 'encerradas' ? ' active' : ''}`}
            aria-selected={aba === 'encerradas'}
            onClick={() => setAba('encerradas')}
          >
            <Icon name="clock" size={15} />
            Encerradas ({totalEncerradas})
          </button>
        </div>
        <div className="mobile-subnav" style={{ paddingBottom: 0 }}>
          <button type="button" className="chip" onClick={() => navigate('lancamentos')}>Lançamentos</button>
          <button type="button" className="chip active" onClick={() => navigate('recorrentes')}>Recorrentes</button>
          <button type="button" className="chip" onClick={() => navigate('orcamento')}>Orçamento</button>
        </div>
      </div>

      {aba === 'encerradas' ? (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Concluídas e desativadas</h2>
              <p className="note" style={{ marginTop: 2 }}>
                Parcelamentos já finalizados até {formatMesLabel(mes, true)} e contas desativadas.
              </p>
            </div>
            <span className="muted num">{encerradasTodas.length} item(ns)</span>
          </div>

          {totalEncerradas > 0 ? (
            <input
              type="search"
              enterKeyHint="search"
              placeholder="Buscar encerradas por descrição ou categoria..."
              value={buscaEnc}
              onChange={(e) => setBuscaEnc(e.target.value)}
            />
          ) : null}

          {encerradasTodas.length === 0 ? (
            <div className="empty-state">
              {totalEncerradas === 0
                ? 'Nenhuma recorrente concluída ou desativada.'
                : 'Nenhum item encontrado para essa busca.'}
            </div>
          ) : (
            <>
              <div className="list">{encerradasPaginadas.map(renderRecRow)}</div>
              <PaginationBar
                page={safePageEnc}
                pageSize={pageSizeEnc}
                totalItems={encerradasTodas.length}
                onPageChange={setPageEnc}
                onPageSizeChange={(nextSize) => {
                  setPageSizeEnc(nextSize);
                  setPageEnc(1);
                }}
              />
            </>
          )}
        </section>
      ) : (
        <>
          <div className="grid-3">
            <div className="card">
              <div className="kpi-label">
                Custos fixos permanentes / mês
                <span
                  className="info-hint"
                  tabIndex={0}
                  data-tooltip="Contas mensais contínuas ativas no mês selecionado (aluguel, internet, assinaturas)."
                >
                  ?
                </span>
              </div>
              <div className="kpi-val val-out">{formatBRL(totalPermanentes)}</div>
              <div className="muted">
                {permanentes.length} conta(s) ativa(s) em {formatMesLabel(mes, true)}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">
                Parcelamentos e temporárias / mês
                <span
                  className="info-hint"
                  tabIndex={0}
                  data-tooltip="Parcelamentos ativos no mês selecionado com número finito de parcelas e saldo restante."
                >
                  ?
                </span>
              </div>
              <div className="kpi-val val-out">{formatBRL(totalTemporarias)}</div>
              <div className="muted">
                {temporarias.length} compromisso(s) ativo(s) em {formatMesLabel(mes, true)}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">
                Total de custo recorrente do mês atual
                <span
                  className="info-hint"
                  tabIndex={0}
                  data-tooltip="Soma dos custos fixos permanentes com os parcelamentos e compromissos temporários ativos neste mês."
                >
                  ?
                </span>
              </div>
              <div className="kpi-val val-out">{formatBRL(totalRecorrenteMes)}</div>
              <div className="muted">
                {permanentes.length + temporarias.length} compromisso(s) no total em {formatMesLabel(mes, true)}
              </div>
            </div>
          </div>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Custos fixos permanentes</h2>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                id="btn-nova-rec"
                data-tooltip="Criar nova conta recorrente ou parcelamento"
                onClick={() => {
                  const q = new URLSearchParams({
                    tipo: 'saida',
                    status: 'previsto',
                    mes,
                    repetir: '1',
                    modalidade: 'permanente',
                  });
                  navigate('novo', q.toString());
                }}
              >
                + Nova recorrente
              </button>
            </div>
            {permanentes.length === 0 ? (
              <div className="empty-state">
                Nenhuma recorrente permanente ativa em {formatMesLabel(mes)}.
              </div>
            ) : (
              <>
                <div className="table-list-head">
                  <span>Descrição e vencimento</span>
                  <span>Valor mensal e ações</span>
                </div>
                <div className="list">{permanentes.map(renderRecRow)}</div>
              </>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Parcelamentos e compromissos temporários</h2>
            </div>
            {temporarias.length === 0 ? (
              <div className="empty-state">
                Nenhum parcelamento ativo em {formatMesLabel(mes)}.
              </div>
            ) : (
              <>
                <div className="table-list-head">
                  <span>Descrição, progresso e vencimento</span>
                  <span>Parcela, saldo restante e ações</span>
                </div>
                <div className="list">{temporarias.map(renderRecRow)}</div>
              </>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Projeção dos próximos 3 meses</h2>
              <span className="muted">Clique no mês para abrir</span>
            </div>
            <div className="grid-2">
              {projecaoMeses.map((pm) => (
                <div key={pm.mes} style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)', padding: 14 }}>
                  <div className="row-sub" style={{ justifyContent: 'space-between', marginBottom: 8, fontSize: 15 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: '0 6px', minHeight: 32, marginLeft: -6 }}
                      data-tooltip={`Abrir ${formatMesLabel(pm.mes)}`}
                      onClick={() => changeMes(pm.offset)}
                    >
                      <strong style={{ color: 'var(--text)' }}>{formatMesLabel(pm.mes)}</strong>
                      <Icon name="right" size={14} />
                    </button>
                    <strong className="num val-out">{formatBRL(pm.total)}</strong>
                  </div>
                  {pm.itens.length === 0 ? (
                    <div className="muted">Sem compromissos projetados.</div>
                  ) : (
                    pm.itens.map((it, idx) => (
                      <div
                        key={`${it.recorrencia_id}-${idx}`}
                        className="row-sub"
                        style={{ justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--line)' }}
                      >
                        <span>
                          {it.descricao} {it.labelParcela ? `(${it.labelParcela})` : ''} {it.valor_variavel ? '· est.' : ''}
                        </span>
                        <span className={`num ${it.tipo === 'entrada' ? 'val-in' : ''}`}>
                          {it.tipo === 'entrada' ? '+' : '−'} {formatBRL(it.valor)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
