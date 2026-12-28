import { useEffect, useMemo, useRef, useState } from 'react';
import { GRUPOS, type FormaPagamento, type GrupoNome, type TipoLancamento } from '../../core/schema.ts';
import {
  CAMPOS_REPLICAVEIS_LOTE,
  LOTE_MAX_LINHAS,
  LOTE_MIN_LINHAS,
  aplicarModeloLote,
  criarLinhaVazia,
  criarLinhasLote,
  editarCampoLinha,
  resumirLote,
  validarLote,
  type CampoReplicavelKey,
  type LoteLinha,
} from './lote-domain.ts';
import { parseValorBRL } from './lancamentos-domain.ts';
import { ValorSomador, calcularTotalSomador } from './ValorSomador.tsx';
import { clearLoteDraft, loadLoteDraft, saveLoteDraft } from './lote-storage.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import { formatBRL, formatBRLInput, formatDataBR, todayISO } from '../../shared/format.ts';
import { sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

const DEFAULT_CAMPOS_SYNC = [
  'tipo',
  'data',
  'grupo',
  'categoria',
  'forma_pagamento',
  'cartao_id',
  'status',
] as const;

const SECONDARY_FIELDS = new Set<string>(['data', 'tipo', 'grupo', 'forma_pagamento', 'cartao_id', 'status']);

const GRUPO_COR: Record<string, string> = Object.fromEntries(GRUPOS.map((g) => [g.nome, g.cor]));

interface RowSomadorState {
  open: boolean;
  parcelas: number[];
  pending: string;
}

function isRowValPositive(valor: string): boolean {
  if (!String(valor || '').trim()) return false;
  try {
    return parseValorBRL(valor) > 0;
  } catch {
    return false;
  }
}

type ConcreteLoteModelo = Pick<
  LoteLinha,
  'tipo' | 'data' | 'categoria' | 'forma_pagamento' | 'cartao_id' | 'grupo' | 'status' | 'valor'
>;

interface LoteUIState {
  etapa: 1 | 2;
  qtd: number;
  preencher: boolean;
  campos: Set<string>;
  modelo: ConcreteLoteModelo;
  linhas: LoteLinha[];
  rowIds: string[];
  erros: Map<number, string>;
  salvando: boolean;
  confirmReset: boolean;
  restauradoDeCache: boolean;
}

export function LoteView({ embedded = false }: { embedded?: boolean }) {
  const { data, navigate, showToast, setAuthBanner, handleReconnect } = useApp();
  const { snap, error, retry } = useSnapshot();
  const mode = data.getMode();

  const [ui, setUi] = useState<LoteUIState | null>(null);
  const [qtdRaw, setQtdRaw] = useState<string | null>(null);
  const [draftRev, setDraftRev] = useState(0);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [syncFieldsOpen, setSyncFieldsOpen] = useState(false);
  const [expandedRowKey, setExpandedRowKey] = useState<string | null>(null);
  const [rowSomadores, setRowSomadores] = useState<Record<string, RowSomadorState>>({});

  const pendingDraftRef = useRef<LoteUIState | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const uidSeqRef = useRef(0);
  const rowsContainerRef = useRef<HTMLDivElement | null>(null);
  const resetCancelRef = useRef<HTMLButtonElement | null>(null);

  function nextRowId(): string {
    uidSeqRef.current += 1;
    return `lr-${uidSeqRef.current}`;
  }

  useEffect(() => {
    if (!ui || draftRev === 0) return;
    pendingDraftRef.current = ui;
    const timer = window.setTimeout(() => {
      if (pendingDraftRef.current) {
        saveLoteDraft(pendingDraftRef.current, { mode: modeRef.current });
        pendingDraftRef.current = null;
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draftRev, ui]);

  useEffect(() => {
    return () => {
      if (pendingDraftRef.current) {
        saveLoteDraft(pendingDraftRef.current, { mode: modeRef.current });
        pendingDraftRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (ui?.confirmReset) {
      resetCancelRef.current?.focus();
    }
  }, [ui?.confirmReset]);

  const cartoesAtivos = useMemo(
    () => (snap ? snap.Cartoes.filter((c) => c.ativo !== false) : []),
    [snap]
  );
  const entradasCats = useMemo(
    () => (snap ? snap.Categorias.filter((c) => c.tipo === 'entrada' && c.ativa !== false).map((c) => c.categoria) : []),
    [snap]
  );

  useEffect(() => {
    if (!snap || ui !== null) return;
    const ativos = snap.Cartoes.filter((c) => c.ativo !== false);
    const eCats = snap.Categorias.filter((c) => c.tipo === 'entrada' && c.ativa !== false).map((c) => c.categoria);

    const base: LoteUIState = {
      etapa: 1,
      qtd: 5,
      preencher: true,
      campos: new Set<string>(DEFAULT_CAMPOS_SYNC),
      modelo: {
        tipo: 'entrada',
        data: todayISO(),
        categoria: eCats[0] || 'Clientes',
        forma_pagamento: 'pix_dinheiro',
        cartao_id: ativos[0]?.id || '',
        grupo: GRUPOS[4].nome,
        status: 'realizado',
        valor: '',
      },
      linhas: [],
      rowIds: [],
      erros: new Map(),
      salvando: false,
      confirmReset: false,
      restauradoDeCache: false,
    };

    const saved = loadLoteDraft({ mode });
    if (saved) {
      setUi({
        ...base,
        etapa: saved.etapa === 2 ? 2 : 1,
        qtd: saved.qtd,
        preencher: saved.preencher,
        campos: saved.campos,
        modelo: { ...base.modelo, ...(saved.modelo || {}) },
        linhas: saved.linhas,
        rowIds: saved.linhas.map(() => nextRowId()),
        restauradoDeCache: saved.etapa === 2 && saved.linhas.length > 0,
      });
    } else {
      setUi(base);
    }
  }, [mode, snap, ui]);

  if (error && !snap) return <SnapshotErrorState error={error} onRetry={retry} onReconnect={handleReconnect} />;
  if (!snap || !ui) return <SkeletonView />;

  function catsPorGrupo(grupo: string): string[] {
    return snap!.Categorias.filter((c) => c.tipo === 'saida' && c.grupo === grupo && c.ativa !== false).map(
      (c) => c.categoria
    );
  }

  function categoriasPara(tipo: TipoLancamento, grupo: string): string[] {
    return tipo === 'entrada' ? entradasCats : catsPorGrupo(grupo);
  }

  function updateUI(updater: (prev: LoteUIState) => LoteUIState, shouldPersist = true) {
    setUi((prev) => {
      if (!prev) return prev;
      return updater(prev);
    });
    if (shouldPersist) setDraftRev((r) => r + 1);
  }

  function resetLote() {
    pendingDraftRef.current = null;
    setDraftRev(0);
    clearLoteDraft({ mode });
    setQtdRaw(null);
    setDefaultsOpen(false);
    setSyncFieldsOpen(false);
    setExpandedRowKey(null);
    setRowSomadores({});
    setUi({
      etapa: 1,
      qtd: 5,
      preencher: true,
      campos: new Set<string>(DEFAULT_CAMPOS_SYNC),
      modelo: {
        tipo: 'entrada',
        data: todayISO(),
        categoria: entradasCats[0] || 'Clientes',
        forma_pagamento: 'pix_dinheiro',
        cartao_id: cartoesAtivos[0]?.id || '',
        grupo: GRUPOS[4].nome,
        status: 'realizado',
        valor: '',
      },
      linhas: [],
      rowIds: [],
      erros: new Map(),
      salvando: false,
      confirmReset: false,
      restauradoDeCache: false,
    });
    showToast('Lançamentos em massa resetados.');
  }

  const modSaida = ui.modelo.tipo === 'saida';

  if (ui.etapa === 1) {
    const hasExistingRows = ui.linhas.length > 0;
    return (
      <section className="panel" style={{ maxWidth: 520, margin: '0 auto', width: '100%' }}>
        <div className="hrow">
          <div>
            <h2>Vários lançamentos</h2>
            <p className="note">Passo 1 de 2 · ideal para registrar clientes do dia ou compras de uma vez.</p>
          </div>
          <span className="badge">1 a {LOTE_MAX_LINHAS}</span>
        </div>

        <div className="field">
          <span className="field-label">Tipo principal</span>
          <div className="seg full" role="group" aria-label="Tipo principal">
            <button
              type="button"
              className={`seg-btn${!modSaida ? ' active' : ''}`}
              aria-pressed={!modSaida}
              onClick={() =>
                updateUI((prev) => {
                  const nextCats = categoriasPara('entrada', prev.modelo.grupo);
                  return { ...prev, modelo: { ...prev.modelo, tipo: 'entrada', categoria: nextCats[0] || '' } };
                })
              }
            >
              Entradas
            </button>
            <button
              type="button"
              className={`seg-btn${modSaida ? ' active' : ''}`}
              aria-pressed={modSaida}
              onClick={() =>
                updateUI((prev) => {
                  const nextCats = categoriasPara('saida', prev.modelo.grupo);
                  return { ...prev, modelo: { ...prev.modelo, tipo: 'saida', categoria: nextCats[0] || '' } };
                })
              }
            >
              Saídas
            </button>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="lote-qtd-input">Quantos lançamentos você quer fazer?</label>
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn btn-icon"
              id="lote-qtd-dec"
              aria-label="Diminuir quantidade"
              onClick={() => {
                setQtdRaw(null);
                updateUI((prev) => ({ ...prev, qtd: Math.max(LOTE_MIN_LINHAS, prev.qtd - 1) }));
              }}
            >
              −
            </button>
            <input
              id="lote-qtd-input"
              className="num"
              type="number"
              inputMode="numeric"
              enterKeyHint="done"
              min={LOTE_MIN_LINHAS}
              max={LOTE_MAX_LINHAS}
              value={qtdRaw !== null ? qtdRaw : String(ui.qtd)}
              onChange={(e) => {
                const raw = e.target.value;
                setQtdRaw(raw);
                const parsed = parseInt(raw, 10);
                if (!Number.isFinite(parsed)) return;
                const clamped = Math.max(LOTE_MIN_LINHAS, Math.min(LOTE_MAX_LINHAS, parsed));
                updateUI((prev) => ({ ...prev, qtd: clamped }));
              }}
              onBlur={() => setQtdRaw(null)}
              style={{ width: 96, textAlign: 'center', fontSize: 22, fontWeight: 600 }}
            />
            <button
              type="button"
              className="btn btn-icon"
              id="lote-qtd-inc"
              aria-label="Aumentar quantidade"
              onClick={() => {
                setQtdRaw(null);
                updateUI((prev) => ({ ...prev, qtd: Math.min(LOTE_MAX_LINHAS, prev.qtd + 1) }));
              }}
            >
              +
            </button>
          </div>
          <div className="chips" style={{ marginTop: 6 }}>
            {[5, 10, 20].map((n) => (
              <button
                key={n}
                type="button"
                className={`chip${ui.qtd === n ? ' active' : ''}`}
                aria-pressed={ui.qtd === n}
                onClick={() => {
                  setQtdRaw(null);
                  updateUI((prev) => ({ ...prev, qtd: n }));
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="note">Tudo que você preencher fica salvo automaticamente neste aparelho até salvar ou resetar.</p>
        </div>

        <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
          {!embedded ? (
            <button type="button" className="btn" id="lote-cancel-1" onClick={() => navigate('lancamentos')}>
              Voltar
            </button>
          ) : null}
          {hasExistingRows ? (
            <button
              type="button"
              className="btn"
              id="lote-resume-2"
              onClick={() => updateUI((prev) => ({ ...prev, etapa: 2 }), false)}
            >
              Retomar {ui.linhas.length} linha(s)
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            id="lote-start"
            onClick={() =>
              updateUI((prev) => {
                const novas = criarLinhasLote(prev.qtd, prev.modelo);
                return {
                  ...prev,
                  linhas: novas,
                  rowIds: novas.map(() => nextRowId()),
                  erros: new Map(),
                  etapa: 2,
                  confirmReset: false,
                  restauradoDeCache: false,
                };
              })
            }
          >
            Continuar ({ui.qtd} linhas)
          </button>
        </div>
      </section>
    );
  }

  const modCats = categoriasPara(ui.modelo.tipo, ui.modelo.grupo);
  const todasEntradas = ui.linhas.every((l) => l.tipo === 'entrada') && !modSaida;
  const gridCls = todasEntradas ? 'lgrid ent' : 'lgrid';

  function campoCls(linha: LoteLinha, campo: CampoReplicavelKey): string {
    const replicado = ui!.preencher && ui!.campos.has(campo);
    if (!replicado) return '';
    return linha.overrides?.has(campo) ? 'own' : 'rep';
  }

  const camposVisiveis = CAMPOS_REPLICAVEIS_LOTE.filter((c) =>
    modSaida ? true : !['forma_pagamento', 'cartao_id', 'grupo'].includes(c.key)
  );

  const res = resumirLote(ui.linhas);
  const preenchidas = ui.linhas.filter(
    (l) => Boolean(String(l.descricao || '').trim()) && isRowValPositive(l.valor)
  ).length;
  const summaryParts: string[] = [];
  if (res.totalEntradas > 0) summaryParts.push(`+ ${formatBRL(res.totalEntradas)}`);
  if (res.totalSaidas > 0) summaryParts.push(`− ${formatBRL(res.totalSaidas)}`);
  if (summaryParts.length === 0) summaryParts.push(formatBRL(0));

  const cardById = new Map(cartoesAtivos.map((c) => [c.id, c]));
  const cardPadraoNome = cardById.get(ui.modelo.cartao_id)?.nome;
  const defaultSummary = ui.preencher
    ? [
        ui.modelo.tipo === 'saida' ? 'Saída' : 'Entrada',
        formatDataBR(ui.modelo.data),
        ui.modelo.tipo === 'saida' ? ui.modelo.grupo : '',
        ui.modelo.categoria,
        ui.modelo.tipo === 'saida'
          ? ui.modelo.forma_pagamento === 'cartao'
            ? cardPadraoNome || 'Cartão'
            : 'Pix/dinheiro'
          : '',
        ui.modelo.status === 'previsto' ? 'Previsto' : 'Realizado',
        ui.modelo.valor ? `R$ ${ui.modelo.valor}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Preenchimento manual linha a linha';

  function updateModeloField<K extends keyof ConcreteLoteModelo>(field: K, value: ConcreteLoteModelo[K]) {
    updateUI((prev) => {
      const nextModelo: ConcreteLoteModelo = { ...prev.modelo, [field]: value };
      if (field === 'tipo' || field === 'grupo') {
        const nextCats = categoriasPara(nextModelo.tipo, nextModelo.grupo);
        if (!nextCats.includes(nextModelo.categoria)) nextModelo.categoria = nextCats[0] || '';
      }
      if (field === 'tipo' && value === 'saida' && !nextModelo.grupo) {
        nextModelo.grupo = GRUPOS[4].nome;
      }
      if (field === 'forma_pagamento' && value === 'cartao' && !nextModelo.cartao_id) {
        nextModelo.cartao_id = cartoesAtivos[0]?.id || '';
      }
      const nextLinhas = prev.preencher ? aplicarModeloLote(prev.linhas, nextModelo, prev.campos) : prev.linhas;
      return { ...prev, modelo: nextModelo, linhas: nextLinhas };
    });
  }

  function updateLinhaField(idx: number, field: string, value: string) {
    updateUI((prev) => {
      const nextLinhas = prev.linhas.slice();
      const updated = editarCampoLinha(
        nextLinhas[idx],
        field,
        value,
        prev.preencher ? prev.campos : new Set()
      );
      if (field === 'tipo' || field === 'grupo') {
        const nextCats = categoriasPara(updated.tipo, updated.grupo);
        if (!nextCats.includes(updated.categoria)) {
          updated.categoria = nextCats[0] || '';
        }
      }
      if (field === 'forma_pagamento' && value === 'cartao' && !updated.cartao_id) {
        updated.cartao_id = cartoesAtivos[0]?.id || '';
      }
      nextLinhas[idx] = updated;
      const nextErros = new Map(prev.erros);
      nextErros.delete(idx);
      return { ...prev, linhas: nextLinhas, erros: nextErros };
    });
  }

  function updateRowSomador(idx: number, rowKey: string, nextState: RowSomadorState) {
    setRowSomadores((prev) => ({ ...prev, [rowKey]: nextState }));
    const { total } = calcularTotalSomador(nextState.parcelas, nextState.pending);
    updateLinhaField(idx, 'valor', total > 0 ? formatBRLInput(total) : '');
  }

  function toggleRowSomador(idx: number, rowKey: string, currentValor: string) {
    const cur = rowSomadores[rowKey];
    if (!cur || !cur.open) {
      const iniciais: number[] = [];
      if (String(currentValor || '').trim()) {
        try {
          const parsed = parseValorBRL(currentValor);
          if (parsed > 0) iniciais.push(parsed);
        } catch {
          // ignora valor parcial inválido
        }
      }
      setRowSomadores((prev) => ({
        ...prev,
        [rowKey]: { open: true, parcelas: iniciais, pending: '' },
      }));
      setExpandedRowKey(rowKey);
      return;
    }

    const { total } = calcularTotalSomador(cur.parcelas, cur.pending);
    if (total > 0) {
      updateLinhaField(idx, 'valor', formatBRLInput(total));
    }
    setRowSomadores((prev) => ({
      ...prev,
      [rowKey]: { open: false, parcelas: [], pending: '' },
    }));
  }

  function addRow() {
    if (ui!.linhas.length >= LOTE_MAX_LINHAS) return;
    updateUI((prev) => {
      const base = criarLinhaVazia(
        prev.preencher ? prev.modelo : { tipo: prev.modelo.tipo, data: todayISO(), status: 'realizado' }
      );
      const nextLinhas = [...prev.linhas, base];
      return {
        ...prev,
        linhas: nextLinhas,
        rowIds: [...prev.rowIds, nextRowId()],
        qtd: nextLinhas.length,
      };
    });
  }

  async function handleSaveAll() {
    const check = validarLote(ui!.linhas);
    if (!check.valido) {
      setUi((prev) => (prev ? { ...prev, erros: check.errosPorLinha } : prev));
      showToast(`Corrija ${check.errosPorLinha.size} linha(s) destacada(s) antes de salvar.`);
      const firstErrIdx = [...check.errosPorLinha.keys()][0];
      const errRow = ui!.linhas[firstErrIdx];
      const errIsPrimary =
        errRow && (!String(errRow.descricao || '').trim() || !isRowValPositive(errRow.valor));
      if (!errIsPrimary) {
        const errRowKey = ui!.rowIds[firstErrIdx];
        if (errRowKey) setExpandedRowKey(errRowKey);
      }
      requestAnimationFrame(() => {
        const rowEl = rowsContainerRef.current?.querySelector(`[data-row-idx="${firstErrIdx}"]`);
        const firstInput =
          (rowEl?.querySelector('.need') as HTMLElement | null) ||
          (rowEl?.querySelector('input, select') as HTMLElement | null);
        firstInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        firstInput?.focus?.();
      });
      return;
    }
    setUi((prev) => (prev ? { ...prev, salvando: true } : prev));
    const antesLancamentos = snap!.Lancamentos;
    const linhasParaSalvar = ui!.linhas.slice();
    try {
      const salvos = await data.saveLancamentosBatch(linhasParaSalvar);
      pendingDraftRef.current = null;
      setDraftRev(0);
      clearLoteDraft({ mode });
      showToast(`${salvos.length} lançamento(s) salvo(s) na planilha!`, 'success');
      const mesesSaida = new Set(
        linhasParaSalvar
          .filter((l) => l.tipo === 'saida' && /^\d{4}-\d{2}/.test(l.data))
          .map((l) => l.data.slice(0, 7))
      );
      await notificarAlertasTeto({
        data,
        meses: mesesSaida,
        antesLancamentos,
        showToast,
      });
      navigate('lancamentos');
    } catch (err) {
      handleMutationError(err, showToast, setAuthBanner);
      setUi((prev) => (prev ? { ...prev, salvando: false } : prev));
    }
  }

  const hasDirty = ui.linhas.some((l) => String(l.descricao || '').trim() || String(l.valor || '').trim());

  function renderCatOpts(cats: string[], current: string) {
    const list = cats.includes(current) || !current ? cats : [current, ...cats];
    return (
      <>
        {!current ? <option value="">Selecione...</option> : null}
        {list.length === 0 && current ? <option value="">Sem categorias</option> : null}
        {list.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </>
    );
  }

  return (
    <>
      <section className="panel" aria-labelledby="lote-defaults-heading">
        <div className="hrow">
          <div className="col" style={{ gap: 2, minWidth: 0 }}>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <h2 id="lote-defaults-heading" className="card-title">Valores padrão das linhas</h2>
              {ui.restauradoDeCache ? <span className="badge badge-ok">Rascunho restaurado</span> : null}
            </div>
            <span className="small mut">{defaultSummary}</span>
          </div>
          <div className="row wrap">
            <button
              type="button"
              className={`btn btn-sm${defaultsOpen ? ' btn-accent-soft' : ''}`}
              id="lote-toggle-defaults"
              aria-expanded={defaultsOpen}
              aria-controls="lote-defaults-drawer"
              onClick={() => setDefaultsOpen((v) => !v)}
            >
              <Icon name="edit" size={14} />
              {defaultsOpen ? 'Ocultar padrão' : 'Editar padrão'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              id="lote-back-step1"
              onClick={() => updateUI((prev) => ({ ...prev, etapa: 1 }), false)}
            >
              <Icon name="left" size={14} />
              Passo 1
            </button>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              id="lote-reset"
              onClick={() => {
                if (hasDirty) {
                  setUi((prev) => (prev ? { ...prev, confirmReset: true } : prev));
                } else {
                  resetLote();
                }
              }}
            >
              <Icon name="reset" size={15} />
              Resetar
            </button>
          </div>
        </div>

        {ui.confirmReset ? (
          <div className="alert late" role="alert">
            <span className="ai"><Icon name="alert" size={18} /></span>
            <span className="at">
              <strong>Resetar rascunho?</strong> Todas as linhas preenchidas e o rascunho salvo neste aparelho serão limpos.
            </span>
            <span className="aa">
              <button type="button" className="btn btn-sm btn-danger-solid" id="lote-reset-confirm" onClick={resetLote}>
                Confirmar reset
              </button>
              <button
                ref={resetCancelRef}
                type="button"
                className="btn btn-sm"
                id="lote-reset-cancel"
                onClick={() => setUi((prev) => (prev ? { ...prev, confirmReset: false } : prev))}
              >
                Continuar editando
              </button>
            </span>
          </div>
        ) : null}

        <div
          id="lote-defaults-drawer"
          className="lanc-collapse"
          data-open={defaultsOpen ? 'true' : 'false'}
          aria-hidden={!defaultsOpen}
        >
          <div className="lanc-collapse-inner">
            <div className="col" style={{ gap: 12, paddingTop: 6 }}>
              <label
                className="row lote-switch-label"
                htmlFor="lote-toggle-pre"
              >
                <span className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    id="lote-toggle-pre"
                    className="switch-input"
                    checked={ui.preencher}
                    tabIndex={defaultsOpen ? 0 : -1}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      updateUI((prev) => ({
                        ...prev,
                        preencher: checked,
                        linhas: checked ? aplicarModeloLote(prev.linhas, prev.modelo, prev.campos) : prev.linhas,
                      }));
                    }}
                  />
                  <span className="switch-track" aria-hidden="true">
                    <span className="switch-thumb" />
                  </span>
                </span>
                <span>Aplicar valores padrão em todas as linhas</span>
              </label>

              {ui.preencher ? (
                <>
                  <div className="lrow model">
                    <div className="lote-model-grid">
                      <div className="field">
                        <label className="field-label" htmlFor="lm-tipo">Tipo</label>
                        <select
                          id="lm-tipo"
                          value={ui.modelo.tipo}
                          tabIndex={defaultsOpen ? 0 : -1}
                          onChange={(e) => updateModeloField('tipo', e.target.value as TipoLancamento)}
                        >
                          <option value="entrada">Entrada</option>
                          <option value="saida">Saída</option>
                        </select>
                      </div>
                      <div className="field">
                        <label className="field-label" htmlFor="lm-data">Data</label>
                        <input
                          id="lm-data"
                          type="date"
                          value={ui.modelo.data}
                          tabIndex={defaultsOpen ? 0 : -1}
                          onChange={(e) => updateModeloField('data', e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label className="field-label" htmlFor="lm-status">Status</label>
                        <select
                          id="lm-status"
                          value={ui.modelo.status}
                          tabIndex={defaultsOpen ? 0 : -1}
                          onChange={(e) => updateModeloField('status', e.target.value as 'realizado' | 'previsto')}
                        >
                          <option value="realizado">Realizado</option>
                          <option value="previsto">Previsto</option>
                        </select>
                      </div>
                      {modSaida ? (
                        <>
                          <div className="field">
                            <label className="field-label" htmlFor="lm-grupo">Grupo</label>
                            <select
                              id="lm-grupo"
                              value={ui.modelo.grupo}
                              tabIndex={defaultsOpen ? 0 : -1}
                              onChange={(e) => updateModeloField('grupo', e.target.value as GrupoNome)}
                            >
                              {GRUPOS.map((g) => (
                                <option key={g.nome} value={g.nome}>{g.nome}</option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label className="field-label" htmlFor="lm-forma">Forma</label>
                            <select
                              id="lm-forma"
                              value={ui.modelo.forma_pagamento}
                              tabIndex={defaultsOpen ? 0 : -1}
                              onChange={(e) => updateModeloField('forma_pagamento', e.target.value as FormaPagamento)}
                            >
                              <option value="pix_dinheiro">Pix e dinheiro</option>
                              <option value="cartao">Cartão</option>
                            </select>
                          </div>
                          {ui.modelo.forma_pagamento === 'cartao' ? (
                            <div className="field">
                              <label className="field-label" htmlFor="lm-cartao">Cartão</label>
                              <select
                                id="lm-cartao"
                                value={ui.modelo.cartao_id}
                                tabIndex={defaultsOpen ? 0 : -1}
                                onChange={(e) => updateModeloField('cartao_id', e.target.value)}
                              >
                                {!ui.modelo.cartao_id ? <option value="">Selecione...</option> : null}
                                {cartoesAtivos.map((c) => (
                                  <option key={c.id} value={c.id}>{c.nome}</option>
                                ))}
                              </select>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                      <div className="field">
                        <label className="field-label" htmlFor="lm-cat">{modSaida ? 'Categoria' : 'Subcategoria'}</label>
                        <select
                          id="lm-cat"
                          value={ui.modelo.categoria}
                          tabIndex={defaultsOpen ? 0 : -1}
                          onChange={(e) => updateModeloField('categoria', e.target.value)}
                        >
                          {renderCatOpts(modCats, ui.modelo.categoria)}
                        </select>
                      </div>
                      <div className="field">
                        <label className="field-label" htmlFor="lm-valor">Valor padrão (R$)</label>
                        <input
                          id="lm-valor"
                          type="text"
                          inputMode="decimal"
                          enterKeyHint="done"
                          autoComplete="off"
                          className="num"
                          value={ui.modelo.valor}
                          tabIndex={defaultsOpen ? 0 : -1}
                          onChange={(e) => updateModeloField('valor', sanitizeMoneyInput(e.target.value))}
                          placeholder="Opcional"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      className="link-inline small"
                      aria-expanded={syncFieldsOpen}
                      tabIndex={defaultsOpen ? 0 : -1}
                      onClick={() => setSyncFieldsOpen((v) => !v)}
                    >
                      {syncFieldsOpen ? 'Ocultar campos sincronizados' : 'Personalizar quais campos sincronizam automaticamente'}
                    </button>
                    {syncFieldsOpen ? (
                      <div style={{ marginTop: 8 }}>
                        <div className="chips" role="group" aria-label="Campos para replicar">
                          {camposVisiveis.map((c) => {
                            const active = ui.campos.has(c.key);
                            return (
                              <button
                                key={c.key}
                                type="button"
                                className={`chip${active ? ' active' : ''}`}
                                aria-pressed={active}
                                onClick={() =>
                                  updateUI((prev) => {
                                    const nextCampos = new Set(prev.campos);
                                    if (nextCampos.has(c.key)) nextCampos.delete(c.key);
                                    else nextCampos.add(c.key);
                                    const nextLinhas = prev.preencher
                                      ? aplicarModeloLote(prev.linhas, prev.modelo, nextCampos)
                                      : prev.linhas;
                                    return { ...prev, campos: nextCampos, linhas: nextLinhas };
                                  })
                                }
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="lote-rows-heading">
        <h2 id="lote-rows-heading" className="sr-only">Linhas do lote</h2>
        <div ref={rowsContainerRef} className={`lote-grid-wrap${todasEntradas ? ' ent' : ''}`} role="list" aria-label="Lançamentos do lote">
          <div className={`${gridCls} lhead`} aria-hidden="true">
            <span>#</span>
            <span>Descrição</span>
            <span>Valor (R$)</span>
            <span>{todasEntradas ? 'Subcategoria' : 'Categoria'}</span>
            <span>Detalhes</span>
            <span style={{ textAlign: 'right' }}>Ações</span>
          </div>

          {ui.linhas.map((l, idx) => {
            const rowKey = ui.rowIds[idx] || `lr-fallback-${idx}`;
            const err = ui.erros.get(idx);
            const errId = err ? `lote-err-${rowKey}` : undefined;
            const isSaida = l.tipo === 'saida';
            const cats = categoriasPara(l.tipo, l.grupo);
            const descInvalid = Boolean(err && !String(l.descricao || '').trim());
            const valInvalid = Boolean(err && !isRowValPositive(l.valor));
            const isFilled = Boolean(String(l.descricao || '').trim()) && isRowValPositive(l.valor);
            const isExpanded = expandedRowKey === rowKey;
            const rowSom = rowSomadores[rowKey];
            const rowSomOpen = Boolean(rowSom?.open);
            const rowSomCount = rowSomOpen ? calcularTotalSomador(rowSom.parcelas, rowSom.pending).count : 0;
            const hasSecondaryOverrides = Boolean(
              ui.preencher &&
                l.overrides &&
                [...l.overrides].some((k) => SECONDARY_FIELDS.has(k) && ui.campos.has(k))
            );
            const cardObj = isSaida && l.forma_pagamento === 'cartao' ? cardById.get(l.cartao_id) : undefined;
            const payLabel = isSaida
              ? l.forma_pagamento === 'cartao'
                ? cardObj?.nome || 'Cartão'
                : 'Pix'
              : 'Entrada';
            const grupoCor = GRUPO_COR[l.grupo] || 'var(--ink-3)';

            return (
              <div
                key={rowKey}
                data-row-idx={idx}
                role="listitem"
                className={`lrow${err ? ' err' : ''}${isExpanded ? ' is-open' : ''}`}
              >
                <div className={gridCls}>
                  <span
                    className={`ln c-n num${isFilled ? ' is-filled' : ''}`}
                    title={isFilled ? 'Linha preenchida' : `Linha ${idx + 1}`}
                  >
                    {isFilled ? <Icon name="check" size={13} /> : idx + 1}
                  </span>

                  <div className="c-desc lote-cell">
                    <span className="lote-field-label">Descrição</span>
                    <input
                      type="text"
                      data-row-desc={idx}
                      className={descInvalid ? 'need' : ''}
                      aria-label={`Descrição da linha ${idx + 1}`}
                      aria-invalid={descInvalid || undefined}
                      aria-describedby={errId}
                      enterKeyHint="next"
                      autoComplete="off"
                      value={l.descricao}
                      onChange={(e) => updateLinhaField(idx, 'descricao', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const valInput = rowsContainerRef.current?.querySelector(
                            `[data-row-val="${idx}"]`
                          ) as HTMLInputElement | null;
                          valInput?.focus();
                        }
                      }}
                      placeholder={isSaida ? `Descrição ${idx + 1}` : `Ex.: Cliente ${idx + 1}`}
                    />
                  </div>

                  <div className="c-val lote-cell">
                    <span className="lote-field-label">Valor (R$)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      enterKeyHint={idx + 1 < ui.linhas.length ? 'next' : 'done'}
                      autoComplete="off"
                      data-row-val={idx}
                      aria-label={`Valor da linha ${idx + 1}`}
                      aria-invalid={valInvalid || undefined}
                      aria-describedby={errId}
                      readOnly={rowSomOpen}
                      className={`num ${campoCls(l, 'valor')} ${valInvalid ? 'need' : ''}${rowSomOpen ? ' is-summed' : ''}`}
                      value={l.valor}
                      onClick={() => {
                        if (rowSomOpen) setExpandedRowKey(rowKey);
                      }}
                      onChange={(e) => {
                        if (rowSomOpen) return;
                        updateLinhaField(idx, 'valor', sanitizeMoneyInput(e.target.value));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const nextDesc = rowsContainerRef.current?.querySelector(
                            `[data-row-desc="${idx + 1}"]`
                          ) as HTMLInputElement | null;
                          nextDesc?.focus();
                        }
                      }}
                      placeholder="0,00"
                    />
                  </div>

                  <div className="c-cat lote-cell">
                    <span className="lote-field-label">{isSaida ? 'Categoria' : 'Subcategoria'}</span>
                    <select
                      aria-label={`Categoria da linha ${idx + 1}`}
                      className={campoCls(l, 'categoria')}
                      value={l.categoria}
                      onChange={(e) => updateLinhaField(idx, 'categoria', e.target.value)}
                    >
                      {renderCatOpts(cats, l.categoria)}
                    </select>
                  </div>

                  <div className="c-det">
                    <button
                      type="button"
                      className={`lote-det-btn${hasSecondaryOverrides ? ' has-own' : ''}${isExpanded ? ' is-open' : ''}`}
                      aria-expanded={isExpanded}
                      aria-controls={`lote-drawer-${rowKey}`}
                      aria-label={`Ajustar detalhes da linha ${idx + 1}`}
                      onClick={() => setExpandedRowKey((cur) => (cur === rowKey ? null : rowKey))}
                    >
                      <span className="lote-det-summary">
                        <span className="num">{formatDataBR(l.data)}</span>
                        {isSaida ? (
                          <>
                            <span className="lanc-sep" aria-hidden="true">·</span>
                            <span className="lote-det-group">
                              <span className="dot" style={{ background: grupoCor }} aria-hidden="true" />
                              {l.grupo}
                            </span>
                            <span className="lanc-sep" aria-hidden="true">·</span>
                            <span>{payLabel}</span>
                          </>
                        ) : (
                          <>
                            <span className="lanc-sep" aria-hidden="true">·</span>
                            <span>Entrada</span>
                          </>
                        )}
                        {l.status === 'previsto' ? (
                          <>
                            <span className="lanc-sep" aria-hidden="true">·</span>
                            <span className="lote-det-prev">Previsto</span>
                          </>
                        ) : null}
                        {rowSomOpen && rowSomCount > 0 ? (
                          <span className="lote-det-soma num">+{rowSomCount}</span>
                        ) : null}
                      </span>
                      <span className="lote-det-action">
                        {hasSecondaryOverrides ? <span className="lote-own-dot" aria-hidden="true" /> : null}
                        <span>{isExpanded ? 'Fechar' : 'Ajustar'}</span>
                        <Icon name="down" size={14} className="lote-det-chev" />
                      </span>
                    </button>
                  </div>

                  <div className="c-act row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-ghost lanc-act-subtle"
                      aria-label={`Duplicar linha ${idx + 1}`}
                      data-tooltip="Duplicar linha"
                      onClick={() => {
                        if (ui.linhas.length >= LOTE_MAX_LINHAS) return;
                        updateUI((prev) => {
                          const orig = prev.linhas[idx];
                          const copy: LoteLinha = { ...orig, overrides: new Set(orig.overrides || []) };
                          const next = prev.linhas.slice();
                          const nextIds = prev.rowIds.slice();
                          next.splice(idx + 1, 0, copy);
                          nextIds.splice(idx + 1, 0, nextRowId());
                          return { ...prev, linhas: next, rowIds: nextIds, qtd: next.length };
                        });
                      }}
                    >
                      <Icon name="copy" size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-ghost btn-danger lanc-act-subtle"
                      aria-label={`Remover linha ${idx + 1}`}
                      data-tooltip="Remover linha"
                      disabled={ui.linhas.length <= 1}
                      onClick={() => {
                        if (ui.linhas.length <= 1) return;
                        if (expandedRowKey === rowKey) setExpandedRowKey(null);
                        setRowSomadores((prev) => {
                          if (!(rowKey in prev)) return prev;
                          const copy = { ...prev };
                          delete copy[rowKey];
                          return copy;
                        });
                        updateUI((prev) => {
                          const next = prev.linhas.slice();
                          const nextIds = prev.rowIds.slice();
                          next.splice(idx, 1);
                          nextIds.splice(idx, 1);
                          const nextErros = new Map<number, string>();
                          for (const [k, msg] of prev.erros.entries()) {
                            if (k < idx) nextErros.set(k, msg);
                            else if (k > idx) nextErros.set(k - 1, msg);
                          }
                          return { ...prev, linhas: next, rowIds: nextIds, qtd: next.length, erros: nextErros };
                        });
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>

                {err ? (
                  <span id={errId} className="val-warn small lote-row-err" role="alert">
                    <Icon name="alert" size={13} />
                    {err}
                  </span>
                ) : null}

                <div
                  id={`lote-drawer-${rowKey}`}
                  className="lanc-collapse"
                  data-open={isExpanded ? 'true' : 'false'}
                  aria-hidden={!isExpanded}
                >
                  <div className="lanc-collapse-inner">
                    <div className="lote-drawer">
                      <div className="lote-drawer-grid">
                        <div className="lote-cell">
                          <span className="lote-drawer-label" aria-hidden="true">Data</span>
                          <input
                            id={`ld-data-${rowKey}`}
                            type="date"
                            aria-label={`Data da linha ${idx + 1}`}
                            className={campoCls(l, 'data')}
                            value={l.data}
                            tabIndex={isExpanded ? 0 : -1}
                            onChange={(e) => updateLinhaField(idx, 'data', e.target.value)}
                          />
                        </div>

                        <div className="lote-cell">
                          <span className="lote-drawer-label" aria-hidden="true">Tipo</span>
                          <select
                            id={`ld-tipo-${rowKey}`}
                            aria-label={`Tipo da linha ${idx + 1}`}
                            className={campoCls(l, 'tipo')}
                            value={l.tipo}
                            tabIndex={isExpanded ? 0 : -1}
                            onChange={(e) => updateLinhaField(idx, 'tipo', e.target.value)}
                          >
                            <option value="entrada">Entrada</option>
                            <option value="saida">Saída</option>
                          </select>
                        </div>

                        {isSaida ? (
                          <>
                            <div className="lote-cell">
                              <span className="lote-drawer-label" aria-hidden="true">Grupo</span>
                              <select
                                id={`ld-grupo-${rowKey}`}
                                aria-label={`Grupo da linha ${idx + 1}`}
                                className={campoCls(l, 'grupo')}
                                value={l.grupo}
                                tabIndex={isExpanded ? 0 : -1}
                                onChange={(e) => updateLinhaField(idx, 'grupo', e.target.value)}
                              >
                                {GRUPOS.map((g) => (
                                  <option key={g.nome} value={g.nome}>{g.nome}</option>
                                ))}
                              </select>
                            </div>

                            <div className="lote-cell">
                              <span className="lote-drawer-label" aria-hidden="true">Forma</span>
                              <select
                                id={`ld-forma-${rowKey}`}
                                aria-label={`Forma de pagamento da linha ${idx + 1}`}
                                className={campoCls(l, 'forma_pagamento')}
                                value={l.forma_pagamento}
                                tabIndex={isExpanded ? 0 : -1}
                                onChange={(e) => updateLinhaField(idx, 'forma_pagamento', e.target.value)}
                              >
                                <option value="pix_dinheiro">Pix e dinheiro</option>
                                <option value="cartao">Cartão</option>
                              </select>
                            </div>

                            {l.forma_pagamento === 'cartao' ? (
                              <div className="lote-cell">
                                <span className="lote-drawer-label" aria-hidden="true">Cartão</span>
                                <select
                                  id={`ld-cartao-${rowKey}`}
                                  aria-label={`Cartão da linha ${idx + 1}`}
                                  className={campoCls(l, 'cartao_id')}
                                  value={l.cartao_id}
                                  tabIndex={isExpanded ? 0 : -1}
                                  onChange={(e) => updateLinhaField(idx, 'cartao_id', e.target.value)}
                                >
                                  {!l.cartao_id ? <option value="">Selecione...</option> : null}
                                  {cartoesAtivos.map((c) => (
                                    <option key={c.id} value={c.id}>{c.nome}</option>
                                  ))}
                                </select>
                              </div>
                            ) : null}
                          </>
                        ) : null}

                        <div className="lote-cell">
                          <span className="lote-drawer-label" aria-hidden="true">Status</span>
                          <select
                            id={`ld-status-${rowKey}`}
                            aria-label={`Status da linha ${idx + 1}`}
                            className={campoCls(l, 'status')}
                            value={l.status}
                            tabIndex={isExpanded ? 0 : -1}
                            onChange={(e) => updateLinhaField(idx, 'status', e.target.value)}
                          >
                            <option value="realizado">Realizado</option>
                            <option value="previsto">Previsto</option>
                          </select>
                        </div>
                      </div>

                      <div className="lote-drawer-somador">
                        <label className="somador-toggle" htmlFor={`ld-somar-toggle-${rowKey}`}>
                          <span className="switch">
                            <input
                              id={`ld-somar-toggle-${rowKey}`}
                              type="checkbox"
                              role="switch"
                              className="switch-input"
                              checked={rowSomOpen}
                              tabIndex={isExpanded ? 0 : -1}
                              onChange={() => toggleRowSomador(idx, rowKey, l.valor)}
                            />
                            <span className="switch-track" aria-hidden="true">
                              <span className="switch-thumb" />
                            </span>
                          </span>
                          <span className="small">Somar valores nesta linha</span>
                        </label>

                        {rowSomOpen && rowSom ? (
                          <ValorSomador
                            compact
                            inputId={`lote-somador-${rowKey}`}
                            parcelas={rowSom.parcelas}
                            pendingInput={rowSom.pending}
                            onPendingInputChange={(val) =>
                              updateRowSomador(idx, rowKey, { ...rowSom, pending: val })
                            }
                            onAddParcela={(val) =>
                              updateRowSomador(idx, rowKey, {
                                ...rowSom,
                                parcelas: [...rowSom.parcelas, val],
                                pending: '',
                              })
                            }
                            onRemoveParcela={(pIdx) =>
                              updateRowSomador(idx, rowKey, {
                                ...rowSom,
                                parcelas: rowSom.parcelas.filter((_, i) => i !== pIdx),
                              })
                            }
                            onClearAll={() =>
                              updateRowSomador(idx, rowKey, {
                                ...rowSom,
                                parcelas: [],
                                pending: '',
                              })
                            }
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="lote-footer">
        <div className="col" style={{ gap: 2 }}>
          <strong className="num" id="lote-footer-summary">
            {preenchidas} de {res.quantidade} {res.quantidade === 1 ? 'preenchido' : 'preenchidos'} · {summaryParts.join(' · ')}
          </strong>
          <span className="small mut">
            Rascunho salvo automaticamente neste aparelho.
          </span>
        </div>
        <div className="row wrap">
          <button
            type="button"
            className="btn"
            id="lote-add-row-foot"
            disabled={ui.linhas.length >= LOTE_MAX_LINHAS}
            onClick={addRow}
          >
            <Icon name="plus" size={15} />
            Linha
          </button>
          <button
            type="button"
            className={`btn btn-primary${ui.salvando ? ' is-busy' : ''}`}
            id="lote-save-all"
            disabled={ui.salvando}
            aria-busy={ui.salvando || undefined}
            onClick={() => void handleSaveAll()}
          >
            {ui.salvando ? 'Salvando...' : 'Salvar todos'}
          </button>
        </div>
      </div>
    </>
  );
}
