import { useMemo, useState } from 'react';
import type { Recorrente } from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';
import { calcularParcelaNoMes, projetarRecorrentesNoMes } from './recorrentes-domain.ts';
import { currentMesISO, formatBRL, formatMesLabel, shiftMes } from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDeleteBox } from '../../shared/components/ConfirmDeleteBox.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export function RecorrentesView() {
  const { data, mes, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();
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
        const info = calcularParcelaNoMes(r, mes);
        return info.estado === 'ativa';
      }),
    [ativas, mes]
  );

  const temporarias = useMemo(
    () =>
      ativas.filter((r) => {
        if (r.modalidade !== 'temporaria') return false;
        const info = calcularParcelaNoMes(r, mes);
        return info.estado === 'ativa';
      }),
    [ativas, mes]
  );

  const agendadas = useMemo(
    () =>
      ativas
        .filter((r) => calcularParcelaNoMes(r, mes).estado === 'futura')
        .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio)),
    [ativas, mes]
  );

  const concluidas = useMemo(
    () =>
      ativas.filter((r) => {
        const info = calcularParcelaNoMes(r, mes);
        return info.estado === 'concluida';
      }),
    [ativas, mes]
  );

  const projecaoMeses = useMemo(() => {
    if (!snap) return [];
    return [1, 2, 3].map((offset) => {
      const m = shiftMes(mes, offset);
      const itens = projetarRecorrentesNoMes(m, snap.Recorrentes, snap.Lancamentos);
      const total = roundMoney(itens.reduce((acc, i) => acc + (i.tipo === 'saida' ? i.valor : 0), 0));
      return { mes: m, itens, total };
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

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap) return <SkeletonView />;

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
    const futura = info.estado === 'futura';
    const concluido = info.estado === 'concluida';
    const mesInicioLabel = r.data_inicio ? formatMesLabel(r.data_inicio.slice(0, 7), true) : '';
    const pctParc = concluido
      ? 100
      : futura
        ? 0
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
              {futura && mesInicioLabel ? (
                <span className="badge">Começa em {mesInicioLabel}</span>
              ) : null}{' '}
              {futura && r.modalidade === 'temporaria' && info.totalParcelas ? (
                <span className="badge">{info.totalParcelas} parcelas</span>
              ) : null}{' '}
              {concluido ? <span className="badge">Concluído</span> : null}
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
                <span>Pix/dinheiro</span>
              ) : null}
            </div>
          </div>
          <div className="row-right" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <strong className={`num row-amount ${r.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
              {r.tipo === 'entrada' ? '+' : '−'} {formatBRL(r.valor_estimado)}
            </strong>
            {r.modalidade === 'temporaria' && (info.ativaNoMes || futura) ? (
              <span className="muted num">
                {futura ? `Total: ${formatBRL(info.saldoRestante)}` : `Restante: ${formatBRL(info.saldoRestante)}`}
              </span>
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
      <div className="mobile-subnav">
        <button type="button" className="chip" onClick={() => navigate('lancamentos')}>Lançamentos</button>
        <button type="button" className="chip active" onClick={() => navigate('recorrentes')}>Recorrentes</button>
        <button type="button" className="chip" onClick={() => navigate('orcamento')}>Orçamento</button>
      </div>

      <div className="grid-2">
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

      {agendadas.length > 0 ? (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Agendadas para próximos meses ({agendadas.length})</h2>
            <span className="muted">Começam depois de {formatMesLabel(mes, true)}</span>
          </div>
          <div className="list">{agendadas.map(renderRecRow)}</div>
        </section>
      ) : null}

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Projeção dos próximos 3 meses</h2>
          <span className="muted">Permanentes + parcelamentos</span>
        </div>
        <div className="grid-2">
          {projecaoMeses.map((pm) => (
            <div key={pm.mes} style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)', padding: 14 }}>
              <div className="row-sub" style={{ justifyContent: 'space-between', marginBottom: 8, fontSize: 15 }}>
                <strong style={{ color: 'var(--text)' }}>{formatMesLabel(pm.mes)}</strong>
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

      {concluidas.length > 0 ? (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Concluídos ({concluidas.length})</h2>
          </div>
          <div className="list">{concluidas.map(renderRecRow)}</div>
        </section>
      ) : null}

      {inativas.length > 0 ? (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Desativadas ({inativas.length})</h2>
          </div>
          <div className="list">{inativas.map(renderRecRow)}</div>
        </section>
      ) : null}
    </>
  );
}
