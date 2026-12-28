import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { GRUPOS, resolveMetodoPagamento, type Lancamento } from '../../core/schema.ts';
import {
  confirmarPrevisto,
  filterLancamentos,
  getCategoriasParaFiltro,
  roundMoney,
  sortLancamentos,
  type LancamentoSortKey,
} from './lancamentos-domain.ts';
import { loadLoteDraft } from './lote-storage.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import { formatBRL, formatBRLInput, formatDataBR, todayISO } from '../../shared/format.ts';
import { formatMoneyBlur, sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog.tsx';
import { PaginationBar } from '../../shared/components/PaginationBar.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';
import { LoteView } from './LoteView.tsx';

const GRUPO_COR_BY_NOME = new Map<string, string>(GRUPOS.map((g) => [g.nome, g.cor]));
const DIAS_SEMANA_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const MESES_CURTOS_LOWER = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

const SORT_OPTIONS: ReadonlyArray<{ value: LancamentoSortKey; label: string }> = [
  { value: 'data_desc', label: 'Data (mais recente)' },
  { value: 'data_asc', label: 'Data (mais antiga)' },
  { value: 'valor_desc', label: 'Maior valor' },
  { value: 'valor_asc', label: 'Menor valor' },
  { value: 'descricao_asc', label: 'Descrição (A–Z)' },
  { value: 'descricao_desc', label: 'Descrição (Z–A)' },
  { value: 'categoria_asc', label: 'Categoria (A–Z)' },
  { value: 'categoria_desc', label: 'Categoria (Z–A)' },
];

function addDaysISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function formatDayHeading(iso: string, hoje: string, ontem: string): string {
  if (!iso || iso.length < 10) return 'Sem data';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const mesTxt = MESES_CURTOS_LOWER[(m || 1) - 1] || '';
  const dataCurta = `${String(d).padStart(2, '0')} ${mesTxt}`;
  if (iso.slice(0, 10) === hoje) return `Hoje · ${dataCurta}`;
  if (iso.slice(0, 10) === ontem) return `Ontem · ${dataCurta}`;
  const dow = DIAS_SEMANA_CURTOS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] || '';
  return `${dataCurta} · ${dow}`;
}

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
  const [sortBy, setSortBy] = useState<LancamentoSortKey>('data_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmVal, setConfirmVal] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Lancamento | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  const resultsRef = useRef<HTMLElement | null>(null);
  const buscaInputRef = useRef<HTMLInputElement | null>(null);
  const confirmInputRef = useRef<HTMLInputElement | null>(null);
  const confirmTriggerRef = useRef<HTMLButtonElement | null>(null);

  const hoje = todayISO();
  const ontem = useMemo(() => addDaysISO(hoje, -1), [hoje]);

  // Atalho "/" para focar a busca rapidamente no desktop
  useEffect(() => {
    if (aba !== 'extrato') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      e.preventDefault();
      buscaInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aba]);

  // Foco automático no input ao abrir confirmação inline
  useEffect(() => {
    if (confirmId) {
      confirmInputRef.current?.focus();
      confirmInputRef.current?.select();
    }
  }, [confirmId]);

  const cartaoById = useMemo(
    () => new Map((snap?.Cartoes || []).map((c) => [c.id, c])),
    [snap]
  );

  const totalMesLancs = useMemo(
    () => (snap ? filterLancamentos(snap.Lancamentos, { mes }) : []),
    [mes, snap]
  );

  const totalPrevistosMes = useMemo(
    () => totalMesLancs.filter((l) => l.status === 'previsto').length,
    [totalMesLancs]
  );

  const effectiveForma = tipo === 'entrada' ? '' : forma;
  const effectiveGrupo = tipo === 'entrada' ? '' : grupo;
  const effectiveCartaoId = tipo === 'entrada' || effectiveForma === 'pix_dinheiro' ? '' : cartaoId;

  const categoriasFiltraveis = useMemo(
    () => (snap ? getCategoriasParaFiltro(snap.Categorias, { tipo, grupo: effectiveGrupo }) : []),
    [effectiveGrupo, snap, tipo]
  );

  const effectiveCat = categoriasFiltraveis.some((c) => c.categoria === categoria) ? categoria : '';

  const lista = useMemo(() => {
    if (!snap) return [];
    const filtrados = filterLancamentos(snap.Lancamentos, {
      mes,
      tipo,
      grupo: effectiveGrupo,
      categoria: effectiveCat,
      forma_pagamento: effectiveForma,
      cartao_id: effectiveCartaoId,
      status,
      busca: deferredBusca,
    });
    return sortLancamentos(filtrados, sortBy);
  }, [deferredBusca, effectiveCartaoId, effectiveCat, effectiveForma, effectiveGrupo, mes, snap, sortBy, status, tipo]);

  useEffect(() => {
    setPage(1);
  }, [deferredBusca, effectiveCartaoId, effectiveCat, effectiveForma, effectiveGrupo, mes, sortBy, status, tipo]);

  const resumo = useMemo(() => {
    let entradasReal = 0;
    let saidasReal = 0;
    let entradasPrev = 0;
    let saidasPrev = 0;
    let qtdPrev = 0;
    for (const l of lista) {
      if (l.status === 'previsto') {
        qtdPrev += 1;
        if (l.tipo === 'entrada') entradasPrev += l.valor;
        else saidasPrev += l.valor;
      } else {
        if (l.tipo === 'entrada') entradasReal += l.valor;
        else saidasReal += l.valor;
      }
    }
    const entR = roundMoney(entradasReal);
    const saiR = roundMoney(saidasReal);
    const entP = roundMoney(entradasPrev);
    const saiP = roundMoney(saidasPrev);
    const saldoReal = roundMoney(entR - saiR);
    const saldoPrev = roundMoney(entP - saiP);
    const saldoProjetado = roundMoney(saldoReal + saldoPrev);
    return {
      entradasReal: entR,
      saidasReal: saiR,
      entradasPrev: entP,
      saidasPrev: saiP,
      saldoReal,
      saldoPrev,
      saldoProjetado,
      qtdPrev,
    };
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

  const isDateSorted = sortBy === 'data_desc' || sortBy === 'data_asc';

  const gruposPorDia = useMemo(() => {
    if (!isDateSorted) return [];
    const map = new Map<string, Lancamento[]>();
    for (const item of listaPaginada) {
      const dia = String(item.data || '').slice(0, 10);
      const arr = map.get(dia);
      if (arr) arr.push(item);
      else map.set(dia, [item]);
    }
    return [...map.entries()].map(([dia, itens]) => {
      let saldoDia = 0;
      for (const it of itens) {
        saldoDia += it.tipo === 'entrada' ? it.valor : -it.valor;
      }
      return {
        dia,
        label: formatDayHeading(dia, hoje, ontem),
        saldoDia: roundMoney(saldoDia),
        itens,
      };
    });
  }, [hoje, isDateSorted, listaPaginada, ontem]);

  const advancedFilterCount =
    (status === 'realizado' ? 1 : 0) +
    (effectiveForma ? 1 : 0) +
    (effectiveGrupo ? 1 : 0) +
    (effectiveCat ? 1 : 0) +
    (effectiveCartaoId ? 1 : 0);

  const activeFilterPills = useMemo(() => {
    const pills: Array<{ key: string; label: string; clear: () => void }> = [];
    if (busca.trim()) pills.push({ key: 'busca', label: `Busca: "${busca.trim()}"`, clear: () => setBusca('') });
    if (tipo) pills.push({ key: 'tipo', label: tipo === 'entrada' ? 'Entradas' : 'Saídas', clear: () => setTipo('') });
    if (status) {
      pills.push({
        key: 'status',
        label: status === 'previsto' ? 'Previstos' : 'Realizados',
        clear: () => setStatus(''),
      });
    }
    if (effectiveForma) {
      const metodos = snap?.config.metodos_pagamento || [];
      pills.push({
        key: 'forma',
        label:
          effectiveForma === 'cartao'
            ? 'Cartão'
            : resolveMetodoPagamento(effectiveForma, metodos).nome,
        clear: () => setForma(''),
      });
    }
    if (effectiveGrupo) pills.push({ key: 'grupo', label: `Grupo: ${effectiveGrupo}`, clear: () => setGrupo('') });
    if (effectiveCat) pills.push({ key: 'cat', label: `Categoria: ${effectiveCat}`, clear: () => setCategoria('') });
    if (effectiveCartaoId) {
      const cardName = cartaoById.get(effectiveCartaoId)?.nome || 'Cartão';
      pills.push({ key: 'cartao', label: `Cartão: ${cardName}`, clear: () => setCartaoId('') });
    }
    return pills;
  }, [busca, cartaoById, effectiveCartaoId, effectiveCat, effectiveForma, effectiveGrupo, snap, status, tipo]);

  const hasAnyFilter = activeFilterPills.length > 0;

  function clearAllFilters() {
    setBusca('');
    setTipo('');
    setStatus('');
    setForma('');
    setGrupo('');
    setCategoria('');
    setCartaoId('');
  }

  function toggleColumnSort(field: 'data' | 'descricao' | 'categoria' | 'valor') {
    setSortBy((prev) => {
      if (field === 'data') return prev === 'data_desc' ? 'data_asc' : 'data_desc';
      if (field === 'valor') return prev === 'valor_desc' ? 'valor_asc' : 'valor_desc';
      if (field === 'descricao') return prev === 'descricao_asc' ? 'descricao_desc' : 'descricao_asc';
      return prev === 'categoria_asc' ? 'categoria_desc' : 'categoria_asc';
    });
  }

  function getAriaSort(field: 'data' | 'descricao' | 'categoria' | 'valor'): 'ascending' | 'descending' | 'none' {
    if (sortBy === `${field}_asc`) return 'ascending';
    if (sortBy === `${field}_desc`) return 'descending';
    return 'none';
  }

  function handlePageChange(nextPage: number) {
    setPage(nextPage);
    setConfirmId(null);
    resultsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }

  function closeInlineConfirm(restoreFocus = false) {
    setConfirmId(null);
    if (restoreFocus) {
      requestAnimationFrame(() => confirmTriggerRef.current?.focus());
    }
  }

  function handleTabKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      navigate('lancamentos', aba === 'extrato' ? 'aba=lote' : '');
    }
  }

  const tabBar = (
    <div className="lanc-top-head">
      <div className="row wrap" style={{ justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <div
          className="seg"
          role="tablist"
          aria-label="Modo de lançamentos"
          onKeyDown={handleTabKeyDown}
        >
          <button
            id="tab-extrato"
            type="button"
            role="tab"
            className={`seg-btn${aba === 'extrato' ? ' active' : ''}`}
            aria-selected={aba === 'extrato'}
            aria-controls="panel-extrato"
            tabIndex={aba === 'extrato' ? 0 : -1}
            onClick={() => navigate('lancamentos', '')}
          >
            <Icon name="list" size={15} />
            Extrato
          </button>
          <button
            id="tab-lote"
            type="button"
            role="tab"
            className={`seg-btn${aba === 'lote' ? ' active' : ''}`}
            aria-selected={aba === 'lote'}
            aria-controls="panel-lote"
            tabIndex={aba === 'lote' ? 0 : -1}
            onClick={() => navigate('lancamentos', 'aba=lote')}
          >
            <Icon name="rows" size={15} />
            Vários lançamentos
            {hasSavedDraft ? (
              <span className="tab-draft-pill" title="Há um rascunho salvo neste aparelho">
                rascunho
              </span>
            ) : null}
          </button>
        </div>

        {aba === 'extrato' ? (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            id="btn-lanc-novo"
            onClick={() => navigate('novo')}
          >
            <Icon name="plus" size={15} />
            Novo lançamento
          </button>
        ) : null}
      </div>

      <nav className="mobile-subnav lanc-mobile-shortcuts" aria-label="Outras áreas financeiras">
        <span className="small mut" style={{ alignSelf: 'center', marginRight: 2 }}>Ir para:</span>
        <button type="button" className="chip" onClick={() => navigate('recorrentes')}>Recorrentes</button>
        <button type="button" className="chip" onClick={() => navigate('orcamento')}>Orçamento</button>
      </nav>
    </div>
  );

  if (aba === 'lote') {
    return (
      <>
        {tabBar}
        <div id="panel-lote" role="tabpanel" aria-labelledby="tab-lote">
          <div id="lanc-lote-root" className="stk">
            <LoteView embedded />
          </div>
        </div>
      </>
    );
  }

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap) return <SkeletonView />;

  const onlyPrevistosSelected = status === 'previsto';
  const saldoPrincipal = onlyPrevistosSelected ? resumo.saldoPrev : resumo.saldoReal;

  async function handleConfirmSubmit(e: FormEvent, alvo: Lancamento) {
    e.preventDefault();
    if (busyId) return;
    setBusyId(alvo.id);
    const antesLancamentos = snap!.Lancamentos;
    try {
      const atualizado = confirmarPrevisto(alvo, confirmVal);
      await data.saveLancamento(atualizado);
      setConfirmId(null);
      showToast('Lançamento confirmado!', 'success');
      if (atualizado.tipo === 'saida') {
        await notificarAlertasTeto({
          data,
          meses: atualizado.data.slice(0, 7),
          antesLancamentos,
          showToast,
        });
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

  function renderRow(l: Lancamento, showDateColumn: boolean) {
    const card = l.cartao_id ? cartaoById.get(l.cartao_id) : null;
    const grupoCor = l.tipo === 'saida' ? GRUPO_COR_BY_NOME.get(l.grupo) : undefined;
    const isConfirming = confirmId === l.id;
    const isBusy = busyId === l.id;
    const itemTitle = l.descricao || l.categoria || 'Sem descrição';
    const gridVariant = showDateColumn ? 'lanc-grid-flat' : 'lanc-grid-grouped';

    return (
      <li
        key={l.id}
        className={`row-item lanc-row${isBusy ? ' is-busy-surface' : ''}${l.status === 'previsto' ? ' is-previsto' : ''}`}
      >
        <div className={`lanc-row-grid ${gridVariant}`}>
          {showDateColumn ? (
            <div className="lanc-col-date num small mut">
              {formatDataBR(l.data)}
            </div>
          ) : null}

          <div className="lanc-col-desc">
            <div className="lanc-title-line">
              <span className="lanc-title-text" title={itemTitle}>{itemTitle}</span>
              {l.parcela ? <span className="badge">{l.parcela}</span> : null}
              {l.status === 'previsto' ? (
                <span className="st st-previsto">
                  <Icon name="clock" size={11} />
                  Previsto
                </span>
              ) : null}
              {showDateColumn ? (
                <span className="lanc-mobile-date num">{formatDataBR(l.data)}</span>
              ) : null}
            </div>
          </div>

          <div className="lanc-col-cat">
            {l.tipo === 'entrada' ? (
              <>
                <span className="meta-chip">
                  <span className="dot" style={{ background: 'var(--accent)' }} />
                  Entrada
                </span>
                <span className="lanc-sep" aria-hidden="true">·</span>
                <span className="lanc-cat-name">{l.categoria || 'Sem subcategoria'}</span>
              </>
            ) : (
              <>
                {l.grupo ? (
                  <>
                    <span className="meta-chip">
                      <span className="dot" style={{ background: grupoCor || 'var(--ink-3)' }} />
                      {l.grupo}
                    </span>
                    <span className="lanc-sep" aria-hidden="true">·</span>
                  </>
                ) : null}
                <span className="lanc-cat-name">{l.categoria || 'Sem categoria'}</span>
              </>
            )}
          </div>

          <div className="lanc-col-pay">
            {l.tipo === 'entrada' ? (
              <span className="small mut lanc-pay-empty">—</span>
            ) : card ? (
              <span
                className="card-pill"
                style={{ '--card-color': card.cor } as CSSProperties}
                title={`Cartão ${card.nome}`}
              >
                <Icon name="wallet" size={11} />
                {card.nome}
              </span>
            ) : l.forma_pagamento === 'cartao' ? (
              <span
                className="card-pill"
                style={{ '--card-color': 'var(--card)' } as CSSProperties}
                title="Cartão"
              >
                <Icon name="wallet" size={11} />
                Cartão
              </span>
            ) : (() => {
              const metodo = resolveMetodoPagamento(l.forma_pagamento, snap!.config.metodos_pagamento);
              return (
                <span
                  className="card-pill"
                  style={{ '--card-color': metodo.cor } as CSSProperties}
                  title={metodo.nome}
                >
                  <Icon name="pix" size={11} />
                  {metodo.nome}
                </span>
              );
            })()}
          </div>

          <div className="lanc-col-val">
            <strong className={`num row-amount ${l.tipo === 'entrada' ? 'val-in' : 'val-out'}`}>
              {l.tipo === 'entrada' ? '+' : '−'} {formatBRL(l.valor)}
            </strong>
          </div>

          <div className="lanc-col-act">
            {l.status === 'previsto' ? (
              <button
                type="button"
                className="btn btn-accent-soft btn-sm"
                disabled={isBusy}
                aria-expanded={isConfirming}
                aria-controls={`confirm-form-${l.id}`}
                onClick={(e) => {
                  confirmTriggerRef.current = e.currentTarget;
                  setConfirmId(isConfirming ? null : l.id);
                  setConfirmVal(formatBRLInput(l.valor));
                }}
              >
                Confirmar
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-icon lanc-act-subtle"
              disabled={isBusy}
              aria-label="Editar lançamento"
              title={`Editar ${itemTitle}`}
              onClick={() => navigate('novo', `edit=${encodeURIComponent(l.id)}`)}
            >
              <Icon name="edit" size={14} />
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-danger btn-sm btn-icon lanc-act-subtle${isBusy ? ' is-busy' : ''}`}
              disabled={isBusy}
              aria-busy={isBusy || undefined}
              aria-label="Excluir lançamento"
              title={`Excluir ${itemTitle}`}
              onClick={() => setDeleteTarget(l)}
            >
              <Icon name="trash" size={14} />
            </button>
          </div>
        </div>

        {isConfirming ? (
          <form
            id={`confirm-form-${l.id}`}
            className="confirm-inline"
            onSubmit={(e) => handleConfirmSubmit(e, l)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeInlineConfirm(true);
              }
            }}
          >
            <label className="field-label" htmlFor={`confirm-val-${l.id}`}>
              Valor real (R$)
            </label>
            <input
              ref={confirmInputRef}
              id={`confirm-val-${l.id}`}
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              value={confirmVal}
              onChange={(e) => setConfirmVal(sanitizeMoneyInput(e.target.value))}
              onBlur={() => setConfirmVal((v) => formatMoneyBlur(v))}
              required
            />
            <button
              type="submit"
              className={`btn btn-primary btn-sm${isBusy ? ' is-busy' : ''}`}
              disabled={isBusy}
            >
              Confirmar valor
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => closeInlineConfirm(true)}
            >
              Cancelar
            </button>
          </form>
        ) : null}
      </li>
    );
  }

  function renderSortButton(field: 'data' | 'descricao' | 'categoria' | 'valor', label: string, alignRight = false) {
    const ariaSort = getAriaSort(field);
    const active = ariaSort !== 'none';
    return (
      <button
        type="button"
        className={`lanc-sort-col${active ? ' active' : ''}${alignRight ? ' right' : ''}`}
        aria-sort={ariaSort}
        onClick={() => toggleColumnSort(field)}
      >
        <span>{label}</span>
        {active ? (
          <Icon name={ariaSort === 'ascending' ? 'up' : 'down'} size={12} />
        ) : null}
      </button>
    );
  }

  return (
    <>
      {tabBar}

      <div id="panel-extrato" role="tabpanel" aria-labelledby="tab-extrato" className="stk">
        <section id="lanc-summary" className="band" aria-label="Resumo financeiro exibido">
          <div>
            <span className="k">{onlyPrevistosSelected ? 'Entradas previstas' : 'Entradas realizadas'}</span>
            <b className="val-in">
              + {formatBRL(onlyPrevistosSelected ? resumo.entradasPrev : resumo.entradasReal)}
            </b>
            {!onlyPrevistosSelected && resumo.entradasPrev > 0 ? (
              <span className="small mut num">+ {formatBRL(resumo.entradasPrev)} previstas</span>
            ) : null}
          </div>
          <div>
            <span className="k">{onlyPrevistosSelected ? 'Saídas previstas' : 'Saídas realizadas'}</span>
            <b className="val-out">
              − {formatBRL(onlyPrevistosSelected ? resumo.saidasPrev : resumo.saidasReal)}
            </b>
            {!onlyPrevistosSelected && resumo.saidasPrev > 0 ? (
              <span className="small mut num">+ {formatBRL(resumo.saidasPrev)} previstas</span>
            ) : null}
          </div>
          <div>
            <span className="k">{onlyPrevistosSelected ? 'Saldo previsto' : 'Saldo realizado'}</span>
            <b className={saldoPrincipal < 0 ? 'val-warn' : ''}>{formatBRL(saldoPrincipal)}</b>
            {!onlyPrevistosSelected && resumo.qtdPrev > 0 ? (
              <span className="small mut num">
                {resumo.qtdPrev} previsto(s) · projetado {formatBRL(resumo.saldoProjetado)}
              </span>
            ) : (
              <span className="small mut">
                {lista.length} {lista.length === 1 ? 'lançamento' : 'lançamentos'}
              </span>
            )}
          </div>
        </section>

        <section className="panel lanc-toolbar" aria-label="Busca e filtros do extrato">
          <div className="lanc-search-row">
            <div className="lanc-search-wrap">
              <span className="lanc-search-icon" aria-hidden="true">
                <Icon name="search" size={16} />
              </span>
              <input
                ref={buscaInputRef}
                id="f-busca"
                type="search"
                aria-label="Buscar lançamentos por descrição ou categoria"
                placeholder="Buscar descrição ou categoria..."
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                enterKeyHint="search"
                autoComplete="off"
              />
            </div>
            <button
              type="button"
              id="btn-toggle-filters"
              className={`btn btn-sm${filtersOpen || advancedFilterCount > 0 ? ' btn-accent-soft' : ''}`}
              aria-expanded={filtersOpen}
              aria-controls="lanc-adv-filters"
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <Icon name="layers" size={15} />
              Filtros{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}
            </button>
          </div>

          <div className="lanc-quick-row">
            <div className="chips" role="group" aria-label="Filtros rápidos">
              <button
                type="button"
                className={`chip${!tipo && !status ? ' active' : ''}`}
                aria-pressed={!tipo && !status}
                onClick={() => {
                  setTipo('');
                  setStatus('');
                }}
              >
                Todos
              </button>
              <button
                type="button"
                className={`chip${tipo === 'entrada' ? ' active' : ''}`}
                aria-pressed={tipo === 'entrada'}
                onClick={() => {
                  const next = tipo === 'entrada' ? '' : 'entrada';
                  setTipo(next);
                  if (next === 'entrada') {
                    setForma('');
                    setGrupo('');
                    setCartaoId('');
                  }
                }}
              >
                Entradas
              </button>
              <button
                type="button"
                className={`chip${tipo === 'saida' ? ' active' : ''}`}
                aria-pressed={tipo === 'saida'}
                onClick={() => setTipo(tipo === 'saida' ? '' : 'saida')}
              >
                Saídas
              </button>
              <button
                type="button"
                className={`chip${status === 'previsto' ? ' active' : ''}`}
                aria-pressed={status === 'previsto'}
                onClick={() => setStatus(status === 'previsto' ? '' : 'previsto')}
              >
                Previstos{totalPrevistosMes > 0 ? ` (${totalPrevistosMes})` : ''}
              </button>
            </div>

            {hasAnyFilter ? (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                id="f-limpar"
                onClick={clearAllFilters}
              >
                <Icon name="reset" size={14} />
                Limpar filtros
              </button>
            ) : null}
          </div>

          <div
            id="lanc-adv-filters"
            className="lanc-collapse"
            data-open={filtersOpen ? 'true' : 'false'}
            aria-hidden={!filtersOpen}
          >
            <div className="lanc-collapse-inner">
              <div className="lanc-adv-grid">
                <div className="field">
                  <label className="field-label" htmlFor="f-status">Status</label>
                  <select
                    id="f-status"
                    value={status}
                    tabIndex={filtersOpen ? 0 : -1}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="">Todos status</option>
                    <option value="realizado">Realizado</option>
                    <option value="previsto">Previsto</option>
                  </select>
                </div>

                {tipo !== 'entrada' ? (
                  <div className="field">
                    <label className="field-label" htmlFor="f-forma">Forma de pagamento</label>
                    <select
                      id="f-forma"
                      value={effectiveForma}
                      tabIndex={filtersOpen ? 0 : -1}
                      onChange={(e) => {
                        const next = e.target.value;
                        setForma(next);
                        if (next && next !== 'cartao') setCartaoId('');
                      }}
                    >
                      <option value="">Todas formas</option>
                      <option value="cartao">Cartão</option>
                      {(() => {
                        const ids = new Set<string>();
                        const opts: Array<{ id: string; nome: string }> = [];
                        for (const m of snap.config.metodos_pagamento) {
                          if (!m.ativo) continue;
                          ids.add(m.id);
                          opts.push({ id: m.id, nome: m.nome });
                        }
                        for (const item of snap.Lancamentos) {
                          if (
                            item.status === 'dispensado' ||
                            item.data?.slice(0, 7) !== mes ||
                            item.tipo !== 'saida' ||
                            !item.forma_pagamento ||
                            item.forma_pagamento === 'cartao'
                          ) continue;
                          if (ids.has(item.forma_pagamento)) continue;
                          ids.add(item.forma_pagamento);
                          opts.push({
                            id: item.forma_pagamento,
                            nome: resolveMetodoPagamento(item.forma_pagamento, snap.config.metodos_pagamento).nome,
                          });
                        }
                        return opts.map((o) => (
                          <option key={o.id} value={o.id}>{o.nome}</option>
                        ));
                      })()}
                    </select>
                  </div>
                ) : null}

                {tipo !== 'entrada' ? (
                  <div className="field">
                    <label className="field-label" htmlFor="f-grupo">Grupo</label>
                    <select
                      id="f-grupo"
                      value={effectiveGrupo}
                      tabIndex={filtersOpen ? 0 : -1}
                      onChange={(e) => setGrupo(e.target.value)}
                    >
                      <option value="">Todos os grupos</option>
                      {GRUPOS.map((g) => (
                        <option key={g.nome} value={g.nome}>{g.nome}</option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div className="field">
                  <label className="field-label" htmlFor="f-cat">Categoria</label>
                  <select
                    id="f-cat"
                    value={effectiveCat}
                    tabIndex={filtersOpen ? 0 : -1}
                    onChange={(e) => setCategoria(e.target.value)}
                  >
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
                      effectiveGrupo ? (
                        bloco.itens.map((c) => <option key={`s:${bloco.grupo}:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)
                      ) : (
                        <optgroup key={bloco.grupo} label={bloco.grupo}>
                          {bloco.itens.map((c) => <option key={`s:${bloco.grupo}:${c.categoria}`} value={c.categoria}>{c.categoria}</option>)}
                        </optgroup>
                      )
                    )}
                  </select>
                </div>

                {tipo !== 'entrada' && effectiveForma !== 'pix_dinheiro' ? (
                  <div className="field">
                    <label className="field-label" htmlFor="f-cartao">Cartão</label>
                    <select
                      id="f-cartao"
                      value={effectiveCartaoId}
                      tabIndex={filtersOpen ? 0 : -1}
                      onChange={(e) => setCartaoId(e.target.value)}
                    >
                      <option value="">Todos cartões</option>
                      {cartoesAtivos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      {cartoesInativos.length > 0 ? (
                        <optgroup label="Desativados">
                          {cartoesInativos.map((c) => <option key={c.id} value={c.id}>{c.nome} (desativado)</option>)}
                        </optgroup>
                      ) : null}
                    </select>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {hasAnyFilter ? (
            <div className="lanc-active-strip">
              <span className="small mut" aria-live="polite" aria-atomic="true">
                Exibindo <strong>{lista.length}</strong> de {totalMesLancs.length} lançamento(s)
              </span>
              <div className="chips">
                {activeFilterPills.map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    className="chip active lanc-active-pill"
                    aria-label={`Remover filtro ${pill.label}`}
                    onClick={pill.clear}
                  >
                    <span>{pill.label}</span>
                    <Icon name="x" size={12} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section ref={resultsRef} id="lanc-results" className="panel lanc-results-panel" aria-labelledby="lanc-results-heading">
          <div className="lanc-list-bar">
            <h2 id="lanc-results-heading" className="lanc-list-count">
              {lista.length} {lista.length === 1 ? 'lançamento' : 'lançamentos'}
              {!isDateSorted ? <span className="small mut"> · visão ordenada</span> : null}
            </h2>
            <div className="lanc-sort-wrap">
              <label className="small mut" htmlFor="f-ordem">Ordenar por</label>
              <select
                id="f-ordem"
                className="lanc-sort-select"
                aria-label="Ordenar lançamentos"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LancamentoSortKey)}
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {lista.length === 0 ? (
            totalMesLancs.length > 0 && hasAnyFilter ? (
              <div className="empty-state">
                <strong>Nenhum lançamento combina com os filtros atuais</strong>
                <p className="muted" style={{ margin: 0 }}>
                  Este mês tem {totalMesLancs.length} lançamento(s), mas nenhum corresponde à busca ou filtros selecionados.
                </p>
                <div className="row wrap" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary" onClick={clearAllFilters}>
                    <Icon name="reset" size={15} />
                    Limpar filtros
                  </button>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <strong>Nenhum lançamento neste mês</strong>
                <p className="muted" style={{ margin: 0 }}>Registre uma entrada ou saída para começar o extrato deste mês.</p>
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
            )
          ) : (
            <>
              <div className={`lanc-table-head ${isDateSorted ? 'lanc-grid-grouped' : 'lanc-grid-flat'}`}>
                {!isDateSorted ? renderSortButton('data', 'Data') : null}
                {renderSortButton('descricao', 'Descrição')}
                {renderSortButton('categoria', 'Classificação')}
                <span className="lanc-head-static">Pagamento</span>
                {renderSortButton('valor', 'Valor', true)}
                <span className="lanc-head-static right">Ações</span>
              </div>

              {isDateSorted ? (
                <div className="lanc-day-groups">
                  {gruposPorDia.map((dayGroup) => (
                    <div key={dayGroup.dia} className="lanc-day-group">
                      <div className="lanc-day-head">
                        <span className="lanc-day-label">{dayGroup.label}</span>
                        <span className="lanc-day-meta small">
                          <span className="mut">
                            {dayGroup.itens.length} {dayGroup.itens.length === 1 ? 'item' : 'itens'}
                          </span>
                          <span className="lanc-sep" aria-hidden="true">·</span>
                          <strong className={`num ${dayGroup.saldoDia > 0 ? 'val-in' : 'val-out'}`}>
                            {dayGroup.saldoDia > 0 ? '+' : dayGroup.saldoDia < 0 ? '−' : ''}{' '}
                            {formatBRL(Math.abs(dayGroup.saldoDia))}
                          </strong>
                        </span>
                      </div>
                      <ul className="list lanc-list">
                        {dayGroup.itens.map((l) => renderRow(l, false))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <ul className="list lanc-list lanc-list-flat">
                  {listaPaginada.map((l) => renderRow(l, true))}
                </ul>
              )}

              <PaginationBar
                page={safePage}
                pageSize={pageSize}
                totalItems={lista.length}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageChange={handlePageChange}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </section>

        <p className="lanc-info-footnote small mut" role="note">
          <Icon name="info" size={14} />
          <span>
            Categorias de saída e entrada podem ser criadas, renomeadas ou desativadas em{' '}
            <button
              type="button"
              className="link-inline"
              onClick={() => navigate('config', 'aba=categorias')}
            >
              Configurações
            </button>
            .
          </span>
        </p>
      </div>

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
