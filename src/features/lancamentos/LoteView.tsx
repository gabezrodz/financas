import { useEffect, useMemo, useRef, useState } from 'react';
import { GRUPOS, type FormaPagamento, type GrupoNome, type StatusLancamento, type TipoLancamento } from '../../core/schema.ts';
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
import { clearLoteDraft, loadLoteDraft, saveLoteDraft } from './lote-storage.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import { formatBRL, formatDataBR, todayISO } from '../../shared/format.ts';
import { sanitizeMoneyInput } from '../../shared/validation.ts';
import { Icon } from '../../shared/components/Icon.tsx';
import { SkeletonView } from '../../shared/components/SkeletonView.tsx';
import { SnapshotErrorState } from '../../shared/components/SnapshotErrorState.tsx';
import { handleMutationError, useSnapshot } from '../../shared/hooks/useSnapshot.ts';
import { useApp } from '../../app/AppProvider.tsx';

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
      campos: new Set<string>(['tipo', 'data', 'categoria', 'status']),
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
    setUi({
      etapa: 1,
      qtd: 5,
      preencher: true,
      campos: new Set<string>(['tipo', 'data', 'categoria', 'status']),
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
  const summaryParts: string[] = [];
  if (res.totalEntradas > 0) summaryParts.push(`+ ${formatBRL(res.totalEntradas)}`);
  if (res.totalSaidas > 0) summaryParts.push(`− ${formatBRL(res.totalSaidas)}`);
  if (summaryParts.length === 0) summaryParts.push(formatBRL(0));

  const cardPadraoNome = cartoesAtivos.find((c) => c.id === ui.modelo.cartao_id)?.nome;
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
      nextLinhas[idx] = updated;
      const nextErros = new Map(prev.erros);
      nextErros.delete(idx);
      return { ...prev, linhas: nextLinhas, erros: nextErros };
    });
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
      requestAnimationFrame(() => {
        const firstErrIdx = [...check.errosPorLinha.keys()][0];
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
        <div className="scroll-x" ref={rowsContainerRef}>
          <div className={`lote-grid-wrap${todasEntradas ? ' ent' : ''}`} role="list" aria-label="Lançamentos do lote">
            <div className={`${gridCls} lhead`} aria-hidden="true">
              <span>#</span>
              <span>Descrição</span>
              <span>Valor (R$)</span>
              <span>Data</span>
              <span>{todasEntradas ? 'Subcategoria' : 'Categoria / Tipo'}</span>
              {!todasEntradas ? <span>Grupo / Forma</span> : null}
              <span>Status</span>
              <span style={{ textAlign: 'right' }}>Ações</span>
            </div>

            {ui.linhas.map((l, idx) => {
              const rowKey = ui.rowIds[idx] || `lr-fallback-${idx}`;
              const err = ui.erros.get(idx);
              const errId = err ? `lote-err-${rowKey}` : undefined;
              const isSaida = l.tipo === 'saida';
              const cats = categoriasPara(l.tipo, l.grupo);
              const descInvalid = Boolean(err && !String(l.descricao || '').trim());
              const valInvalid = Boolean(err && !String(l.valor || '').trim());

              return (
                <div
                  key={rowKey}
                  data-row-idx={idx}
                  role="listitem"
                  className={`lrow ${gridCls}${err ? ' err' : ''}`}
                >
                  <span className="ln c-n num">{idx + 1}</span>
                  <div className="c-desc col" style={{ gap: 4 }}>
                    <span className="lote-field-label">Descrição</span>
                    <input
                      type="text"
                      className={descInvalid ? 'need' : ''}
                      aria-label={`Descrição da linha ${idx + 1}`}
                      aria-invalid={descInvalid || undefined}
                      aria-describedby={errId}
                      enterKeyHint="next"
                      autoComplete="off"
                      value={l.descricao}
                      onChange={(e) => updateLinhaField(idx, 'descricao', e.target.value)}
                      placeholder={isSaida ? `Descrição ${idx + 1}` : `Ex.: Cliente ${idx + 1}`}
                    />
                    {err ? (
                      <span id={errId} className="val-warn small" role="alert">
                        {err}
                      </span>
                    ) : null}
                  </div>
                  <div className="lote-cell">
                    <span className="lote-field-label">Valor (R$)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="next"
                      autoComplete="off"
                      aria-label={`Valor da linha ${idx + 1}`}
                      aria-invalid={valInvalid || undefined}
                      aria-describedby={errId}
                      className={`num ${campoCls(l, 'valor')} ${valInvalid ? 'need' : ''}`}
                      value={l.valor}
                      onChange={(e) => updateLinhaField(idx, 'valor', sanitizeMoneyInput(e.target.value))}
                      placeholder="0,00"
                    />
                  </div>
                  <div className="lote-cell">
                    <span className="lote-field-label">Data</span>
                    <input
                      type="date"
                      aria-label={`Data da linha ${idx + 1}`}
                      className={campoCls(l, 'data')}
                      value={l.data}
                      onChange={(e) => updateLinhaField(idx, 'data', e.target.value)}
                    />
                  </div>
                  <div className="col" style={{ gap: 6 }}>
                    <div className="lote-cell">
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
                    {!todasEntradas ? (
                      <div className="lote-cell">
                        <span className="lote-field-label">Tipo</span>
                        <select
                          aria-label={`Tipo da linha ${idx + 1}`}
                          className={campoCls(l, 'tipo')}
                          value={l.tipo}
                          onChange={(e) => updateLinhaField(idx, 'tipo', e.target.value)}
                        >
                          <option value="entrada">Entrada</option>
                          <option value="saida">Saída</option>
                        </select>
                      </div>
                    ) : null}
                  </div>
                  {!todasEntradas ? (
                    <div className="col" style={{ gap: 6 }}>
                      {isSaida ? (
                        <>
                          <div className="lote-cell">
                            <span className="lote-field-label">Grupo</span>
                            <select
                              aria-label={`Grupo da linha ${idx + 1}`}
                              className={campoCls(l, 'grupo')}
                              value={l.grupo}
                              onChange={(e) => updateLinhaField(idx, 'grupo', e.target.value)}
                            >
                              {GRUPOS.map((g) => (
                                <option key={g.nome} value={g.nome}>{g.nome}</option>
                              ))}
                            </select>
                          </div>
                          <div className="lote-cell">
                            <span className="lote-field-label">Forma</span>
                            <select
                              aria-label={`Forma de pagamento da linha ${idx + 1}`}
                              className={campoCls(l, 'forma_pagamento')}
                              value={l.forma_pagamento}
                              onChange={(e) => updateLinhaField(idx, 'forma_pagamento', e.target.value)}
                            >
                              <option value="pix_dinheiro">Pix e dinheiro</option>
                              <option value="cartao">Cartão</option>
                            </select>
                          </div>
                          {l.forma_pagamento === 'cartao' ? (
                            <div className="lote-cell">
                              <span className="lote-field-label">Cartão</span>
                              <select
                                aria-label={`Cartão da linha ${idx + 1}`}
                                className={campoCls(l, 'cartao_id')}
                                value={l.cartao_id}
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
                      ) : (
                        <span className="small mut" style={{ padding: '6px 4px' }}>Entrada</span>
                      )}
                    </div>
                  ) : null}
                  <div className="lote-cell">
                    <span className="lote-field-label">Status</span>
                    <select
                      aria-label={`Status da linha ${idx + 1}`}
                      className={campoCls(l, 'status')}
                      value={l.status}
                      onChange={(e) => updateLinhaField(idx, 'status', e.target.value)}
                    >
                      <option value="realizado">Realizado</option>
                      <option value="previsto">Previsto</option>
                    </select>
                  </div>
                  <div className="c-act row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon btn-ghost"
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
                      className="btn btn-sm btn-icon btn-ghost btn-danger"
                      aria-label={`Remover linha ${idx + 1}`}
                      data-tooltip="Remover linha"
                      disabled={ui.linhas.length <= 1}
                      onClick={() => {
                        if (ui.linhas.length <= 1) return;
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
              );
            })}
          </div>
        </div>
      </section>

      <div className="lote-footer">
        <div className="col" style={{ gap: 2 }}>
          <strong className="num" id="lote-footer-summary">
            {res.quantidade} {res.quantidade === 1 ? 'lançamento' : 'lançamentos'} · {summaryParts.join(' · ')}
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
