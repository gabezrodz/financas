import {
  DEFAULT_METODOS_PAGAMENTO,
  ESCOPOS_ORCAMENTO,
  GRUPO_NOMES,
  MARCOS_PATRIMONIO_PADRAO,
  RESERVA_NOME,
  RESERVA_PADRAO,
  TIPOS,
  TIPOS_CONTA,
  TIPOS_INVESTIMENTO,
  createEmptyState,
  getDefaultMetodosPagamento,
  getDefaultPorcentagens,
  isValidFormaPagamento,
  validatePorcentagens,
  type AppState,
  type Aviso,
  type Cartao,
  type Categoria,
  type ConfigRow,
  type Conta,
  type EscopoOrcamento,
  type HistoricoContaEvento,
  type HistoricoMetaEvento,
  type Lancamento,
  type Meta,
  type MetodoPagamento,
  type OrcamentoTeto,
  type ParsedConfig,
  type PorcentagensMap,
  type Recorrente,
  type Saldo,
  type SheetName,
  type SomaSalva,
  type TipoInvestimento,
  type TipoLancamento,
  type ValorInvestimento,
} from './schema.ts';
import {
  createLancamento,
  confirmarPrevisto,
  dispensarLancamento,
  filterLancamentos,
  mesDeData,
  parseValorBRL,
  type LancamentoFiltros,
  type LancamentoInput,
} from '../features/lancamentos/lancamentos-domain.ts';
import { validarLote, type LoteLinha } from '../features/lancamentos/lote-domain.ts';
import { buildAvisoKey } from '../features/dashboard/avisos-domain.ts';
import {
  createRecorrente,
  gerarPrevistosDoMes,
  sincronizarPrevistosDaRecorrente,
  removerPrevistosDaRecorrente,
  type RecorrenteInput,
} from '../features/recorrentes/recorrentes-domain.ts';
import { calcularPatrimonio, validarEncerramentoConta, type PatrimonioResumo } from '../features/patrimonio/patrimonio-domain.ts';
import { avaliarConquistas } from '../features/patrimonio/conquistas-domain.ts';
import { calcularResumoLiberdade } from '../features/liberdade/liberdade-domain.ts';
import { selecionarTetosParaCopiar } from '../features/orcamento/orcamento-domain.ts';
import { AuthExpiredError } from './auth.ts';
import { apiActivity } from './api-activity.ts';
import type { SheetRowWarning, StorageAdapter, StorageLike } from './ports/storage-adapter.ts';

function makeId(prefix = 'id'): string {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeMetodosPagamento(raw: unknown): MetodoPagamento[] {
  if (!Array.isArray(raw) || raw.length === 0) return getDefaultMetodosPagamento();
  const seen = new Set<string>();
  const out: MetodoPagamento[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = String(r.id || '').trim();
    const nome = String(r.nome || '').trim();
    if (!id || id === 'cartao' || !isValidFormaPagamento(id) || seen.has(id) || !nome) continue;
    seen.add(id);
    const cor = typeof r.cor === 'string' && r.cor.trim() ? r.cor.trim() : '#0A8EA0';
    out.push({ id, nome, cor, ativo: r.ativo !== false });
  }
  return out.length > 0 ? out : getDefaultMetodosPagamento();
}

function isDefaultMetodos(list: readonly MetodoPagamento[]): boolean {
  if (list.length !== DEFAULT_METODOS_PAGAMENTO.length) return false;
  return list.every(
    (m, i) =>
      m.id === DEFAULT_METODOS_PAGAMENTO[i].id &&
      m.nome === DEFAULT_METODOS_PAGAMENTO[i].nome &&
      m.cor === DEFAULT_METODOS_PAGAMENTO[i].cor &&
      m.ativo === DEFAULT_METODOS_PAGAMENTO[i].ativo
  );
}

export function parseConfigRows(rows: readonly ConfigRow[] = []): ParsedConfig {
  const map = new Map(rows.map((r) => [r.chave, r.valor]));
  const porcentagens: PorcentagensMap = {
    ...getDefaultPorcentagens(),
    ...parseJsonSafe<Partial<PorcentagensMap>>(map.get('porcentagens'), {}),
  };
  const historico_contas = parseJsonSafe<HistoricoContaEvento[]>(map.get('historico_contas'), []);
  const historico_metas = parseJsonSafe<HistoricoMetaEvento[]>(map.get('historico_metas'), []);
  const marcos_patrimonio = parseJsonSafe<number[]>(map.get('marcos_patrimonio'), [...MARCOS_PATRIMONIO_PADRAO]);
  const somas_salvas = parseJsonSafe<SomaSalva[]>(map.get('somas_salvas'), []);
  const metodos_pagamento = sanitizeMetodosPagamento(parseJsonSafe<unknown>(map.get('metodos_pagamento'), null));
  const meta_liberdade = Number(map.get('meta_liberdade')) || 0;
  const reserva_minimo = Number(map.get('reserva_minimo')) || RESERVA_PADRAO.minimo;
  const reserva_ideal = Number(map.get('reserva_ideal')) || RESERVA_PADRAO.ideal;

  return {
    porcentagens,
    moeda: map.get('moeda') || 'BRL',
    nome: map.get('nome') || '',
    historico_contas: Array.isArray(historico_contas) ? historico_contas : [],
    historico_metas: Array.isArray(historico_metas) ? historico_metas : [],
    meta_liberdade: Number.isFinite(meta_liberdade) && meta_liberdade >= 0 ? meta_liberdade : 0,
    reserva_minimo: Number.isFinite(reserva_minimo) && reserva_minimo > 0 ? reserva_minimo : RESERVA_PADRAO.minimo,
    reserva_ideal: Number.isFinite(reserva_ideal) && reserva_ideal >= reserva_minimo ? reserva_ideal : Math.max(reserva_minimo, RESERVA_PADRAO.ideal),
    marcos_patrimonio: Array.isArray(marcos_patrimonio) && marcos_patrimonio.length > 0 ? marcos_patrimonio : [...MARCOS_PATRIMONIO_PADRAO],
    somas_salvas: Array.isArray(somas_salvas) ? somas_salvas : [],
    metodos_pagamento,
  };
}

function toConfigRows(cfg: ParsedConfig): ConfigRow[] {
  const rows: ConfigRow[] = [
    { chave: 'porcentagens', valor: JSON.stringify(cfg.porcentagens) },
    { chave: 'moeda', valor: cfg.moeda || 'BRL' },
    { chave: 'nome', valor: cfg.nome || '' },
  ];
  if (Array.isArray(cfg.historico_contas) && cfg.historico_contas.length > 0) {
    rows.push({ chave: 'historico_contas', valor: JSON.stringify(cfg.historico_contas) });
  }
  if (Array.isArray(cfg.historico_metas) && cfg.historico_metas.length > 0) {
    rows.push({ chave: 'historico_metas', valor: JSON.stringify(cfg.historico_metas) });
  }
  if (Number(cfg.meta_liberdade) > 0) {
    rows.push({ chave: 'meta_liberdade', valor: String(cfg.meta_liberdade) });
  }
  if (cfg.reserva_minimo !== undefined && cfg.reserva_minimo !== RESERVA_PADRAO.minimo) {
    rows.push({ chave: 'reserva_minimo', valor: String(cfg.reserva_minimo) });
  }
  if (cfg.reserva_ideal !== undefined && cfg.reserva_ideal !== RESERVA_PADRAO.ideal) {
    rows.push({ chave: 'reserva_ideal', valor: String(cfg.reserva_ideal) });
  }
  if (Array.isArray(cfg.marcos_patrimonio) && cfg.marcos_patrimonio.length > 0) {
    rows.push({ chave: 'marcos_patrimonio', valor: JSON.stringify(cfg.marcos_patrimonio) });
  }
  if (Array.isArray(cfg.somas_salvas) && cfg.somas_salvas.length > 0) {
    rows.push({ chave: 'somas_salvas', valor: JSON.stringify(cfg.somas_salvas) });
  }
  if (Array.isArray(cfg.metodos_pagamento) && cfg.metodos_pagamento.length > 0 && !isDefaultMetodos(cfg.metodos_pagamento)) {
    rows.push({ chave: 'metodos_pagamento', valor: JSON.stringify(cfg.metodos_pagamento) });
  }
  return rows;
}

export interface FullSnapshot extends AppState {
  config: ParsedConfig;
  patrimonio: PatrimonioResumo;
}

export interface CreateDataServiceOptions {
  cacheStorage?: StorageLike | null;
  cacheKey?: string;
}

export function createDataService(
  adapter: StorageAdapter,
  { cacheStorage = globalThis.localStorage, cacheKey }: CreateDataServiceOptions = {}
) {
  const effectiveCacheKey = cacheKey || `financas_app_cache_${adapter.mode || 'local'}_v1`;
  let state: AppState | null = null;
  let cachedSnapshot: FullSnapshot | null = null;
  let cachedStateRef: AppState | null = null;
  let loadPromise: Promise<AppState> | null = null;
  let loadGeneration = 0;
  let offlineReadOnly = false;
  let authRequired = false;
  let writeQueue: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  function enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const run = writeQueue.then(fn, fn);
    writeQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function assertWritable(...sheetNames: SheetName[]): void {
    if (offlineReadOnly) {
      if (authRequired) {
        throw new AuthExpiredError('Sessão do Google expirada (modo somente leitura). Reconecte antes de salvar.');
      }
      throw new Error('Modo somente leitura (offline). Atualize os dados quando voltar online antes de salvar.');
    }
    for (const name of sheetNames) {
      if (adapter.isSheetQuarantined?.(name)) {
        throw new Error(
          `A aba "${name}" contém linhas inválidas editadas manualmente na planilha. Corrija-as no Google Sheets e recarregue antes de salvar para evitar perda de dados.`
        );
      }
    }
  }

  function notify() {
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        // listener nunca interrompe mutação
      }
    }
  }

  function writeCache(snapshot: AppState) {
    // No modo local o próprio adapter já persiste em localStorage — evita dupla serialização JSON
    if (adapter.mode === 'local') return;
    try {
      cacheStorage?.setItem(effectiveCacheKey, JSON.stringify({ snapshot, savedAt: new Date().toISOString() }));
    } catch {
      // ignora erro de quota
    }
  }

  function readCache(): { snapshot?: AppState; savedAt?: string } | null {
    try {
      const raw = cacheStorage?.getItem(effectiveCacheKey);
      if (!raw) return null;
      return JSON.parse(raw) as { snapshot?: AppState; savedAt?: string };
    } catch {
      return null;
    }
  }

  async function ensureLoaded(forceReload = false): Promise<AppState> {
    if (state && !forceReload) return state;
    if (loadPromise && !forceReload) return loadPromise;

    const gen = ++loadGeneration;
    const currentPromise = apiActivity.track(async () => {
      try {
        const loaded = await adapter.loadAll();
        if (gen !== loadGeneration) return state || { ...createEmptyState(), ...loaded };
        state = { ...createEmptyState(), ...loaded };
        cachedSnapshot = null;
        offlineReadOnly = false;
        authRequired = false;
        writeCache(state);
        notify();
        return state;
      } catch (err) {
        const e = err as { name?: string; status?: number };
        const isClientApiError = e?.name === 'GoogleApiError' && typeof e.status === 'number' && e.status >= 400 && e.status < 500;
        if (isClientApiError) throw err;

        const isAuth = e?.name === 'AuthExpiredError';
        const cached = readCache();
        if (cached?.snapshot) {
          if (gen === loadGeneration) {
            state = { ...createEmptyState(), ...cached.snapshot };
            cachedSnapshot = null;
            offlineReadOnly = true;
            authRequired = isAuth;
            notify();
          }
          return state || { ...createEmptyState(), ...cached.snapshot };
        }
        throw err;
      }
    });

    loadPromise = currentPromise;
    try {
      return await currentPromise;
    } finally {
      if (loadPromise === currentPromise) loadPromise = null;
    }
  }

  async function commitSheet<K extends SheetName>(sheetName: K, nextRows: AppState[K]): Promise<void> {
    assertWritable(sheetName);
    await apiActivity.track(async () => {
      if (adapter.saveSheet) {
        await adapter.saveSheet(sheetName, nextRows);
      } else {
        await adapter.saveAll({ ...(state || createEmptyState()), [sheetName]: nextRows });
      }
      if (!state) state = createEmptyState();
      state = { ...state, [sheetName]: nextRows };
      cachedSnapshot = null;
      offlineReadOnly = false;
      authRequired = false;
      writeCache(state);
    });
    notify();
  }

  async function syncConquistas(): Promise<void> {
    if (!state) return;
    const cfg = parseConfigRows(state.Config);
    const pat = calcularPatrimonio({ contas: state.Contas, saldos: state.Saldos });
    const lib = calcularResumoLiberdade({
      categorias: state.Categorias,
      lancamentos: state.Lancamentos,
      valoresInvestimento: state.ValoresInvestimento,
      metas: state.Metas,
      config: cfg,
    });
    const novas = avaliarConquistas({
      patrimonioTotal: pat.total,
      reservaValor: lib.reserva.valorHoje,
      reservaMinimo: cfg.reserva_minimo,
      reservaIdeal: cfg.reserva_ideal,
      metasComProgresso: lib.metas,
      conquistasExistentes: state.Conquistas,
      marcosConfig: cfg.marcos_patrimonio,
      makeId: (i) => makeId(`cq${i}`),
    });
    if (novas.length > 0) {
      const next = [...state.Conquistas, ...novas];
      await commitSheet('Conquistas', next);
    }
  }

  return {
    getMode: () => adapter.mode,
    getSpreadsheetId: () => adapter.getSpreadsheetId?.() || null,
    isOfflineReadOnly: () => offlineReadOnly,
    isAuthRequired: () => authRequired,
    getQuarantinedWarnings: (): SheetRowWarning[] => adapter.getQuarantinedWarnings?.() || [],

    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async refresh(): Promise<AppState> {
      return ensureLoaded(true);
    },

    async getAllSnapshot(): Promise<FullSnapshot> {
      const loaded = await ensureLoaded();
      const s = state || loaded;
      if (!cachedSnapshot || cachedStateRef !== s) {
        cachedStateRef = s;
        cachedSnapshot = {
          ...s,
          config: parseConfigRows(s.Config),
          patrimonio: calcularPatrimonio({ contas: s.Contas, saldos: s.Saldos }),
        };
      }
      return cachedSnapshot;
    },

    async listLancamentos(mes?: string, filtros: LancamentoFiltros = {}): Promise<Lancamento[]> {
      const s = await ensureLoaded();
      return filterLancamentos(s.Lancamentos, { ...filtros, mes });
    },

    async saveLancamento(input: LancamentoInput): Promise<Lancamento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = input?.id ? s.Lancamentos.findIndex((l) => l.id === input.id) : -1;
        const existente = idx >= 0 ? s.Lancamentos[idx] : null;
        const record = createLancamento(input, {
          id: existente ? existente.id : input?.id || makeId('l'),
          now: existente?.criado_em || new Date().toISOString(),
        });
        const next = s.Lancamentos.slice();
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Lancamentos', next);
        return record;
      });
    },

    async saveLancamentosBatch(linhas: readonly LoteLinha[]): Promise<Lancamento[]> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const now = new Date().toISOString();
        const check = validarLote(linhas, {
          makeId: () => makeId('l'),
          makeRecId: () => makeId('r'),
          now,
        });
        if (!check.valido) {
          const firstIdx = [...check.errosPorLinha.keys()][0];
          throw new Error(`Corrija ${check.errosPorLinha.size} linha(s) com erro (ex.: linha ${firstIdx + 1}: ${check.errosPorLinha.get(firstIdx)}).`);
        }
        if (check.recorrentes.length > 0) {
          assertWritable('Recorrentes', 'Lancamentos');
          const nextRecs = [...s.Recorrentes, ...check.recorrentes];
          await commitSheet('Recorrentes', nextRecs);
        }
        const next = [...s.Lancamentos, ...check.registros];
        await commitSheet('Lancamentos', next);
        return check.registros;
      });
    },

    async deleteLancamento(id: string): Promise<boolean> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Lancamentos.findIndex((l) => l.id === id);
        if (idx < 0) return false;
        const alvo = s.Lancamentos[idx];
        const dispensado = dispensarLancamento(alvo);
        const next = s.Lancamentos.slice();
        if (dispensado) next[idx] = dispensado;
        else next.splice(idx, 1);
        await commitSheet('Lancamentos', next);
        return true;
      });
    },

    async listRecorrentes(): Promise<Recorrente[]> {
      const s = await ensureLoaded();
      return structuredClone(s.Recorrentes);
    },

    async saveRecorrente(input: RecorrenteInput, { mesCorte }: { mesCorte?: string } = {}): Promise<Recorrente> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = input?.id ? s.Recorrentes.findIndex((r) => r.id === input.id) : -1;
        const record = createRecorrente(input, {
          id: idx >= 0 ? s.Recorrentes[idx].id : input?.id || makeId('r'),
        });
        const willTouchLancamentos = idx >= 0 && (record.ativa === false || Boolean(mesCorte));
        assertWritable(...(willTouchLancamentos ? (['Recorrentes', 'Lancamentos'] as SheetName[]) : (['Recorrentes'] as SheetName[])));

        const nextRecs = s.Recorrentes.slice();
        if (idx >= 0) nextRecs[idx] = record;
        else nextRecs.push(record);
        await commitSheet('Recorrentes', nextRecs);

        if (idx >= 0 && record.ativa === false) {
          const { lancamentos: nextLancs, removidos } = removerPrevistosDaRecorrente(
            record.id,
            s.Lancamentos,
            { mesCorte: mesCorte || null }
          );
          if (removidos > 0) {
            await commitSheet('Lancamentos', nextLancs);
          }
        } else if (idx >= 0 && mesCorte) {
          const { lancamentos: nextLancs, alterados } = sincronizarPrevistosDaRecorrente(
            record,
            s.Lancamentos,
            mesCorte
          );
          if (alterados > 0) {
            await commitSheet('Lancamentos', nextLancs);
          }
        }
        return record;
      });
    },

    async deleteRecorrente(id: string): Promise<{ deleted: boolean; previstosRemovidos: number }> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Recorrentes.findIndex((r) => r.id === id);
        if (idx < 0) return { deleted: false, previstosRemovidos: 0 };

        const { lancamentos: nextLancs, removidos } = removerPrevistosDaRecorrente(id, s.Lancamentos, {
          mesCorte: null,
          incluirDispensados: true,
        });
        assertWritable(...(removidos > 0 ? (['Recorrentes', 'Lancamentos'] as SheetName[]) : (['Recorrentes'] as SheetName[])));

        const nextRecs = s.Recorrentes.slice();
        nextRecs.splice(idx, 1);
        await commitSheet('Recorrentes', nextRecs);

        if (removidos > 0) {
          await commitSheet('Lancamentos', nextLancs);
        }
        return { deleted: true, previstosRemovidos: removidos };
      });
    },

    async gerarPrevistos(mes: string): Promise<Lancamento[]> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        if (offlineReadOnly || adapter.isSheetQuarantined?.('Lancamentos')) return [];
        const novos = gerarPrevistosDoMes(mes, s.Recorrentes, s.Lancamentos, { makeId: () => makeId('l') });
        if (novos.length === 0) return [];
        const next = [...s.Lancamentos, ...novos];
        await commitSheet('Lancamentos', next);
        return novos;
      });
    },

    async saveOrcamento(item: { mes: string; escopo: EscopoOrcamento | string; nome: string; valor_teto: number | string }): Promise<OrcamentoTeto> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        if (!/^\d{4}-\d{2}$/.test(String(item?.mes || ''))) {
          throw new Error('Mês do orçamento inválido (use AAAA-MM).');
        }
        if (!(ESCOPOS_ORCAMENTO as readonly string[]).includes(item?.escopo)) {
          throw new Error('Escopo do orçamento inválido.');
        }
        const nome = String(item?.nome || '').trim();
        if (!nome) throw new Error('Nome do grupo ou categoria é obrigatório.');
        const valor_teto = parseValorBRL(item.valor_teto);
        const record: OrcamentoTeto = { mes: item.mes, escopo: item.escopo as EscopoOrcamento, nome, valor_teto };
        const next = s.Orcamento.slice();
        const idx = next.findIndex(
          (o) => o.mes === record.mes && o.escopo === record.escopo && o.nome === record.nome
        );
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Orcamento', next);
        return record;
      });
    },

    async deleteOrcamento({ mes, escopo, nome }: { mes: string; escopo: string; nome: string }): Promise<void> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const next = s.Orcamento.filter((o) => !(o.mes === mes && o.escopo === escopo && o.nome === nome));
        await commitSheet('Orcamento', next);
      });
    },

    async copiarTetosDeMes(mesOrigem: string, mesDestino: string): Promise<number> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const novos = selecionarTetosParaCopiar(mesOrigem, mesDestino, s.Orcamento);
        if (novos.length === 0) return 0;
        await commitSheet('Orcamento', [...s.Orcamento, ...novos]);
        return novos.length;
      });
    },

    async getConfig(): Promise<ParsedConfig> {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config);
    },

    async saveConfig(patch: Partial<ParsedConfig> & { meta_liberdade?: number | string }): Promise<ParsedConfig> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const atual = parseConfigRows(s.Config);
        const next: ParsedConfig = { ...atual, ...(patch as Partial<ParsedConfig>) };
        if (patch?.porcentagens) {
          const check = validatePorcentagens(patch.porcentagens);
          if (!check.valido) throw new Error(check.erro || 'Porcentagens inválidas.');
        }
        if (patch?.reserva_minimo !== undefined || patch?.reserva_ideal !== undefined) {
          const min = Number(next.reserva_minimo);
          const ideal = Number(next.reserva_ideal);
          if (!Number.isFinite(min) || min <= 0 || !Number.isFinite(ideal) || ideal < min) {
            throw new Error('A faixa da reserva de emergência deve ter mínimo > 0 e ideal ≥ mínimo.');
          }
          next.reserva_minimo = min;
          next.reserva_ideal = ideal;
        }
        if (patch?.meta_liberdade !== undefined) {
          const ml = parseValorBRL(patch.meta_liberdade, { allowZero: true });
          next.meta_liberdade = ml;
        }
        if (patch?.metodos_pagamento !== undefined) {
          const limpos = sanitizeMetodosPagamento(patch.metodos_pagamento);
          if (!limpos.some((m) => m.ativo)) {
            throw new Error('Mantenha pelo menos um método de pagamento ativo.');
          }
          next.metodos_pagamento = limpos;
        }

        const idxRes = patch?.reserva_ideal !== undefined
          ? s.Metas.findIndex((m) => m.obrigatoria || m.nome === RESERVA_NOME)
          : -1;
        const willTouchMetas = idxRes >= 0 && Number(s.Metas[idxRes].valor_alvo) !== next.reserva_ideal;
        assertWritable(...(willTouchMetas ? (['Config', 'Metas'] as SheetName[]) : (['Config'] as SheetName[])));

        await commitSheet('Config', toConfigRows(next));

        if (willTouchMetas) {
          const nextMetas = s.Metas.slice();
          nextMetas[idxRes] = { ...nextMetas[idxRes], valor_alvo: next.reserva_ideal };
          await commitSheet('Metas', nextMetas);
        }
        if (patch?.marcos_patrimonio !== undefined || patch?.reserva_minimo !== undefined || patch?.reserva_ideal !== undefined) {
          await syncConquistas();
        }
        return next;
      });
    },

    async listCategorias(): Promise<Categoria[]> {
      const s = await ensureLoaded();
      return s.Categorias.slice().sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
    },

    async saveCategoria(
      cat: Partial<Categoria> & { tipo: TipoLancamento; categoria: string },
      oldKey: { tipo: TipoLancamento; grupo: string; categoria: string } | null = null
    ): Promise<Categoria> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        if (!(TIPOS as readonly string[]).includes(cat.tipo)) {
          throw new Error(`Tipo de categoria inválido: "${String(cat.tipo)}".`);
        }
        const grupoFinal = cat.tipo === 'saida' ? (cat.grupo || '') : '';
        if (cat.tipo === 'saida' && !(GRUPO_NOMES as readonly string[]).includes(grupoFinal)) {
          throw new Error(`Grupo inválido para categoria de saída: "${grupoFinal}".`);
        }
        const nomeLimpo = String(cat.categoria || '').trim();
        if (!nomeLimpo) throw new Error('Nome da categoria é obrigatório.');

        const normCat = (txt: string) => txt.trim().toLowerCase();
        const matchFn = (c: Categoria) =>
          oldKey
            ? c.tipo === oldKey.tipo && c.grupo === oldKey.grupo && c.categoria === oldKey.categoria
            : c.tipo === cat.tipo && c.grupo === grupoFinal && normCat(c.categoria) === normCat(nomeLimpo);
        const next = s.Categorias.slice();
        const idx = next.findIndex(matchFn);
        const existente = idx >= 0 ? next[idx] : null;

        if (existente?.obrigatoria) {
          if (cat.ativa === false) {
            throw new Error(`A categoria "${existente.categoria}" é obrigatória e não pode ser desativada.`);
          }
          if (nomeLimpo !== existente.categoria) {
            throw new Error(`A categoria "${existente.categoria}" é obrigatória e não pode ser renomeada.`);
          }
        }

        // Impede duplicação de nome no mesmo (tipo, grupo) ao renomear
        const colisao = next.findIndex(
          (c, i) =>
            i !== idx &&
            c.tipo === cat.tipo &&
            c.grupo === grupoFinal &&
            normCat(c.categoria) === normCat(nomeLimpo)
        );
        if (colisao >= 0) {
          throw new Error(`Já existe a categoria "${next[colisao].categoria}" neste grupo.`);
        }

        const isLib = cat.tipo === 'saida' && grupoFinal === 'Liberdade financeira';
        const tipoInv: TipoInvestimento | '' = existente?.obrigatoria
          ? 'reserva'
          : isLib
            ? ((TIPOS_INVESTIMENTO as readonly string[]).includes(cat.tipo_investimento || '')
                ? (cat.tipo_investimento as TipoInvestimento)
                : (existente?.tipo_investimento || 'outros'))
            : '';
        const record: Categoria = {
          tipo: cat.tipo,
          grupo: grupoFinal,
          categoria: nomeLimpo,
          ordem: Number(cat.ordem) || (existente ? existente.ordem : s.Categorias.length + 1),
          ativa: cat.ativa !== false,
          tipo_investimento: tipoInv,
          obrigatoria: Boolean(existente?.obrigatoria),
        };

        const isRename = Boolean(oldKey && existente && oldKey.categoria !== nomeLimpo);
        const affectedSheets: SheetName[] = ['Categorias'];
        let nextLancs: Lancamento[] | null = null;
        let nextRecs: Recorrente[] | null = null;
        let nextOrc: OrcamentoTeto[] | null = null;
        let nextMetas: Meta[] | null = null;
        let nextVals: ValorInvestimento[] | null = null;

        if (isRename && oldKey) {
          const oldName = oldKey.categoria;
          if (s.Lancamentos.some((l) => l.tipo === oldKey.tipo && l.grupo === oldKey.grupo && l.categoria === oldName)) {
            affectedSheets.push('Lancamentos');
            nextLancs = s.Lancamentos.map((l) =>
              l.tipo === oldKey.tipo && l.grupo === oldKey.grupo && l.categoria === oldName
                ? { ...l, categoria: nomeLimpo }
                : l
            );
          }
          if (s.Recorrentes.some((r) => r.tipo === oldKey.tipo && r.grupo === oldKey.grupo && r.categoria === oldName)) {
            affectedSheets.push('Recorrentes');
            nextRecs = s.Recorrentes.map((r) =>
              r.tipo === oldKey.tipo && r.grupo === oldKey.grupo && r.categoria === oldName
                ? { ...r, categoria: nomeLimpo }
                : r
            );
          }
          if (oldKey.tipo === 'saida' && s.Orcamento.some((o) => o.escopo === 'categoria' && o.nome === oldName)) {
            affectedSheets.push('Orcamento');
            nextOrc = s.Orcamento.map((o) =>
              o.escopo === 'categoria' && o.nome === oldName ? { ...o, nome: nomeLimpo } : o
            );
          }
          if (isLib && s.Metas.some((m) => m.categoria === oldName)) {
            affectedSheets.push('Metas');
            nextMetas = s.Metas.map((m) => (m.categoria === oldName ? { ...m, categoria: nomeLimpo } : m));
          }
          if (isLib && s.ValoresInvestimento.some((v) => v.categoria === oldName)) {
            affectedSheets.push('ValoresInvestimento');
            nextVals = s.ValoresInvestimento.map((v) =>
              v.categoria === oldName ? { ...v, categoria: nomeLimpo } : v
            );
          }
        }

        assertWritable(...affectedSheets);
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Categorias', next);
        if (nextLancs) await commitSheet('Lancamentos', nextLancs);
        if (nextRecs) await commitSheet('Recorrentes', nextRecs);
        if (nextOrc) await commitSheet('Orcamento', nextOrc);
        if (nextMetas) await commitSheet('Metas', nextMetas);
        if (nextVals) await commitSheet('ValoresInvestimento', nextVals);
        return record;
      });
    },

    async saveCategoriasAll(lista: readonly Categoria[]): Promise<Categoria[]> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const obrigatorias = s.Categorias.filter((c) => c.obrigatoria || c.categoria === RESERVA_NOME);
        for (const ob of obrigatorias) {
          const mantida = lista.find(
            (c) => c.tipo === ob.tipo && c.grupo === ob.grupo && c.categoria === ob.categoria
          );
          if (!mantida || mantida.ativa === false) {
            throw new Error(`A categoria "${ob.categoria}" é obrigatória e não pode ser removida ou desativada.`);
          }
        }
        const next = lista.map((c, i) => ({ ...c, ordem: i + 1 }));
        await commitSheet('Categorias', next);
        return next;
      });
    },

    async deleteCategoria({ tipo, grupo = '', categoria }: { tipo: TipoLancamento; grupo?: string; categoria: string }): Promise<boolean> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const grupoFinal = tipo === 'saida' ? grupo : '';
        const nome = String(categoria || '').trim();
        const idx = s.Categorias.findIndex(
          (c) => c.tipo === tipo && c.grupo === grupoFinal && c.categoria === nome
        );
        if (idx < 0) return false;
        const alvo = s.Categorias[idx];
        if (alvo.obrigatoria || alvo.categoria === RESERVA_NOME) {
          throw new Error(`A categoria "${alvo.categoria}" é obrigatória e não pode ser excluída.`);
        }
        const next = s.Categorias
          .filter((_, i) => i !== idx)
          .map((c, i) => ({ ...c, ordem: i + 1 }));
        await commitSheet('Categorias', next);
        return true;
      });
    },

    async listCartoes(): Promise<Cartao[]> {
      const s = await ensureLoaded();
      return structuredClone(s.Cartoes);
    },

    async saveCartao(cartao: Partial<Cartao> & { nome?: string; dia_fechamento?: number | string }): Promise<Cartao> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const nome = String(cartao?.nome || '').trim();
        if (!nome) throw new Error('Nome do cartão é obrigatório.');
        let diaFechamento: number | '' = '';
        if (cartao?.dia_fechamento !== undefined && cartao?.dia_fechamento !== null && String(cartao.dia_fechamento).trim() !== '') {
          const parsedDia = Number(cartao.dia_fechamento);
          if (!Number.isInteger(parsedDia) || parsedDia < 1 || parsedDia > 31) {
            throw new Error('Dia de fechamento do cartão deve ser um inteiro entre 1 e 31.');
          }
          diaFechamento = parsedDia;
        }
        const next = s.Cartoes.slice();
        const idx = cartao?.id ? next.findIndex((c) => c.id === cartao.id) : -1;
        const record: Cartao = {
          id: idx >= 0 ? next[idx].id : cartao?.id || makeId('card'),
          nome,
          cor: cartao?.cor || '#3B6FE0',
          dia_fechamento: diaFechamento,
          ativo: cartao?.ativo !== false,
        };
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Cartoes', next);
        return record;
      });
    },

    async deleteCartao(id: string): Promise<boolean> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Cartoes.findIndex((c) => c.id === id);
        if (idx < 0) return false;
        const next = s.Cartoes.filter((_, i) => i !== idx);
        await commitSheet('Cartoes', next);
        return true;
      });
    },

    async listMetas(): Promise<Meta[]> {
      const s = await ensureLoaded();
      return structuredClone(s.Metas);
    },

    async saveMeta(meta: Partial<Omit<Meta, 'valor_alvo' | 'valor_atual'>> & { nome?: string; valor_alvo?: number | string; valor_atual?: number | string }): Promise<Meta> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const nome = String(meta?.nome || '').trim();
        if (!nome) throw new Error('Nome da meta é obrigatório.');
        const next = s.Metas.slice();
        const idx = meta?.id ? next.findIndex((m) => m.id === meta.id) : -1;
        const existente = idx >= 0 ? next[idx] : null;
        const valorAlvo = parseValorBRL(meta.valor_alvo);

        let syncReservaCfg: ParsedConfig | null = null;
        if (existente?.obrigatoria) {
          const cfg = parseConfigRows(s.Config);
          if (valorAlvo < cfg.reserva_minimo) {
            throw new Error(`O valor ideal da reserva não pode ser menor que o mínimo (${cfg.reserva_minimo}).`);
          }
          if (cfg.reserva_ideal !== valorAlvo) {
            syncReservaCfg = { ...cfg, reserva_ideal: valorAlvo };
          }
        }

        assertWritable(...(syncReservaCfg ? (['Metas', 'Config'] as SheetName[]) : (['Metas'] as SheetName[])));
        const record: Meta = {
          id: existente ? existente.id : meta?.id || makeId('meta'),
          nome: existente?.obrigatoria ? existente.nome : nome,
          valor_alvo: valorAlvo,
          prazo: String(meta?.prazo || ''),
          valor_atual: parseValorBRL(meta?.valor_atual ?? 0, { allowZero: true }),
          ativa: existente?.obrigatoria ? true : meta?.ativa !== false,
          categoria: existente?.obrigatoria ? RESERVA_NOME : String(meta?.categoria ?? existente?.categoria ?? '*'),
          obrigatoria: Boolean(existente?.obrigatoria),
        };
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Metas', next);
        if (syncReservaCfg) {
          await commitSheet('Config', toConfigRows(syncReservaCfg));
        }
        await syncConquistas();
        return record;
      });
    },

    async saveValorInvestimento(registro: { categoria?: string; valor?: number | string; data?: string }): Promise<ValorInvestimento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const categoria = String(registro?.categoria || '').trim();
        if (!categoria) throw new Error('Categoria de investimento é obrigatória.');
        const valor = parseValorBRL(registro?.valor, { allowZero: true });
        const dataStr = String(registro?.data || new Date().toISOString().slice(0, 10)).slice(0, 10);
        mesDeData(dataStr);
        const record: ValorInvestimento = { data: dataStr, categoria, valor };
        const next = s.ValoresInvestimento.slice();
        const idx = next.findIndex((r) => r.data === record.data && r.categoria === record.categoria);
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('ValoresInvestimento', next);
        await syncConquistas();
        return record;
      });
    },

    async saveConta(conta: Partial<Omit<Conta, 'saldo_inicial'>> & { nome?: string; saldo_inicial?: number | string }): Promise<Conta> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const nome = String(conta?.nome || '').trim();
        if (!nome) throw new Error('Nome da conta é obrigatório.');
        const tipo = String(conta?.tipo || 'conta_corrente');
        if (!(TIPOS_CONTA as readonly string[]).includes(tipo)) {
          throw new Error(`Tipo de conta inválido: "${tipo}".`);
        }
        const saldo_inicial = parseValorBRL(conta?.saldo_inicial ?? 0, { allowZero: true });
        const dataSaldo = String(conta?.data_saldo_inicial || new Date().toISOString().slice(0, 10)).slice(0, 10);
        mesDeData(dataSaldo);
        const next = s.Contas.slice();
        const idx = conta?.id ? next.findIndex((c) => c.id === conta.id) : -1;
        const existente = idx >= 0 ? next[idx] : null;
        const record: Conta = {
          id: existente ? existente.id : conta?.id || makeId('ct'),
          nome,
          tipo,
          saldo_inicial,
          data_saldo_inicial: dataSaldo,
          // Ciclo de vida (arquivar/excluir/reativar) passa obrigatoriamente por encerrarConta/reativarConta
          ativa: existente ? existente.ativa : true,
        };
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Contas', next);
        if (record.saldo_inicial > 0) await syncConquistas();
        return record;
      });
    },

    async getPatrimonio(): Promise<PatrimonioResumo> {
      const s = await ensureLoaded();
      return calcularPatrimonio({ contas: s.Contas, saldos: s.Saldos });
    },

    async saveSaldo(registro: { conta_id?: string; saldo?: number | string; data?: string }): Promise<Saldo> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const conta_id = String(registro?.conta_id || '').trim();
        if (!conta_id) throw new Error('Selecione uma conta.');
        const saldo = parseValorBRL(registro?.saldo, { allowZero: true });
        const dataStr = String(registro?.data || new Date().toISOString().slice(0, 10)).slice(0, 10);
        mesDeData(dataStr);
        const record: Saldo = {
          data: dataStr,
          conta_id,
          saldo,
        };
        const next = s.Saldos.slice();
        const idx = next.findIndex((r) => r.data === record.data && r.conta_id === record.conta_id);
        if (idx >= 0) next[idx] = record;
        else next.push(record);
        await commitSheet('Saldos', next);
        await syncConquistas();
        return record;
      });
    },

    async listHistoricoContas(): Promise<HistoricoContaEvento[]> {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config).historico_contas.slice().reverse();
    },

    async encerrarConta({
      conta_id,
      acao,
      motivo,
      fraseConfirmacao = '',
    }: {
      conta_id: string;
      acao: 'arquivada' | 'excluida';
      motivo: string;
      fraseConfirmacao?: string;
    }): Promise<HistoricoContaEvento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Contas.findIndex((c) => c.id === conta_id);
        if (idx < 0) throw new Error('Conta não encontrada.');
        const conta = s.Contas[idx];
        // Força ativa: true para apurar o saldo real mesmo em contas já arquivadas
        const pat = calcularPatrimonio({ contas: [{ ...conta, ativa: true }], saldos: s.Saldos });
        const saldoAtual = pat.porConta[0]?.saldoAtual ?? Number(conta.saldo_inicial) ?? 0;

        const evento = validarEncerramentoConta({
          conta,
          saldoAtual,
          acao,
          motivo,
          fraseConfirmacao,
          id: makeId('hc'),
        });

        assertWritable('Contas', 'Config');
        const nextContas = s.Contas.slice();
        nextContas[idx] = { ...conta, ativa: false };

        const cfg = parseConfigRows(s.Config);
        const nextCfg: ParsedConfig = { ...cfg, historico_contas: [...cfg.historico_contas, evento] };

        await commitSheet('Contas', nextContas);
        await commitSheet('Config', toConfigRows(nextCfg));
        return evento;
      });
    },

    async reativarConta(conta_id: string, motivo = 'Conta reativada pelo usuário'): Promise<HistoricoContaEvento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Contas.findIndex((c) => c.id === conta_id);
        if (idx < 0) throw new Error('Conta não encontrada.');
        const cfg = parseConfigRows(s.Config);
        const ultimoEvento = [...cfg.historico_contas].reverse().find((h) => h.conta_id === conta_id);
        if (ultimoEvento?.acao === 'excluida') {
          throw new Error('Contas excluídas definitivamente não podem ser reativadas.');
        }

        assertWritable('Contas', 'Config');
        const conta = s.Contas[idx];
        const nextContas = s.Contas.slice();
        nextContas[idx] = { ...conta, ativa: true };
        const pat = calcularPatrimonio({ contas: [nextContas[idx]], saldos: s.Saldos });
        const evento: HistoricoContaEvento = {
          id: makeId('hc'),
          conta_id: conta.id,
          nome: conta.nome,
          tipo: conta.tipo,
          acao: 'reativada',
          motivo: String(motivo || 'Conta reativada').trim(),
          saldo_no_momento: pat.porConta[0]?.saldoAtual ?? 0,
          confirmacao_com_valores: false,
          registrado_em: new Date().toISOString(),
        };
        const nextCfg: ParsedConfig = { ...cfg, historico_contas: [...cfg.historico_contas, evento] };
        await commitSheet('Contas', nextContas);
        await commitSheet('Config', toConfigRows(nextCfg));
        return evento;
      });
    },

    async listHistoricoMetas(): Promise<HistoricoMetaEvento[]> {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config).historico_metas.slice().reverse();
    },

    async arquivarMeta({ meta_id, motivo }: { meta_id: string; motivo?: string }): Promise<HistoricoMetaEvento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Metas.findIndex((m) => m.id === meta_id);
        if (idx < 0) throw new Error('Meta não encontrada.');
        const meta = s.Metas[idx];
        if (meta.obrigatoria) {
          throw new Error(`A meta "${meta.nome}" é obrigatória e não pode ser excluída.`);
        }
        assertWritable('Metas', 'Config');
        const motivoLimpo = String(motivo || 'Meta removida pelo usuário').trim();
        const nextMetas = s.Metas.slice();
        nextMetas[idx] = { ...meta, ativa: false };

        const cfg = parseConfigRows(s.Config);
        const evento: HistoricoMetaEvento = {
          id: makeId('hm'),
          meta_id: meta.id,
          nome: meta.nome,
          acao: 'arquivada',
          motivo: motivoLimpo,
          valor_atual: meta.valor_atual,
          valor_alvo: meta.valor_alvo,
          registrado_em: new Date().toISOString(),
        };
        const nextCfg: ParsedConfig = { ...cfg, historico_metas: [...cfg.historico_metas, evento] };
        await commitSheet('Metas', nextMetas);
        await commitSheet('Config', toConfigRows(nextCfg));
        return evento;
      });
    },

    async reativarMeta(meta_id: string): Promise<HistoricoMetaEvento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Metas.findIndex((m) => m.id === meta_id);
        if (idx < 0) throw new Error('Meta não encontrada.');
        assertWritable('Metas', 'Config');
        const meta = s.Metas[idx];
        const nextMetas = s.Metas.slice();
        nextMetas[idx] = { ...meta, ativa: true };
        const cfg = parseConfigRows(s.Config);
        const evento: HistoricoMetaEvento = {
          id: makeId('hm'),
          meta_id: meta.id,
          nome: meta.nome,
          acao: 'reativada',
          motivo: 'Meta reativada pelo usuário',
          valor_atual: meta.valor_atual,
          valor_alvo: meta.valor_alvo,
          registrado_em: new Date().toISOString(),
        };
        const nextCfg: ParsedConfig = { ...cfg, historico_metas: [...cfg.historico_metas, evento] };
        await commitSheet('Metas', nextMetas);
        await commitSheet('Config', toConfigRows(nextCfg));
        return evento;
      });
    },

    async dispensarAviso({ tipo, ref_id, data }: { tipo: string; ref_id: string; data: string }): Promise<Aviso> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const chave = buildAvisoKey(ref_id, data);
        const next = s.Avisos.slice();
        const now = new Date().toISOString();
        const idx = next.findIndex((a) => a.tipo === tipo && a.chave === chave);
        if (idx >= 0) {
          next[idx] = { ...next[idx], dispensado_em: now };
        } else {
          next.push({ id: makeId('av'), tipo, ref_id, chave, dispensado_em: now });
        }
        await commitSheet('Avisos', next);
        return next[idx >= 0 ? idx : next.length - 1];
      });
    },

    async remarcarLancamento(id: string, novaData: string): Promise<Lancamento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Lancamentos.findIndex((l) => l.id === id);
        if (idx < 0) throw new Error('Lançamento não encontrado.');
        const dataLimpa = String(novaData || '').slice(0, 10);
        mesDeData(dataLimpa);
        const next = s.Lancamentos.slice();
        next[idx] = { ...next[idx], data: dataLimpa, status: 'previsto' };
        await commitSheet('Lancamentos', next);
        return next[idx];
      });
    },

    async confirmarPrevistoInline(id: string, valorReal: number | string, hojeISO = new Date().toISOString().slice(0, 10)): Promise<Lancamento> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Lancamentos.findIndex((l) => l.id === id);
        if (idx < 0) throw new Error('Lançamento não encontrado.');
        const alvo = s.Lancamentos[idx];
        const hoje = String(hojeISO).slice(0, 10);
        const willTouchAvisos = alvo.data === hoje;
        assertWritable(...(willTouchAvisos ? (['Lancamentos', 'Avisos'] as SheetName[]) : (['Lancamentos'] as SheetName[])));

        const confirmado = confirmarPrevisto(alvo, valorReal);
        const nextLancs = s.Lancamentos.slice();
        nextLancs[idx] = confirmado;
        await commitSheet('Lancamentos', nextLancs);

        if (willTouchAvisos) {
          const chave = buildAvisoKey(alvo.id, hoje);
          const nextAvisos = s.Avisos.slice();
          const avIdx = nextAvisos.findIndex((a) => a.tipo === 'confirmado_hoje' && a.chave === chave);
          if (avIdx < 0) {
            nextAvisos.push({ id: makeId('av'), tipo: 'confirmado_hoje', ref_id: alvo.id, chave, dispensado_em: '' });
            await commitSheet('Avisos', nextAvisos);
          }
        }
        return confirmado;
      });
    },

    async marcarConquistaVista(id: string): Promise<boolean> {
      return enqueueWrite(async () => {
        const s = await ensureLoaded();
        const idx = s.Conquistas.findIndex((c) => c.id === id);
        if (idx < 0) return false;
        const next = s.Conquistas.slice();
        next[idx] = { ...next[idx], visto: true };
        await commitSheet('Conquistas', next);
        return true;
      });
    },
  };
}

export type DataService = ReturnType<typeof createDataService>;
