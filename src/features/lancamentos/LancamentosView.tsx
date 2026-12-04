import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { GRUPOS, type Lancamento } from '../../core/schema.ts';
import {
  confirmarPrevisto,
  filterLancamentos,
  getCategoriasParaFiltro,
  roundMoney,
} from './lancamentos-domain.ts';
import { loadLoteDraft } from './lote-storage.ts';
import { detectarAlertasTetoAposMudanca } from '../orcamento/orcamento-domain.ts';
import { formatBRL, formatBRLInput, formatDataBR } from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog.tsx';
import { PaginationBar } from '../../shared/components/PaginationBar.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';
import { LoteView } from './LoteView.tsx';

export function LancamentosView() {
  const { data, mes, params, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();

  const aba = params.get('aba') === 'lote' ? 'lote' : 'extrato';
  const mode = data.getMode();
  const hasSavedDraft = useMemo(() => Boolean(loadLoteDraft({ mode })?.etapa === 2), [aba, mode]);

  const [busca, setBusca] = useState('');
  const deferredBusca = useDeferredValue(busca);
  const [tipo, setTipo] = useState('');
  const [status, setStatus] = useState('');
  const [forma, setForma] = useState('');
  const [grupo, setGrupo] = useState('');
  const [categoria, setCategoria] = useState('');
  const [cartaoId, setCartaoId] = useState('');

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmVal, setConfirmVal] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Lancamento | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const resultsRef = useRef<HTMLElement | null>(null);

  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  const categoriasFiltraveis = useMemo(
    () => (snap ? getCategoriasParaFiltro(snap.Categorias, { tipo, grupo }) : []),
    [grupo, snap, tipo]
  );

  const effectiveCat = categoriasFiltraveis.some((c) => c.categoria === categoria) ? categoria : '';

  const lista = useMemo(() => {
    if (!snap) return [];
    return filterLancamentos(snap.Lancamentos, {
      mes,
      tipo,
      grupo,
      categoria: effectiveCat,
      forma_pagamento: forma,
      cartao_id: cartaoId,
      status,
      busca: deferredBusca,
    }).sort((a, b) => b.data.localeCompare(a.data));
  }, [cartaoId, deferredBusca, effectiveCat, forma, grupo, mes, snap, status, tipo]);

  useEffect(() => {
    setPage(1);
  }, [cartaoId, deferredBusca, effectiveCat, forma, grupo, mes, status, tipo]);

  const { entradas, saidas, saldo } = useMemo(() => {
    let ent = 0;
    let sai = 0;
    for (const l of lista) {
      if (l.tipo === 'entrada') ent += l.valor;
      else sai += l.valor;
    }
    const entradasR = roundMoney(ent);
    const saidasR = roundMoney(sai);
    return { entradas: entradasR, saidas: saidasR, saldo: roundMoney(entradasR - saidasR) };
  }, [lista]);

  const entradasCatOpts = useMemo(
    () => categoriasFiltraveis.filter((c) => c.tipo === 'entrada'),
    [categoriasFiltraveis]
  );
  const saidasCatPorGrupo = useMemo(
    () =>
      GRUPOS.map((g) => ({
        grupo: g.nome,
        itens: categoriasFiltraveis.filter((c) => c.tipo === 'saida' && c.grupo === g.nome),
      })).filter((x) => x.itens.length > 0),
    [categoriasFiltraveis]
  );
  const cartoesAtivos = useMemo(
    () => (snap ? snap.Cartoes.filter((c) => c.ativo !== false) : []),
    [snap]
  );
  const cartoesInativos = useMemo(
    () => (snap ? snap.Cartoes.filter((c) => c.ativo === false) : []),
    [snap]
  );

  const totalPages = Math.max(1, Math.ceil(lista.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const listaPaginada = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return lista.slice(start, start + pageSize);
  }, [lista, pageSize, safePage]);

  function handlePageChange(nextPage: number) {
    setPage(nextPage);
    setConfirmId(null);
    resultsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  const tabBar = (
    <div className="row wrap" style={{ justifyContent: 'space-between', gap: 12 }}>
      <div className="seg" role="tablist" aria-label="Modo de lançamentos">
        <button
          type="button"
          role="tab"
          className={`seg-btn${aba === 'extrato' ? ' active' : ''}`}
          aria-selected={aba === 'extrato'}
          onClick={() => navigate('lancamentos', '')}
        >
          <Icon name="list" size={15} />
          Extrato
        </button>
        <button
          type="button"
          role="tab"
          className={`seg-btn${aba === 'lote' ? ' active' : ''}`}
          aria-selected={aba === 'lote'}
          onClick={() => navigate('lancamentos', 'aba=lote')}
        >
          <Icon name="rows" size={15} />
          Vários lançamentos{hasSavedDraft ? ' •' : ''}
        </button>
      </div>
      <div className="mobile-subnav" style={{ paddingBottom: 0 }}>
        <button type="button" className="chip" onClick={() => navigate('recorrentes')}>Recorrentes</button>
        <button type="button" className="chip" onClick={() => navigate('orcamento')}>Orçamento</button>
      </div>
    </div>
  );

  if (aba === 'lote') {
    return (
      <>
        {tabBar}
        <div id="lanc-lote-root" className="stk">
          <LoteView embedded />
        </div>
      </>
    );
  }

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap) return <SkeletonView />;

  async function handleConfirmSubmit(e: FormEvent, alvo: Lancamento) {
    e.preventDefault();
    if (busyId) return;
    setBusyId(alvo.id);
    const antesLancamentos = snap!.Lancamentos;
    try {
      const atualizado = confirmarPrevisto(alvo, confirmVal);
      await data.saveLancamento(atualizado);
      setConfirmId(null);
      showToast('Lançamento efetivado!', 'success');
      if (atualizado.tipo === 'saida') {
        const depoisSnap = await data.getAllSnapshot();
        const alertas = detectarAlertasTetoAposMudanca({
          mes: atualizado.data.slice(0, 7),
          antesLancamentos,
          depoisLancamentos: depoisSnap.Lancamentos,
          tetos: depoisSnap.Orcamento,
        });
        for (const alerta of alertas) {
          showToast(alerta.mensagem, alerta.severity);
        }
      }
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyId) return;
    const alvo = deleteTarget;
    setBusyId(alvo.id);
    try {
      await data.deleteLancamento(alvo.id);
      setDeleteTarget(null);
      showToast(
        alvo.recorrencia_id && alvo.status === 'previsto'
          ? 'Previsto dispensado neste mês.'
          : 'Lançamento excluído.',
        'warning'
      );
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {tabBar}

      <section className="panel">
        <div className="hrow">
          <h2 className="card-title">Filtros e resumo do mês</h2>
          <div className="row wrap">
            <button
              type="button"
              className="btn btn-sm"
              id="btn-gerenciar-cats"
              data-tooltip="Criar, renomear ou desativar categorias de saída e subcategorias de entrada em Configurações"
              onClick={() => navigate('config', 'aba=categorias')}
            >
              <Icon name="gear" size={15} />
              Gerenciar categorias
            </button>
            <button type="button" className="btn btn-sm btn-primary" id="btn-lanc-novo" onClick={() => navigate('novo')}>
              <Icon name="plus" size={15} />
              Novo
            </button>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 10 }}>
          <input
            id="f-busca"
            type="search"
            placeholder="Buscar por descrição ou categoria..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            enterKeyHint="search"
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8 }}>
            <select id="f-tipo" aria-label="Filtrar por tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos tipos</option>
              <option value="entrada">Entradas</option>
              <option value="saida">Saídas</option>
            </select>
            <select id="f-status" aria-label="Filtrar por status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Todos status</option>
              <option value="realizado">Realizado</option>
              <option value="previsto">Previsto</option>
            </select>
            <select id="f-forma" aria-label="Filtrar por forma" value={forma} onChange={(e) => setForma(e.target.value)}>
              <option value="">Todas formas</option>
              <option value="cartao">Cartão</option>
              <option value="pix_dinheiro">Pix/dinheiro</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(145px,1fr))', gap: 8 }}>
          <select id="f-grupo" aria-label="Filtrar por grupo" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
            <option value="">Todos os grupos</option>
            {GRUPOS.map((g) => (
              <option key={g.nome} value={g.nome}>{g.nome}</option>
            ))}
          </select>
          <select id="f-cat" aria-label="Filtrar por categoria" value={effectiveCat} onChange={(e) => setCategoria(e.target.value)}>
            <option value="">Todas categorias</option>
            {entradasCatOpts.length > 0 ? (
              tipo === 'entrada' ? (
                entradasCatOpts.map((c) => <option key={`e:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)
              ) : (
                <optgroup label="Entradas">
                  {entradasCatOpts.map((c) => <option key={`e:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)}
                </optgroup>
              )
            ) : null}
            {saidasCatPorGrupo.map((bloco) =>
              grupo ? (
                bloco.itens.map((c) => <option key={`s:${bloco.grupo}:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)
              ) : (
                <optgroup key={bloco.grupo} label={bloco.grupo}>
                  {bloco.itens.map((c) => <option key={`s:${bloco.grupo}:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)}
                </optgroup>
              )
            )}
          </select>
          <select id="f-cartao" aria-label="Filtrar por cartão" value={cartaoId} onChange={(e) => setCartaoId(e.target.value)}>
            <option value="">Todos cartões</option>
            {cartoesAtivos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            {cartoesInativos.length > 0 ? (
              <optgroup label="Desativados">
                {cartoesInativos.map((c) => <option key={c.id} value={c.id}>{c.nome} (desativado)</option>)}
              </optgroup>
            ) : null}
          </select>
          <button
            type="button"
            className="btn btn-sm"
            id="f-limpar"
            data-tooltip="Resetar todos os filtros e a busca"
            onClick={() => {
              setBusca('');
              setTipo('');
              setStatus('');
              setForma('');
              setGrupo('');
              setCategoria('');
              setCartaoId('');
            }}
          >
            <Icon name="reset" size={14} />
            Limpar filtros
          </button>
        </div>

        <div id="lanc-summary" className="summary-strip">
          <span className="muted">
            <strong>{lista.length}</strong> lançamento(s) exibido(s)
          </span>
          <div className="summary-metrics num">
            <span className="val-in" data-tooltip="Soma das entradas exibidas nos filtros atuais">
              Entradas: + {formatBRL(entradas)}
            </span>
            <span className="val-out" data-tooltip="Soma das saídas exibidas nos filtros atuais">
              Saídas: − {formatBRL(saidas)}
            </span>
            <span className={saldo < 0 ? 'val-warn' : ''} data-tooltip="Entradas menos saídas exibidas">
              Saldo: {formatBRL(saldo)}
            </span>
          </div>
        </div>
      </section>

      <section ref={resultsRef} id="lanc-results" className="panel">
        {lista.length === 0 ? (
          <div className="empty-state">
            <strong>Nenhum lançamento encontrado neste mês</strong>
            <p className="muted" style={{ margin: 0 }}>Ajuste os filtros ou registre um novo lançamento.</p>
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => navigate('novo')}>
                <Icon name="plus" size={15} />
                Novo lançamento
              </button>
              <button type="button" className="btn" onClick={() => navigate('lancamentos', 'aba=lote')}>
                <Icon name="rows" size={15} />
                Vários lançamentos
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="table-list-head">
              <span>Data, descrição e classificação</span>
              <span>Valor e ações</span>
            </div>
            <div className="list">
              {listaPaginada.map((l) => {
                const card = l.cartao_id ? cartaoById.get(l.cartao_id) : null;
                const metaParts =
                  l.tipo === 'entrada'
                    ? ['Entrada', l.categoria || 'Sem subcategoria']
                    : [l.grupo, l.categoria || 'Sem categoria', l.forma_pagamento === 'cartao' ? card?.nome || 'Cartão' : 'Pix/dinheiro'];
                const isConfirming = confirmId === l.id;
                const isBusy = busyId === l.id;

                return (
                  <div
                    key={l.id}
                    className={`row-item${isBusy ? ' is-busy-surface' : ''}`}
                    style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div className="row-main">
                        <div className="row-title">
                          {l.descricao || l.categoria || 'Sem descrição'}{' '}
                          {l.parcela ? <span className="badge">{l.parcela}</span> : null}{' '}
                          {l.status === 'previsto' ? (
                            <span
                              className="st"
                              data-tooltip="Ainda previsto — clique em Confirmar para efetivar com o valor real"
                            >
                              <Icon name="clock" size={12} />
                              previsto
                            </span>
                          ) : null}
                        </div>
                        <div className="row-sub meta-items">
                          <span className="num">{formatDataBR(l.data)}</span>
                          {card ? (
                            <span className="meta-chip">
                              <span className="dot" style={{ background: card.cor }} />
                              {metaParts[2]}
                            </span>
                          ) : null}
                          {metaParts.slice(0, card ? 2 : metaParts.length).map((part, idx) => (
                            <span key={`${part}-${idx}`}>{part}</span>
                          ))}
                        </div>
                      </div>
                      <div className="row-right" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                        <strong className={`num row-amount ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
                          {l.tipo === 'entrada' ? '+' : '−'} {formatBRL(l.valor)}
                        </strong>
                        <div className="row" style={{ gap: 6 }}>
                          {l.status === 'previsto' ? (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={isBusy}
                              data-tooltip="Efetivar lançamento previsto ajustando o valor real se necessário"
                              onClick={() => {
                                setConfirmId(l.id);
                                setConfirmVal(formatBRLInput(l.valor));
                              }}
                            >
                              Confirmar
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            data-tooltip="Editar dados deste lançamento"
                            onClick={() => navigate('novo', `edit=${encodeURIComponent(l.id)}`)}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className={`btn btn-danger btn-sm btn-icon${isBusy ? ' is-busy' : ''}`}
                            disabled={isBusy}
                            aria-busy={isBusy || undefined}
                            aria-label="Excluir lançamento"
                            data-tooltip="Excluir este lançamento"
                            onClick={() => setDeleteTarget(l)}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {isConfirming ? (
                      <form
                        className="confirm-inline"
                        onSubmit={(e) => handleConfirmSubmit(e, l)}
                        style={{
                          display: 'flex',
                          gap: 8,
                          alignItems: 'center',
                          background: 'var(--sunken)',
                          padding: 10,
                          borderRadius: 'var(--r-sm)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <label className="field-label" style={{ whiteSpace: 'nowrap' }}>Valor real (R$)</label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={confirmVal}
                          onChange={(e) => setConfirmVal(sanitizeMoneyInput(e.target.value))}
                          onBlur={() => setConfirmVal((v) => formatMoneyBlur(v))}
                          required
                          style={{ flex: 1, minWidth: 120 }}
                        />
                        <button
                          type="submit"
                          className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
                          disabled={isBusy}
                        >
                          Efetivar
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setConfirmId(null)}>
                          Cancelar
                        </button>
                      </form>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <PaginationBar
              page={safePage}
              pageSize={pageSize}
              totalItems={lista.length}
              onPageChange={handlePageChange}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.recorrencia_id && deleteTarget.status === 'previsto'
            ? 'Remover previsto deste mês?'
            : 'Excluir lançamento?'
        }
        description={
          deleteTarget?.recorrencia_id && deleteTarget.status === 'previsto'
            ? 'Este lançamento previsto sai apenas deste mês e não será recriado automaticamente. Os demais meses da recorrência continuam ativos.'
            : 'Esta ação remove o lançamento da planilha e não pode ser desfeita.'
        }
        summary={
          deleteTarget ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                <strong>{deleteTarget.descricao || deleteTarget.categoria || 'Sem descrição'}</strong>
                <strong className={`num ${deleteTarget.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
                  {deleteTarget.tipo === 'entrada' ? '+' : '−'} {formatBRL(deleteTarget.valor)}
                </strong>
              </div>
              <div className="muted small">
                {[
                  formatDataBR(deleteTarget.data),
                  deleteTarget.tipo === 'entrada' ? 'Entrada' : deleteTarget.grupo,
                  deleteTarget.categoria,
                  deleteTarget.parcela ? `Parcela ${deleteTarget.parcela}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </>
          ) : null
        }
        confirmLabel={
          deleteTarget?.recorrencia_id && deleteTarget.status === 'previsto'
            ? 'Remover deste mês'
            : 'Excluir lançamento'
        }
        busy={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
