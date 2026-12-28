import { useEffect, useMemo, useRef, useState } from 'react';
import { GRUPOS, resolveMetodoPagamento, type FormaPagamento, type TipoLancamento } from '../../core/schema.ts';
import {
  CAMPOS_REPLICAVEIS_LOTE,
  LOTE_MAX_LINHAS,
  LOTE_MAX_PARCELAS,
  LOTE_MIN_LINHAS,
  LOTE_MIN_PARCELAS,
  aplicarModeloLote,
  calcularValorParcelaLinha,
  criarLinhaVazia,
  criarLinhasLote,
  editarCampoLinha,
  resumirLote,
  validarLote,
  type CampoReplicavelKey,
  type LoteLinha,
  type LoteValorModo,
} from './lote-domain.ts';
import { parseValorBRL } from './lancamentos-domain.ts';
import { descreverPeriodoParcelas } from '../recorrentes/recorrentes-domain.ts';
import { ValorSomador, calcularTotalSomador } from './ValorSomador.tsx';
import { clearLoteDraft, loadLoteDraft, saveLoteDraft } from './lote-storage.ts';
import { notificarAlertasTeto } from '../orcamento/orcamento-alerts.ts';
import { formatBRL, formatBRLInput, formatDataBR, formatMesLabel, todayISO } from '../../shared/format.ts';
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

const CAT_KEY_SEP = '::';

function encodeCatKey(grupo: string, categoria: string): string {
  return categoria ? `${grupo}${CAT_KEY_SEP}${categoria}` : '';
}

function decodeCatKey(raw: string): { grupo: string; categoria: string } {
  const idx = raw.indexOf(CAT_KEY_SEP);
  if (idx < 0) return { grupo: '', categoria: raw };
  return { grupo: raw.slice(0, idx), categoria: raw.slice(idx + CAT_KEY_SEP.length) };
}

function encodePagamento(forma: FormaPagamento, cartaoId: string): string {
  return forma === 'cartao' ? `cartao:${cartaoId}` : String(forma || 'pix_dinheiro');
}

function decodePagamento(raw: string): { forma_pagamento: FormaPagamento; cartao_id: string } {
  if (raw.startsWith('cartao:')) {
    return { forma_pagamento: 'cartao', cartao_id: raw.slice('cartao:'.length) };
  }
  return { forma_pagamento: (raw || 'pix_dinheiro') as FormaPagamento, cartao_id: '' };
}

const GRUPO_COR: Record<string, string> = Object.fromEntries(GRUPOS.map((g) => [g.nome, g.cor]));

const SOMADOR_LOTE_TOOLTIP =
  'Use o botão "+" para somar vários valores repetidos no dia (ex.: corridas de Uber ou clientes) e registrá-los em um único lançamento, deixando o extrato mais limpo.';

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
  const [parcelaRawMap, setParcelaRawMap] = useState<Record<string, { total?: string; atual?: string }>>({});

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
  const metodosAtivos = useMemo(
    () => (snap ? snap.config.metodos_pagamento.filter((m) => m.ativo) : []),
    [snap]
  );
  const metodoPadraoId = metodosAtivos[0]?.id || 'pix_dinheiro';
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
        forma_pagamento: snap.config.metodos_pagamento.find((m) => m.ativo)?.id || 'pix_dinheiro',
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
      const saidaCats = snap.Categorias.filter((c) => c.tipo === 'saida' && c.ativa !== false);
      const linhasCuradas = saved.linhas.map((l) => {
        let next = l;
        if (next.tipo === 'saida' && next.categoria) {
          const matchExato = saidaCats.some((c) => c.grupo === next.grupo && c.categoria === next.categoria);
          if (!matchExato) {
            const matchPorNome = saidaCats.find((c) => c.categoria === next.categoria);
            if (matchPorNome) next = { ...next, grupo: matchPorNome.grupo };
          }
        }
        if (saved.migratedCampos && (String(next.descricao || '').trim() || String(next.valor || '').trim())) {
          const ov = new Set(next.overrides || []);
          ov.add('grupo');
          ov.add('forma_pagamento');
          ov.add('cartao_id');
          next = { ...next, overrides: ov };
        }
        return next;
      });
      setUi({
        ...base,
        etapa: saved.etapa === 2 ? 2 : 1,
        qtd: saved.qtd,
        preencher: saved.preencher,
        campos: saved.campos,
        modelo: { ...base.modelo, ...(saved.modelo || {}) },
        linhas: linhasCuradas,
        rowIds: linhasCuradas.map(() => nextRowId()),
        restauradoDeCache: saved.etapa === 2 && linhasCuradas.length > 0,
      });
      if (saved.migratedCampos) setDraftRev((r) => r + 1);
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
    setParcelaRawMap({});
    setUi({
      etapa: 1,
      qtd: 5,
      preencher: true,
      campos: new Set<string>(DEFAULT_CAMPOS_SYNC),
      modelo: {
        tipo: 'entrada',
        data: todayISO(),
        categoria: entradasCats[0] || 'Clientes',
        forma_pagamento: snap!.config.metodos_pagamento.find((m) => m.ativo)?.id || 'pix_dinheiro',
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
  const metodoPadraoNome = resolveMetodoPagamento(ui.modelo.forma_pagamento, snap.config.metodos_pagamento).nome;
  const defaultSummary = ui.preencher
    ? [
        ui.modelo.tipo === 'saida' ? 'Saída' : 'Entrada',
        formatDataBR(ui.modelo.data),
        ui.modelo.tipo === 'saida' ? ui.modelo.grupo : '',
        ui.modelo.categoria,
        ui.modelo.tipo === 'saida'
          ? ui.modelo.forma_pagamento === 'cartao'
            ? cardPadraoNome || 'Cartão'
            : metodoPadraoNome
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

  function updateModeloCategoriaGrupo(raw: string) {
    const { grupo, categoria } = decodeCatKey(raw);
    updateUI((prev) => {
      const nextModelo: ConcreteLoteModelo = {
        ...prev.modelo,
        grupo: grupo || prev.modelo.grupo,
        categoria,
      };
      const effectiveCampos = new Set(prev.campos);
      if (effectiveCampos.has('categoria') || effectiveCampos.has('grupo')) {
        effectiveCampos.add('categoria');
        effectiveCampos.add('grupo');
      }
      const nextLinhas = prev.preencher ? aplicarModeloLote(prev.linhas, nextModelo, effectiveCampos) : prev.linhas;
      return { ...prev, campos: effectiveCampos, modelo: nextModelo, linhas: nextLinhas };
    });
  }

  function updateModeloPagamento(raw: string) {
    const { forma_pagamento, cartao_id } = decodePagamento(raw);
    updateUI((prev) => {
      const nextModelo: ConcreteLoteModelo = { ...prev.modelo, forma_pagamento, cartao_id };
      const effectiveCampos = new Set(prev.campos);
      if (effectiveCampos.has('forma_pagamento') || effectiveCampos.has('cartao_id')) {
        effectiveCampos.add('forma_pagamento');
        effectiveCampos.add('cartao_id');
      }
      const nextLinhas = prev.preencher ? aplicarModeloLote(prev.linhas, nextModelo, effectiveCampos) : prev.linhas;
      return { ...prev, campos: effectiveCampos, modelo: nextModelo, linhas: nextLinhas };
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
      if (field === 'tipo' && value === 'entrada') {
        updated.parcelado = false;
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

  function updateLinhaParcelamento(
    idx: number,
    patch: Partial<Pick<LoteLinha, 'parcelado' | 'valor_modo' | 'total_parcelas' | 'parcela_inicial'>>
  ) {
    updateUI((prev) => {
      const nextLinhas = prev.linhas.slice();
      const cur = nextLinhas[idx];
      const nextTotal = patch.total_parcelas ?? cur.total_parcelas ?? LOTE_MIN_PARCELAS;
      const clampedTotal = Math.max(LOTE_MIN_PARCELAS, Math.min(LOTE_MAX_PARCELAS, Math.trunc(nextTotal)));
      const rawIni = patch.parcela_inicial ?? cur.parcela_inicial ?? 1;
      const clampedIni = Math.max(1, Math.min(clampedTotal, Math.trunc(rawIni)));
      nextLinhas[idx] = {
        ...cur,
        ...patch,
        total_parcelas: clampedTotal,
        parcela_inicial: clampedIni,
        valor_modo: (patch.valor_modo ?? cur.valor_modo) === 'total' ? 'total' : 'parcela',
        parcelado: cur.tipo === 'saida' ? Boolean(patch.parcelado ?? cur.parcelado) : false,
      };
      const nextErros = new Map(prev.erros);
      nextErros.delete(idx);
      return { ...prev, linhas: nextLinhas, erros: nextErros };
    });
  }

  function toggleRowParcelado(idx: number, rowKey: string, checked: boolean) {
    if (checked) {
      const som = rowSomadores[rowKey];
      if (som?.open) {
        const { total } = calcularTotalSomador(som.parcelas, som.pending);
        if (total > 0) updateLinhaField(idx, 'valor', formatBRLInput(total));
        setRowSomadores((prev) => ({
          ...prev,
          [rowKey]: { open: false, parcelas: [], pending: '' },
        }));
      }
    }
    updateLinhaParcelamento(idx, { parcelado: checked });
  }

  function updateLinhaCategoriaGrupo(idx: number, raw: string) {
    const { grupo, categoria } = decodeCatKey(raw);
    updateUI((prev) => {
      const nextLinhas = prev.linhas.slice();
      const campos = prev.preencher ? prev.campos : new Set<string>();
      let updated = nextLinhas[idx];
      if (grupo) updated = editarCampoLinha(updated, 'grupo', grupo, campos);
      updated = editarCampoLinha(updated, 'categoria', categoria, campos);
      nextLinhas[idx] = updated;
      const nextErros = new Map(prev.erros);
      nextErros.delete(idx);
      return { ...prev, linhas: nextLinhas, erros: nextErros };
    });
  }

  function updateLinhaPagamento(idx: number, raw: string) {
    const { forma_pagamento, cartao_id } = decodePagamento(raw);
    updateUI((prev) => {
      const nextLinhas = prev.linhas.slice();
      const campos = prev.preencher ? prev.campos : new Set<string>();
      let updated = editarCampoLinha(nextLinhas[idx], 'forma_pagamento', forma_pagamento, campos);
      updated = editarCampoLinha(updated, 'cartao_id', cartao_id, campos);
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
      if (errRow && String(errRow.descricao || '').trim() && isRowValPositive(errRow.valor) && errRow.parcelado) {
        const errKey = ui!.rowIds[firstErrIdx];
        if (errKey) setExpandedRowKey(errKey);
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
    const qtdParcelados = linhasParaSalvar.filter((l) => l.parcelado && l.tipo === 'saida').length;
    try {
      const salvos = await data.saveLancamentosBatch(linhasParaSalvar);
      pendingDraftRef.current = null;
      setDraftRev(0);
      clearLoteDraft({ mode });
      showToast(
        qtdParcelados > 0
          ? `${salvos.length} lançamento(s) salvo(s) (${qtdParcelados} parcelado(s) em Recorrentes)!`
          : `${salvos.length} lançamento(s) salvo(s) na planilha!`,
        'success'
      );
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

  function renderGroupedSaidaOpts(currentGrupo: string, currentCat: string) {
    const knownGroupNames = new Set<string>(GRUPOS.map((g) => g.nome));
    const currentInKnownGroup = knownGroupNames.has(currentGrupo);
    return (
      <>
        {!currentCat ? <option value="">Selecione...</option> : null}
        {currentCat && !currentInKnownGroup ? (
          <option value={encodeCatKey(currentGrupo, currentCat)}>{currentCat}</option>
        ) : null}
        {GRUPOS.map((g) => {
          const baseCats = catsPorGrupo(g.nome);
          const list =
            currentGrupo === g.nome && currentCat && !baseCats.includes(currentCat)
              ? [currentCat, ...baseCats]
              : baseCats;
          if (list.length === 0) return null;
          return (
            <optgroup key={g.nome} label={g.nome}>
              {list.map((cat) => {
                const key = encodeCatKey(g.nome, cat);
                return (
                  <option key={key} value={key}>{cat}</option>
                );
              })}
            </optgroup>
          );
        })}
      </>
    );
  }

  function renderPagamentoOpts(forma: FormaPagamento, cartaoId: string) {
    const hasMissingCard = forma === 'cartao' && cartaoId && !cardById.has(cartaoId);
    const archivedCard = hasMissingCard ? snap!.Cartoes.find((c) => c.id === cartaoId) : null;
    const isCustomMissing =
      forma && forma !== 'cartao' && !metodosAtivos.some((m) => m.id === forma);
    const archivedMetodo = isCustomMissing
      ? resolveMetodoPagamento(forma, snap!.config.metodos_pagamento)
      : null;
    return (
      <>
        {metodosAtivos.map((m) => (
          <option key={m.id} value={m.id}>{m.nome}</option>
        ))}
        {metodosAtivos.length === 0 ? <option value={metodoPadraoId}>Pix/dinheiro</option> : null}
        {archivedMetodo ? (
          <option value={archivedMetodo.id}>{archivedMetodo.nome}</option>
        ) : null}
        {forma === 'cartao' && !cartaoId ? <option value="cartao:">Cartão (selecione)</option> : null}
        {hasMissingCard ? (
          <option value={`cartao:${cartaoId}`}>Cartão · {archivedCard?.nome || 'Arquivado'}</option>
        ) : null}
        {cartoesAtivos.map((c) => (
          <option key={c.id} value={`cartao:${c.id}`}>Cartão · {c.nome}</option>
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
                            <label className="field-label" htmlFor="lm-cat">Categoria</label>
                            <div className="lote-cat-wrap">
                              <span
                                className="dot lote-cat-dot"
                                style={{ background: GRUPO_COR[ui.modelo.grupo] || 'var(--ink-3)' }}
                                aria-hidden="true"
                              />
                              <select
                                id="lm-cat"
                                value={encodeCatKey(ui.modelo.grupo, ui.modelo.categoria)}
                                tabIndex={defaultsOpen ? 0 : -1}
                                onChange={(e) => updateModeloCategoriaGrupo(e.target.value)}
                              >
                                {renderGroupedSaidaOpts(ui.modelo.grupo, ui.modelo.categoria)}
                              </select>
                            </div>
                          </div>
                          <div className="field">
                            <label className="field-label" htmlFor="lm-pag">Pagamento</label>
                            <select
                              id="lm-pag"
                              value={encodePagamento(ui.modelo.forma_pagamento, ui.modelo.cartao_id)}
                              tabIndex={defaultsOpen ? 0 : -1}
                              onChange={(e) => updateModeloPagamento(e.target.value)}
                            >
                              {renderPagamentoOpts(ui.modelo.forma_pagamento, ui.modelo.cartao_id)}
                            </select>
                          </div>
                        </>
                      ) : (
                        <div className="field">
                          <label className="field-label" htmlFor="lm-cat">Subcategoria</label>
                          <select
                            id="lm-cat"
                            value={ui.modelo.categoria}
                            tabIndex={defaultsOpen ? 0 : -1}
                            onChange={(e) => updateModeloField('categoria', e.target.value)}
                          >
                            {renderCatOpts(modCats, ui.modelo.categoria)}
                          </select>
                        </div>
                      )}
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
                                    const pair: string[] =
                                      c.key === 'categoria' || c.key === 'grupo'
                                        ? ['categoria', 'grupo']
                                        : c.key === 'forma_pagamento' || c.key === 'cartao_id'
                                          ? ['forma_pagamento', 'cartao_id']
                                          : [c.key];
                                    const shouldEnable = !nextCampos.has(c.key);
                                    for (const k of pair) {
                                      if (shouldEnable) nextCampos.add(k);
                                      else nextCampos.delete(k);
                                    }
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
          <div className={`${gridCls} lhead`}>
            <span aria-hidden="true">#</span>
            <span aria-hidden="true">Descrição</span>
            <span className="lote-head-hint">
              <span aria-hidden="true">Valor (R$)</span>
              <button
                type="button"
                className="info-hint"
                aria-label="Como usar o botão + para somar valores"
                data-tooltip={SOMADOR_LOTE_TOOLTIP}
              >
                ?
              </button>
            </span>
            <span aria-hidden="true">Data</span>
            <span aria-hidden="true">{todasEntradas ? 'Subcategoria' : 'Categoria'}</span>
            {!todasEntradas ? <span aria-hidden="true">Pagamento</span> : null}
            <span aria-hidden="true" style={{ textAlign: 'right' }}>Ações</span>
          </div>

          {ui.linhas.map((l, idx) => {
            const rowKey = ui.rowIds[idx] || `lr-fallback-${idx}`;
            const err = ui.erros.get(idx);
            const errId = err ? `lote-err-${rowKey}` : undefined;
            const isSaida = l.tipo === 'saida';
            const descInvalid = Boolean(err && !String(l.descricao || '').trim());
            const valInvalid = Boolean(err && !isRowValPositive(l.valor));
            const isFilled = Boolean(String(l.descricao || '').trim()) && isRowValPositive(l.valor);
            const isMoreOpen = expandedRowKey === rowKey;
            const rowSom = rowSomadores[rowKey];
            const rowSomOpen = Boolean(rowSom?.open);
            const rowSomCount = rowSomOpen ? calcularTotalSomador(rowSom.parcelas, rowSom.pending).count : 0;
            const calcParc = calcularValorParcelaLinha(l);
            const isParcelado = calcParc.parceladoAtivo;
            const periodoParc = isParcelado
              ? descreverPeriodoParcelas({
                  dataISO: l.data,
                  parcelaInicial: calcParc.parcelaInicial,
                  totalParcelas: calcParc.totalParcelas,
                })
              : null;
            const rawParc = parcelaRawMap[rowKey];
            const hasStatusFlag = l.status === 'previsto';
            const hasTipoFlag = l.tipo !== ui.modelo.tipo;
            const hasMetaException = hasStatusFlag || hasTipoFlag || isParcelado;
            const catCls = campoCls(l, 'categoria') === 'own' || campoCls(l, 'grupo') === 'own'
              ? 'own'
              : campoCls(l, 'categoria');
            const payCls = campoCls(l, 'forma_pagamento') === 'own' || campoCls(l, 'cartao_id') === 'own'
              ? 'own'
              : campoCls(l, 'forma_pagamento');
            const grupoCor = GRUPO_COR[l.grupo] || 'var(--ink-3)';

            return (
              <div
                key={rowKey}
                data-row-idx={idx}
                role="listitem"
                className={`lrow${err ? ' err' : ''}${isMoreOpen || rowSomOpen ? ' is-open' : ''}`}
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
                    <span className="lote-field-label lote-label-hint">
                      <span>Valor (R$)</span>
                      {idx === 0 ? (
                        <button
                          type="button"
                          className="info-hint"
                          aria-label="Como usar o botão + para somar valores"
                          data-tooltip={SOMADOR_LOTE_TOOLTIP}
                        >
                          ?
                        </button>
                      ) : null}
                    </span>
                    <div className="lote-val-wrap">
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
                      <button
                        type="button"
                        className={`lote-sum-btn${rowSomOpen ? ' is-active' : ''}`}
                        aria-label={rowSomOpen ? `Fechar somador da linha ${idx + 1}` : `Somar valores na linha ${idx + 1}`}
                        aria-expanded={rowSomOpen}
                        aria-controls={`lote-som-${rowKey}`}
                        disabled={isParcelado}
                        data-tooltip={
                          isParcelado
                            ? 'Desative o parcelamento para usar o somador'
                            : rowSomOpen
                              ? 'Fechar somador'
                              : 'Somar vários valores'
                        }
                        onClick={() => toggleRowSomador(idx, rowKey, l.valor)}
                      >
                        {rowSomOpen && rowSomCount > 0 ? (
                          <span className="num">+{rowSomCount}</span>
                        ) : (
                          <Icon name="plus" size={14} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="c-data lote-cell">
                    <span className="lote-field-label">Data</span>
                    <input
                      type="date"
                      aria-label={`Data da linha ${idx + 1}`}
                      className={campoCls(l, 'data')}
                      value={l.data}
                      onChange={(e) => updateLinhaField(idx, 'data', e.target.value)}
                    />
                  </div>

                  <div className="c-cat lote-cell">
                    <span className="lote-field-label">{isSaida ? 'Categoria' : 'Subcategoria'}</span>
                    {isSaida ? (
                      <div className="lote-cat-wrap">
                        <span
                          className="dot lote-cat-dot"
                          style={{ background: grupoCor }}
                          title={l.grupo}
                          aria-hidden="true"
                        />
                        <select
                          aria-label={`Categoria da linha ${idx + 1}`}
                          className={catCls}
                          value={encodeCatKey(l.grupo, l.categoria)}
                          onChange={(e) => updateLinhaCategoriaGrupo(idx, e.target.value)}
                        >
                          {renderGroupedSaidaOpts(l.grupo, l.categoria)}
                        </select>
                      </div>
                    ) : (
                      <select
                        aria-label={`Categoria da linha ${idx + 1}`}
                        className={campoCls(l, 'categoria')}
                        value={l.categoria}
                        onChange={(e) => updateLinhaField(idx, 'categoria', e.target.value)}
                      >
                        {renderCatOpts(entradasCats, l.categoria)}
                      </select>
                    )}
                  </div>

                  {!todasEntradas ? (
                    <div className="c-pay lote-cell">
                      <span className="lote-field-label">Pagamento</span>
                      {isSaida ? (
                        <select
                          aria-label={`Pagamento da linha ${idx + 1}`}
                          className={payCls}
                          value={encodePagamento(l.forma_pagamento, l.cartao_id)}
                          onChange={(e) => updateLinhaPagamento(idx, e.target.value)}
                        >
                          {renderPagamentoOpts(l.forma_pagamento, l.cartao_id)}
                        </select>
                      ) : (
                        <span className="lote-pay-na small mut">Entrada</span>
                      )}
                    </div>
                  ) : null}

                  <div className="c-act row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className={`btn btn-sm btn-icon btn-ghost lote-more-btn${isMoreOpen ? ' is-open' : ''}${hasMetaException ? ' has-flag' : ' lanc-act-subtle'}`}
                      aria-label={`Mais opções da linha ${idx + 1}`}
                      aria-expanded={isMoreOpen}
                      aria-controls={`lote-more-${rowKey}`}
                      data-tooltip="Tipo, status e parcelamento"
                      onClick={() => setExpandedRowKey((cur) => (cur === rowKey ? null : rowKey))}
                    >
                      <Icon name="more" size={15} />
                    </button>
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

                {hasMetaException && !isMoreOpen ? (
                  <div className="lote-row-flags">
                    {isParcelado ? (
                      <span className="lote-flag-pill lote-flag-parcela num">
                        {calcParc.parcelaInicial}/{calcParc.totalParcelas}
                        {calcParc.valorModo === 'total' && calcParc.valorParcela > 0
                          ? ` · ${formatBRL(calcParc.valorParcela)}/mês`
                          : ''}
                      </span>
                    ) : null}
                    {hasStatusFlag ? <span className="st-previsto">Previsto</span> : null}
                    {hasTipoFlag ? (
                      <span className="lote-flag-pill">{l.tipo === 'entrada' ? 'Entrada' : 'Saída'}</span>
                    ) : null}
                  </div>
                ) : null}

                {err ? (
                  <span id={errId} className="val-warn small lote-row-err" role="alert">
                    <Icon name="alert" size={13} />
                    {err}
                  </span>
                ) : null}

                <div
                  id={`lote-som-${rowKey}`}
                  className="lanc-collapse"
                  data-open={rowSomOpen ? 'true' : 'false'}
                  aria-hidden={!rowSomOpen}
                >
                  <div className="lanc-collapse-inner">
                    {rowSomOpen && rowSom ? (
                      <div className="lote-som-panel">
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
                      </div>
                    ) : null}
                  </div>
                </div>

                <div
                  id={`lote-more-${rowKey}`}
                  className="lanc-collapse"
                  data-open={isMoreOpen ? 'true' : 'false'}
                  aria-hidden={!isMoreOpen}
                >
                  <div className="lanc-collapse-inner">
                    <div className="lote-drawer">
                      <div className="lote-more-layout">
                        <div className="lote-drawer-grid">
                          <div className="lote-cell">
                            <span className="lote-drawer-label" aria-hidden="true">Tipo</span>
                            <select
                              id={`ld-tipo-${rowKey}`}
                              aria-label={`Tipo da linha ${idx + 1}`}
                              className={campoCls(l, 'tipo')}
                              value={l.tipo}
                              tabIndex={isMoreOpen ? 0 : -1}
                              onChange={(e) => updateLinhaField(idx, 'tipo', e.target.value)}
                            >
                              <option value="entrada">Entrada</option>
                              <option value="saida">Saída</option>
                            </select>
                          </div>

                          <div className="lote-cell">
                            <span className="lote-drawer-label" aria-hidden="true">Status</span>
                            <select
                              id={`ld-status-${rowKey}`}
                              aria-label={`Status da linha ${idx + 1}`}
                              className={campoCls(l, 'status')}
                              value={l.status}
                              tabIndex={isMoreOpen ? 0 : -1}
                              onChange={(e) => updateLinhaField(idx, 'status', e.target.value)}
                            >
                              <option value="realizado">Realizado</option>
                              <option value="previsto">Previsto</option>
                            </select>
                          </div>
                        </div>

                        {isSaida ? (
                          <div className="lote-parc-box">
                            <label className="lote-parc-toggle" htmlFor={`ld-parc-${rowKey}`}>
                              <span className="switch">
                                <input
                                  id={`ld-parc-${rowKey}`}
                                  type="checkbox"
                                  role="switch"
                                  className="switch-input"
                                  aria-label={`Compra parcelada na linha ${idx + 1}`}
                                  checked={isParcelado}
                                  tabIndex={isMoreOpen ? 0 : -1}
                                  onChange={(e) => toggleRowParcelado(idx, rowKey, e.target.checked)}
                                />
                                <span className="switch-track" aria-hidden="true">
                                  <span className="switch-thumb" />
                                </span>
                              </span>
                              <span className="small">Compra parcelada</span>
                            </label>

                            {isParcelado ? (
                              <div className="lote-parc-controls">
                                <div className="lote-cell lote-parc-mode">
                                  <span className="lote-drawer-label" aria-hidden="true">Valor digitado é</span>
                                  <div
                                    className="seg full lote-parc-seg"
                                    role="group"
                                    aria-label={`Tipo de valor da parcela na linha ${idx + 1}`}
                                  >
                                    {(
                                      [
                                        { val: 'parcela', label: 'Da parcela' },
                                        { val: 'total', label: 'Total da compra' },
                                      ] as { val: LoteValorModo; label: string }[]
                                    ).map((opt) => (
                                      <button
                                        key={opt.val}
                                        type="button"
                                        className={`seg-btn${calcParc.valorModo === opt.val ? ' active' : ''}`}
                                        aria-pressed={calcParc.valorModo === opt.val}
                                        tabIndex={isMoreOpen ? 0 : -1}
                                        onClick={() => updateLinhaParcelamento(idx, { valor_modo: opt.val })}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="lote-parc-nums">
                                  <div className="lote-cell">
                                    <span className="lote-drawer-label" aria-hidden="true">Parcelas</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={LOTE_MIN_PARCELAS}
                                      max={LOTE_MAX_PARCELAS}
                                      className="num"
                                      aria-label={`Total de parcelas da linha ${idx + 1}`}
                                      tabIndex={isMoreOpen ? 0 : -1}
                                      value={rawParc?.total !== undefined ? rawParc.total : String(calcParc.totalParcelas)}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setParcelaRawMap((prev) => ({
                                          ...prev,
                                          [rowKey]: { ...prev[rowKey], total: raw },
                                        }));
                                        const parsed = parseInt(raw, 10);
                                        if (!Number.isFinite(parsed)) return;
                                        const clamped = Math.max(LOTE_MIN_PARCELAS, Math.min(LOTE_MAX_PARCELAS, parsed));
                                        updateLinhaParcelamento(idx, { total_parcelas: clamped });
                                      }}
                                      onBlur={() =>
                                        setParcelaRawMap((prev) => ({
                                          ...prev,
                                          [rowKey]: { ...prev[rowKey], total: undefined },
                                        }))
                                      }
                                    />
                                  </div>

                                  <div className="lote-cell">
                                    <span className="lote-drawer-label" aria-hidden="true">Parcela atual</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={1}
                                      max={calcParc.totalParcelas}
                                      className="num"
                                      aria-label={`Parcela atual da linha ${idx + 1}`}
                                      tabIndex={isMoreOpen ? 0 : -1}
                                      value={rawParc?.atual !== undefined ? rawParc.atual : String(calcParc.parcelaInicial)}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setParcelaRawMap((prev) => ({
                                          ...prev,
                                          [rowKey]: { ...prev[rowKey], atual: raw },
                                        }));
                                        const parsed = parseInt(raw, 10);
                                        if (!Number.isFinite(parsed)) return;
                                        const clamped = Math.max(1, Math.min(calcParc.totalParcelas, parsed));
                                        updateLinhaParcelamento(idx, { parcela_inicial: clamped });
                                      }}
                                      onBlur={() =>
                                        setParcelaRawMap((prev) => ({
                                          ...prev,
                                          [rowKey]: { ...prev[rowKey], atual: undefined },
                                        }))
                                      }
                                    />
                                  </div>
                                </div>

                                <p className="small mut lote-parc-summary num" aria-live="polite">
                                  <strong>Parcela {calcParc.parcelaInicial}/{calcParc.totalParcelas}</strong>
                                  {calcParc.valorParcela > 0 ? (
                                    calcParc.valorModo === 'total' ? (
                                      <>
                                        {' '}· {calcParc.totalParcelas}× de <strong>{formatBRL(calcParc.valorParcela)}</strong>{' '}
                                        (do total {formatBRL(calcParc.valorDigitado)}
                                        {Math.abs(calcParc.diferencaCentavos) >= 0.01
                                          ? `, ≈ ${formatBRL(calcParc.totalEstimado)}`
                                          : ''}
                                        )
                                      </>
                                    ) : (
                                      <>
                                        {' '}· {calcParc.totalParcelas}× de <strong>{formatBRL(calcParc.valorParcela)}</strong>{' '}
                                        (total {formatBRL(calcParc.totalEstimado)})
                                      </>
                                    )
                                  ) : (
                                    <> · informe o valor {calcParc.valorModo === 'total' ? 'total da compra' : 'da parcela'} acima</>
                                  )}
                                  {periodoParc ? ` · termina em ${formatMesLabel(periodoParc.mesFinal, true)}` : ''}
                                </p>
                              </div>
                            ) : null}
                          </div>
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
