import { useMemo, useState, type FormEvent } from 'react';
import { GRUPOS, type Recorrente } from '../../core/schema.ts';
import { roundMoney } from '../lancamentos/lancamentos-domain.ts';
import { calcularParcelaNoMes, projetarRecorrentesNoMes } from './recorrentes-domain.ts';
import { currentMesISO, formatBRL, formatMesLabel, shiftMes } from '../../shared/format.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDeleteBox } from '../../shared/components/ConfirmDeleteBox.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

export function RecorrentesView() {
  const { data, mes, navigate, showToast, setAuthBanner, legacyState } = useApp();
  const { snap } = useSnapshot();
  const [editRecId, setEditRecId] = useState<string | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editValor, setEditValor] = useState('');
  const [editDia, setEditDia] = useState('1');
  const [deleteRecId, setDeleteRecId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const cartoesAtivos = useMemo(
    () => (snap ? snap.Cartoes.filter((c) => c.ativo !== false) : []),
    [snap]
  );
  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  const ativas = useMemo(() => (snap ? snap.Recorrentes.filter((r) => r.ativa !== false) : []), [snap]);
  const inativas = useMemo(() => (snap ? snap.Recorrentes.filter((r) => r.ativa === false) : []), [snap]);
  const permanentes = useMemo(() => ativas.filter((r) => r.modalidade === 'permanente'), [ativas]);
  const temporarias = useMemo(() => ativas.filter((r) => r.modalidade === 'temporaria'), [ativas]);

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
    () =>
      roundMoney(
        temporarias.reduce((acc, r) => {
          const info = calcularParcelaNoMes(r, mes);
          return acc + (r.tipo === 'saida' && info.ativaNoMes ? r.valor_estimado : 0);
        }, 0)
      ),
    [mes, temporarias]
  );

  if (!snap) return <SkeletonView />;

  function startEdit(r: Recorrente) {
    setEditRecId(r.id);
    setDeleteRecId(null);
    setEditDesc(r.descricao);
    setEditValor(String(r.valor_estimado).replace('.', ','));
    setEditDia(String(r.dia_vencimento));
  }

  async function handleSaveEdit(e: FormEvent, rec: Recorrente) {
    e.preventDefault();
    if (busyId) return;
    setBusyId(rec.id);
    try {
      await data.saveRecorrente(
        {
          ...rec,
          descricao: editDesc.trim(),
          valor_estimado: editValor,
          dia_vencimento: Number(editDia) || rec.dia_vencimento,
        },
        { mesCorte: mes }
      );
      setEditRecId(null);
      showToast('Recorrente atualizada (histórico realizado preservado).');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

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
      setDeleteRecId(null);
      showToast(
        desativando
          ? 'Recorrente desativada e lançamentos previstos futuros removidos.'
          : 'Recorrente reativada.'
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
      showToast(`Recorrente "${rec.descricao}" excluída (histórico realizado mantido).`);
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

  function renderRecRow(r: Recorrente) {
    const info = calcularParcelaNoMes(r, mes);
    const card = r.cartao_id ? cartaoById.get(r.cartao_id) : null;
    const isEditing = editRecId === r.id;
    const isConfirmingDel = deleteRecId === r.id;
    const isBusy = busyId === r.id;
    const concluido = r.modalidade === 'temporaria' && !info.ativaNoMes && r.ativa;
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
              {concluido ? <span className="badge">Concluído</span> : null}
            </div>
            <div className="row-sub meta-items">
              <span>Dia {r.dia_vencimento}</span>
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
            {r.modalidade === 'temporaria' && info.ativaNoMes ? (
              <span className="muted num">Restante: {formatBRL(info.saldoRestante)}</span>
            ) : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-sm"
                data-tooltip="Editar descrição, valor estimado ou dia de vencimento (preserva meses já realizados)"
                disabled={isBusy}
                onClick={() => startEdit(r)}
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
                onClick={() => {
                  setDeleteRecId(isConfirmingDel ? null : r.id);
                  setEditRecId(null);
                }}
              >
                <Icon name="trash" size={14} /> Excluir
              </button>
            </div>
          </div>
        </div>

        {r.modalidade === 'temporaria' && (info.totalParcelas || concluido) ? (
          <div className="bar-track" style={{ height: 6 }}>
            <div className="bar-fill" style={{ width: `${pctParc}%`, background: 'var(--accent)' }} />
          </div>
        ) : null}

        {isEditing ? (
          <form
            onSubmit={(e) => handleSaveEdit(e, r)}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))',
              gap: 8,
              background: 'var(--surface2)',
              padding: 12,
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Descrição"
              required
            />
            <input
              type="text"
              inputMode="decimal"
              value={editValor}
              onChange={(e) => setEditValor(e.target.value)}
              placeholder="Valor"
              required
            />
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              value={editDia}
              onChange={(e) => setEditDia(e.target.value)}
              placeholder="Dia"
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="submit"
                className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                disabled={isBusy}
                aria-busy={isBusy || undefined}
              >
                Salvar
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setEditRecId(null)}>
                Cancelar
              </button>
            </div>
          </form>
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
              data-tooltip="Contas mensais contínuas sem data de término (aluguel, internet, assinaturas)."
            >
              ?
            </span>
          </div>
          <div className="kpi-val val-out">{formatBRL(totalPermanentes)}</div>
          <div className="muted">{permanentes.length} conta(s) sem data de fim</div>
        </div>
        <div className="card">
          <div className="kpi-label">
            Parcelamentos e temporárias / mês
            <span
              className="info-hint"
              tabIndex={0}
              data-tooltip="Parcelamentos ativos neste mês com número finito de parcelas e saldo restante."
            >
              ?
            </span>
          </div>
          <div className="kpi-val val-out">{formatBRL(totalTemporarias)}</div>
          <div className="muted">{temporarias.length} compromisso(s) temporário(s)</div>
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
              legacyState.draftNovo = {
                id: '',
                tipo: 'saida',
                status: 'previsto',
                valor: '',
                data: `${mes}-05`,
                descricao: '',
                forma_pagamento: cartoesAtivos.length ? 'cartao' : 'pix_dinheiro',
                cartao_id: cartoesAtivos[0]?.id || '',
                grupo: GRUPOS[0].nome,
                categoria: '',
                conta_id: '',
                repetir: true,
                modalidade: 'permanente',
                total_parcelas: '10',
                valor_variavel: false,
                createdRecId: '',
              };
              navigate('novo');
            }}
          >
            + Nova recorrente
          </button>
        </div>
        {permanentes.length === 0 ? (
          <div className="empty-state">Nenhuma recorrente permanente cadastrada.</div>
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
          <div className="empty-state">Nenhum parcelamento ativo.</div>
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
