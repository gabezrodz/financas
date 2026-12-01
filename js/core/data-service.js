import {
  ESCOPOS_ORCAMENTO,
  MARCOS_PATRIMONIO_PADRAO,
  RESERVA_NOME,
  RESERVA_PADRAO,
  TIPOS_INVESTIMENTO,
  getDefaultPorcentagens,
  validatePorcentagens,
} from './schema.js';
import { createLancamento, confirmarPrevisto, dispensarLancamento, filterLancamentos, parseValorBRL } from '../features/lancamentos/lancamentos-domain.js';
import { validarLote } from '../features/lancamentos/lote-domain.js';
import { buildAvisoKey } from '../features/dashboard/avisos-domain.js';
import {
  createRecorrente,
  gerarPrevistosDoMes,
  aplicarEdicaoRecorrenteEmPrevistos,
  removerPrevistosDaRecorrente,
} from '../features/recorrentes/recorrentes-domain.js';
import { calcularPatrimonio, validarEncerramentoConta } from '../features/patrimonio/patrimonio-domain.js';
import { avaliarConquistas } from '../features/patrimonio/conquistas-domain.js';
import { calcularResumoLiberdade } from '../features/liberdade/liberdade-domain.js';
import { createEmptyState } from './adapters/local-adapter.js';
import { apiActivity } from './api-activity.js';

function makeId(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function parseConfigRows(rows = []) {
  const map = new Map(rows.map((r) => [r.chave, r.valor]));
  const porcentagens = { ...getDefaultPorcentagens(), ...parseJsonSafe(map.get('porcentagens'), {}) };
  const reservaMin = Number(map.get('reserva_minimo'));
  const reservaIdeal = Number(map.get('reserva_ideal'));
  const metaLib = Number(map.get('meta_liberdade'));
  const marcosRaw = parseJsonSafe(map.get('marcos_patrimonio'), null);
  return {
    porcentagens,
    moeda: map.get('moeda') || 'BRL',
    nome: map.get('nome') || '',
    tema: map.get('tema') || '',
    historico_contas: parseJsonSafe(map.get('historico_contas'), []),
    historico_metas: parseJsonSafe(map.get('historico_metas'), []),
    marcos_patrimonio: Array.isArray(marcosRaw) && marcosRaw.length > 0 ? marcosRaw.map(Number).filter((n) => n > 0).sort((a, b) => a - b) : [...MARCOS_PATRIMONIO_PADRAO],
    meta_liberdade: Number.isFinite(metaLib) && metaLib >= 0 ? metaLib : 0,
    reserva_minimo: Number.isFinite(reservaMin) && reservaMin > 0 ? reservaMin : RESERVA_PADRAO.minimo,
    reserva_ideal: Number.isFinite(reservaIdeal) && reservaIdeal > 0 ? reservaIdeal : RESERVA_PADRAO.ideal,
    somas_salvas: parseJsonSafe(map.get('somas_salvas'), []),
  };
}

function toConfigRows(cfg) {
  return [
    { chave: 'porcentagens', valor: JSON.stringify(cfg.porcentagens) },
    { chave: 'moeda', valor: cfg.moeda || 'BRL' },
    { chave: 'nome', valor: cfg.nome || '' },
    ...(cfg.tema ? [{ chave: 'tema', valor: cfg.tema }] : []),
    { chave: 'historico_contas', valor: JSON.stringify(cfg.historico_contas || []) },
    { chave: 'historico_metas', valor: JSON.stringify(cfg.historico_metas || []) },
    { chave: 'marcos_patrimonio', valor: JSON.stringify(cfg.marcos_patrimonio || MARCOS_PATRIMONIO_PADRAO) },
    { chave: 'meta_liberdade', valor: String(Number(cfg.meta_liberdade) || 0) },
    { chave: 'reserva_minimo', valor: String(Number(cfg.reserva_minimo) || RESERVA_PADRAO.minimo) },
    { chave: 'reserva_ideal', valor: String(Number(cfg.reserva_ideal) || RESERVA_PADRAO.ideal) },
    { chave: 'somas_salvas', valor: JSON.stringify(cfg.somas_salvas || []) },
  ];
}

export function createDataService(adapter, { cacheStorage = globalThis.localStorage, cacheKey } = {}) {
  const effectiveCacheKey = cacheKey || `financas_app_cache_${adapter.mode || 'local'}_v1`;
  let state = null;
  let loadPromise = null;
  let loadGeneration = 0;
  let offlineReadOnly = false;
  let authRequired = false;
  let lastSyncAt = null;

  function writeCache(snapshot) {
    try {
      cacheStorage?.setItem(effectiveCacheKey, JSON.stringify({ snapshot, savedAt: new Date().toISOString() }));
    } catch {
      // ignora erro de quota
    }
  }

  function readCache() {
    try {
      const raw = cacheStorage?.getItem(effectiveCacheKey);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async function ensureLoaded(forceReload = false) {
    if (state && !forceReload) return state;
    if (loadPromise && !forceReload) return loadPromise;

    const gen = ++loadGeneration;
    const currentPromise = apiActivity.track(async () => {
      try {
        const loaded = await adapter.loadAll();
        if (gen !== loadGeneration) return state || { ...createEmptyState(), ...loaded };
        state = { ...createEmptyState(), ...loaded };
        offlineReadOnly = false;
        authRequired = false;
        lastSyncAt = new Date().toISOString();
        writeCache(state);
        return state;
      } catch (err) {
        const isClientApiError = err?.name === 'GoogleApiError' && err.status >= 400 && err.status < 500;
        if (isClientApiError) throw err;

        const isAuth = err?.name === 'AuthExpiredError';
        const cached = readCache();
        if (cached?.snapshot) {
          if (gen === loadGeneration) {
            state = { ...createEmptyState(), ...cached.snapshot };
            offlineReadOnly = true;
            authRequired = isAuth;
            lastSyncAt = cached.savedAt || lastSyncAt;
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

  // Persiste antes de commitar no estado em memória para evitar dirty state em falha de rede/401
  async function commitSheet(sheetName, nextRows) {
    await apiActivity.track(async () => {
      if (adapter.saveSheet) {
        await adapter.saveSheet(sheetName, nextRows);
      } else {
        await adapter.saveAll({ ...state, [sheetName]: nextRows });
      }
      state[sheetName] = nextRows;
      offlineReadOnly = false;
      authRequired = false;
      lastSyncAt = new Date().toISOString();
      writeCache(state);
    });
  }

  async function syncConquistas() {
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
      makeId: () => makeId('cq'),
    });
    if (novas.length > 0) {
      await commitSheet('Conquistas', [...state.Conquistas, ...novas]);
    }
    return novas;
  }

  return {
    getMode: () => adapter.mode || 'local',
    isOfflineReadOnly: () => offlineReadOnly,
    isAuthRequired: () => authRequired,
    getLastSyncAt: () => lastSyncAt,
    getSpreadsheetId: () => adapter.getSpreadsheetId?.() || null,

    async refresh() {
      return ensureLoaded(true);
    },

    async getAllSnapshot() {
      const s = await ensureLoaded();
      return {
        ...structuredClone(s),
        config: parseConfigRows(s.Config),
        patrimonio: calcularPatrimonio({ contas: s.Contas, saldos: s.Saldos }),
      };
    },

    async listLancamentos(mes, filtros = {}) {
      const s = await ensureLoaded();
      return filterLancamentos(s.Lancamentos, { ...filtros, mes });
    },

    async saveLancamento(input) {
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
    },

    async saveLancamentosBatch(linhas) {
      const s = await ensureLoaded();
      const now = new Date().toISOString();
      const check = validarLote(linhas, { makeId: () => makeId('l'), now });
      if (!check.valido) {
        const firstIdx = [...check.errosPorLinha.keys()][0];
        throw new Error(`Corrija ${check.errosPorLinha.size} linha(s) com erro (ex.: linha ${firstIdx + 1}: ${check.errosPorLinha.get(firstIdx)}).`);
      }
      const next = [...s.Lancamentos, ...check.registros];
      await commitSheet('Lancamentos', next);
      return check.registros;
    },

    async deleteLancamento(id) {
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
    },

    async listRecorrentes() {
      const s = await ensureLoaded();
      return structuredClone(s.Recorrentes);
    },

    async saveRecorrente(input, { mesCorte } = {}) {
      const s = await ensureLoaded();
      const idx = input?.id ? s.Recorrentes.findIndex((r) => r.id === input.id) : -1;
      const record = createRecorrente(input, {
        id: idx >= 0 ? s.Recorrentes[idx].id : input?.id || makeId('r'),
      });
      const nextRecs = s.Recorrentes.slice();
      if (idx >= 0) nextRecs[idx] = record;
      else nextRecs.push(record);
      await commitSheet('Recorrentes', nextRecs);

      if (idx >= 0 && record.ativa === false) {
        // Ao desativar, remove lançamentos previstos ainda não pagos a partir do mês de corte (preservando realizados)
        const { lancamentos: nextLancs, removidos } = removerPrevistosDaRecorrente(
          record.id,
          s.Lancamentos,
          { mesCorte: mesCorte || null }
        );
        if (removidos > 0) {
          await commitSheet('Lancamentos', nextLancs);
        }
      } else if (idx >= 0 && mesCorte) {
        const atualizados = aplicarEdicaoRecorrenteEmPrevistos(record, s.Lancamentos, mesCorte);
        if (atualizados.length > 0) {
          const byId = new Map(atualizados.map((l) => [l.id, l]));
          const nextLancs = s.Lancamentos.map((l) => byId.get(l.id) || l);
          await commitSheet('Lancamentos', nextLancs);
        }
      }
      return record;
    },

    async deleteRecorrente(id) {
      const s = await ensureLoaded();
      const idx = s.Recorrentes.findIndex((r) => r.id === id);
      if (idx < 0) return { deleted: false, previstosRemovidos: 0 };

      const nextRecs = s.Recorrentes.slice();
      nextRecs.splice(idx, 1);
      await commitSheet('Recorrentes', nextRecs);

      // Limpa previstos pendentes e marcadores dispensados dessa recorrente; mantém 100% dos realizados
      const { lancamentos: nextLancs, removidos } = removerPrevistosDaRecorrente(id, s.Lancamentos, {
        mesCorte: null,
        incluirDispensados: true,
      });
      if (removidos > 0) {
        await commitSheet('Lancamentos', nextLancs);
      }
      return { deleted: true, previstosRemovidos: removidos };
    },

    async gerarPrevistos(mes) {
      const s = await ensureLoaded();
      if (offlineReadOnly) return [];
      const novos = gerarPrevistosDoMes(mes, s.Recorrentes, s.Lancamentos, { makeId: () => makeId('l') });
      if (novos.length === 0) return [];
      const next = [...s.Lancamentos, ...novos];
      await commitSheet('Lancamentos', next);
      return novos;
    },

    async getOrcamento(mes) {
      const s = await ensureLoaded();
      return s.Orcamento.filter((o) => !mes || o.mes === mes);
    },

    async saveOrcamento(item) {
      const s = await ensureLoaded();
      if (!/^\d{4}-\d{2}$/.test(String(item?.mes || ''))) {
        throw new Error('Mês do orçamento inválido (use AAAA-MM).');
      }
      if (!ESCOPOS_ORCAMENTO.includes(item?.escopo)) {
        throw new Error('Escopo do orçamento inválido.');
      }
      const nome = String(item?.nome || '').trim();
      if (!nome) throw new Error('Nome do grupo ou categoria é obrigatório.');
      const valor_teto = parseValorBRL(item.valor_teto);
      const record = { mes: item.mes, escopo: item.escopo, nome, valor_teto };
      const next = s.Orcamento.slice();
      const idx = next.findIndex(
        (o) => o.mes === record.mes && o.escopo === record.escopo && o.nome === record.nome
      );
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Orcamento', next);
      return record;
    },

    async deleteOrcamento({ mes, escopo, nome }) {
      const s = await ensureLoaded();
      const next = s.Orcamento.filter((o) => !(o.mes === mes && o.escopo === escopo && o.nome === nome));
      await commitSheet('Orcamento', next);
    },

    async getConfig() {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config);
    },

    async saveConfig(patch) {
      const s = await ensureLoaded();
      const atual = parseConfigRows(s.Config);
      const next = { ...atual, ...patch };
      if (patch?.porcentagens) {
        const check = validatePorcentagens(patch.porcentagens);
        if (!check.valido) throw new Error(check.erro);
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
      await commitSheet('Config', toConfigRows(next));

      // Sincroniza valor_alvo da meta obrigatória Reserva de emergência ao alterar reserva_ideal
      if (patch?.reserva_ideal !== undefined) {
        const idxRes = s.Metas.findIndex((m) => m.obrigatoria || m.nome === RESERVA_NOME);
        if (idxRes >= 0 && Number(s.Metas[idxRes].valor_alvo) !== next.reserva_ideal) {
          const nextMetas = s.Metas.slice();
          nextMetas[idxRes] = { ...nextMetas[idxRes], valor_alvo: next.reserva_ideal };
          await commitSheet('Metas', nextMetas);
        }
      }
      if (patch?.marcos_patrimonio !== undefined || patch?.reserva_minimo !== undefined || patch?.reserva_ideal !== undefined) {
        await syncConquistas();
      }
      return next;
    },

    async listCategorias() {
      const s = await ensureLoaded();
      return s.Categorias.slice().sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
    },

    async saveCategoria(cat, oldKey = null) {
      const s = await ensureLoaded();
      const matchFn = (c) =>
        oldKey
          ? c.tipo === oldKey.tipo && c.grupo === oldKey.grupo && c.categoria === oldKey.categoria
          : c.tipo === cat.tipo && c.grupo === (cat.tipo === 'saida' ? cat.grupo : '') && c.categoria === String(cat.categoria || '').trim();
      const next = s.Categorias.slice();
      const idx = next.findIndex(matchFn);
      const existente = idx >= 0 ? next[idx] : null;

      if (existente?.obrigatoria) {
        const novoNome = String(cat.categoria || '').trim();
        if (cat.ativa === false) {
          throw new Error(`A categoria "${existente.categoria}" é obrigatória e não pode ser desativada.`);
        }
        if (novoNome && novoNome !== existente.categoria) {
          throw new Error(`A categoria "${existente.categoria}" é obrigatória e não pode ser renomeada.`);
        }
      }

      const grupoFinal = cat.tipo === 'saida' ? cat.grupo : '';
      const isLib = cat.tipo === 'saida' && grupoFinal === 'Liberdade financeira';
      const tipoInv = existente?.obrigatoria
        ? 'reserva'
        : isLib
          ? (TIPOS_INVESTIMENTO.includes(cat.tipo_investimento) ? cat.tipo_investimento : (existente?.tipo_investimento || 'outros'))
          : '';
      const record = {
        tipo: cat.tipo,
        grupo: grupoFinal,
        categoria: String(cat.categoria || '').trim(),
        ordem: Number(cat.ordem) || (existente ? existente.ordem : s.Categorias.length + 1),
        ativa: cat.ativa !== false,
        tipo_investimento: tipoInv,
        obrigatoria: Boolean(existente?.obrigatoria || cat.obrigatoria),
      };
      if (!record.categoria) throw new Error('Nome da categoria é obrigatório.');
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Categorias', next);
      return record;
    },

    async saveCategoriasAll(lista) {
      await ensureLoaded();
      const next = lista.map((c, i) => ({ ...c, ordem: i + 1 }));
      await commitSheet('Categorias', next);
      return next;
    },

    async deleteCategoria({ tipo, grupo = '', categoria }) {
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
    },

    async listCartoes() {
      const s = await ensureLoaded();
      return structuredClone(s.Cartoes);
    },

    async saveCartao(cartao) {
      const s = await ensureLoaded();
      const nome = String(cartao?.nome || '').trim();
      if (!nome) throw new Error('Nome do cartão é obrigatório.');
      const next = s.Cartoes.slice();
      const idx = cartao?.id ? next.findIndex((c) => c.id === cartao.id) : -1;
      const record = {
        id: idx >= 0 ? next[idx].id : cartao?.id || makeId('card'),
        nome,
        cor: cartao?.cor || '#3B6FE0',
        dia_fechamento: cartao?.dia_fechamento ? Number(cartao.dia_fechamento) : '',
        ativo: cartao?.ativo !== false,
      };
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Cartoes', next);
      return record;
    },

    async deleteCartao(id) {
      const s = await ensureLoaded();
      const idx = s.Cartoes.findIndex((c) => c.id === id);
      if (idx < 0) return false;
      const next = s.Cartoes.filter((_, i) => i !== idx);
      await commitSheet('Cartoes', next);
      return true;
    },

    async listMetas() {
      const s = await ensureLoaded();
      return structuredClone(s.Metas);
    },

    async saveMeta(meta) {
      const s = await ensureLoaded();
      const nome = String(meta?.nome || '').trim();
      if (!nome) throw new Error('Nome da meta é obrigatório.');
      const next = s.Metas.slice();
      const idx = meta?.id ? next.findIndex((m) => m.id === meta.id) : -1;
      const existente = idx >= 0 ? next[idx] : null;
      const record = {
        id: existente ? existente.id : meta?.id || makeId('meta'),
        nome: existente?.obrigatoria ? existente.nome : nome,
        valor_alvo: parseValorBRL(meta.valor_alvo),
        prazo: String(meta?.prazo || ''),
        valor_atual: parseValorBRL(meta?.valor_atual ?? 0, { allowZero: true }),
        ativa: existente?.obrigatoria ? true : meta?.ativa !== false,
        categoria: existente?.obrigatoria ? RESERVA_NOME : String(meta?.categoria ?? existente?.categoria ?? '*'),
        obrigatoria: Boolean(existente?.obrigatoria || meta?.obrigatoria),
      };
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Metas', next);
      await syncConquistas();
      return record;
    },

    async saveValorInvestimento(registro) {
      const s = await ensureLoaded();
      const categoria = String(registro?.categoria || '').trim();
      if (!categoria) throw new Error('Categoria de investimento é obrigatória.');
      const valor = parseValorBRL(registro?.valor, { allowZero: true });
      const dataStr = String(registro?.data || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const record = { data: dataStr, categoria, valor };
      const next = s.ValoresInvestimento.slice();
      const idx = next.findIndex((r) => r.data === record.data && r.categoria === record.categoria);
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('ValoresInvestimento', next);
      await syncConquistas();
      return record;
    },

    async listContas() {
      const s = await ensureLoaded();
      return structuredClone(s.Contas);
    },

    async saveConta(conta) {
      const s = await ensureLoaded();
      const nome = String(conta?.nome || '').trim();
      if (!nome) throw new Error('Nome da conta é obrigatório.');
      const saldo_inicial = parseValorBRL(conta?.saldo_inicial ?? 0, { allowZero: true });
      const next = s.Contas.slice();
      const idx = conta?.id ? next.findIndex((c) => c.id === conta.id) : -1;
      const record = {
        id: idx >= 0 ? next[idx].id : conta?.id || makeId('ct'),
        nome,
        tipo: conta?.tipo || 'conta_corrente',
        saldo_inicial,
        data_saldo_inicial: String(conta?.data_saldo_inicial || new Date().toISOString().slice(0, 10)),
        ativa: conta?.ativa !== false,
      };
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Contas', next);
      if (record.saldo_inicial > 0) await syncConquistas();
      return record;
    },

    async getPatrimonio() {
      const s = await ensureLoaded();
      return calcularPatrimonio({ contas: s.Contas, saldos: s.Saldos });
    },

    async saveSaldo(registro) {
      const s = await ensureLoaded();
      const conta_id = String(registro?.conta_id || '').trim();
      if (!conta_id) throw new Error('Selecione uma conta.');
      const saldo = parseValorBRL(registro?.saldo, { allowZero: true });
      const record = {
        data: String(registro?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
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
    },

    async listHistoricoContas() {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config).historico_contas.slice().reverse();
    },

    async encerrarConta({ conta_id, acao, motivo, fraseConfirmacao = '' }) {
      const s = await ensureLoaded();
      const idx = s.Contas.findIndex((c) => c.id === conta_id);
      if (idx < 0) throw new Error('Conta não encontrada.');
      const conta = s.Contas[idx];
      const pat = calcularPatrimonio({ contas: [conta], saldos: s.Saldos });
      const saldoAtual = pat.porConta[0]?.saldoAtual ?? Number(conta.saldo_inicial) ?? 0;

      const evento = validarEncerramentoConta({
        conta,
        saldoAtual,
        acao,
        motivo,
        fraseConfirmacao,
        id: makeId('hc'),
      });

      const nextContas = s.Contas.slice();
      nextContas[idx] = { ...conta, ativa: false };

      const cfg = parseConfigRows(s.Config);
      const nextCfg = { ...cfg, historico_contas: [...cfg.historico_contas, evento] };

      await commitSheet('Contas', nextContas);
      await commitSheet('Config', toConfigRows(nextCfg));
      return evento;
    },

    async reativarConta(conta_id, motivo = 'Conta reativada pelo usuário') {
      const s = await ensureLoaded();
      const idx = s.Contas.findIndex((c) => c.id === conta_id);
      if (idx < 0) throw new Error('Conta não encontrada.');
      const cfg = parseConfigRows(s.Config);
      const ultimoEvento = [...cfg.historico_contas].reverse().find((h) => h.conta_id === conta_id);
      if (ultimoEvento?.acao === 'excluida') {
        throw new Error('Contas excluídas definitivamente não podem ser reativadas.');
      }

      const conta = s.Contas[idx];
      const nextContas = s.Contas.slice();
      nextContas[idx] = { ...conta, ativa: true };
      const pat = calcularPatrimonio({ contas: [nextContas[idx]], saldos: s.Saldos });
      const evento = {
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
      const nextCfg = { ...cfg, historico_contas: [...cfg.historico_contas, evento] };
      await commitSheet('Contas', nextContas);
      await commitSheet('Config', toConfigRows(nextCfg));
      return evento;
    },

    async listHistoricoMetas() {
      const s = await ensureLoaded();
      return parseConfigRows(s.Config).historico_metas.slice().reverse();
    },

    async arquivarMeta({ meta_id, motivo }) {
      const s = await ensureLoaded();
      const idx = s.Metas.findIndex((m) => m.id === meta_id);
      if (idx < 0) throw new Error('Meta não encontrada.');
      const meta = s.Metas[idx];
      if (meta.obrigatoria) {
        throw new Error(`A meta "${meta.nome}" é obrigatória e não pode ser excluída.`);
      }
      const motivoLimpo = String(motivo || 'Meta removida pelo usuário').trim();
      const nextMetas = s.Metas.slice();
      nextMetas[idx] = { ...meta, ativa: false };

      const cfg = parseConfigRows(s.Config);
      const evento = {
        id: makeId('hm'),
        meta_id: meta.id,
        nome: meta.nome,
        acao: 'arquivada',
        motivo: motivoLimpo,
        valor_atual: meta.valor_atual,
        valor_alvo: meta.valor_alvo,
        registrado_em: new Date().toISOString(),
      };
      const nextCfg = { ...cfg, historico_metas: [...cfg.historico_metas, evento] };
      await commitSheet('Metas', nextMetas);
      await commitSheet('Config', toConfigRows(nextCfg));
      return evento;
    },

    async reativarMeta(meta_id) {
      const s = await ensureLoaded();
      const idx = s.Metas.findIndex((m) => m.id === meta_id);
      if (idx < 0) throw new Error('Meta não encontrada.');
      const meta = s.Metas[idx];
      const nextMetas = s.Metas.slice();
      nextMetas[idx] = { ...meta, ativa: true };
      const cfg = parseConfigRows(s.Config);
      const evento = {
        id: makeId('hm'),
        meta_id: meta.id,
        nome: meta.nome,
        acao: 'reativada',
        motivo: 'Meta reativada pelo usuário',
        valor_atual: meta.valor_atual,
        valor_alvo: meta.valor_alvo,
        registrado_em: new Date().toISOString(),
      };
      const nextCfg = { ...cfg, historico_metas: [...cfg.historico_metas, evento] };
      await commitSheet('Metas', nextMetas);
      await commitSheet('Config', toConfigRows(nextCfg));
      return evento;
    },

    async dispensarAviso({ tipo, ref_id, data }) {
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
    },

    async remarcarLancamento(id, novaData) {
      const s = await ensureLoaded();
      const idx = s.Lancamentos.findIndex((l) => l.id === id);
      if (idx < 0) throw new Error('Lançamento não encontrado.');
      const dataLimpa = String(novaData || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataLimpa)) throw new Error('Data inválida (use AAAA-MM-DD).');
      const next = s.Lancamentos.slice();
      next[idx] = { ...next[idx], data: dataLimpa, status: 'previsto' };
      await commitSheet('Lancamentos', next);
      return next[idx];
    },

    async confirmarPrevistoInline(id, valorReal, hojeISO = new Date().toISOString().slice(0, 10)) {
      const s = await ensureLoaded();
      const idx = s.Lancamentos.findIndex((l) => l.id === id);
      if (idx < 0) throw new Error('Lançamento não encontrado.');
      const alvo = s.Lancamentos[idx];
      const confirmado = confirmarPrevisto(alvo, valorReal);
      const nextLancs = s.Lancamentos.slice();
      nextLancs[idx] = confirmado;
      await commitSheet('Lancamentos', nextLancs);

      const hoje = String(hojeISO).slice(0, 10);
      if (alvo.data === hoje) {
        const chave = buildAvisoKey(alvo.id, hoje);
        const nextAvisos = s.Avisos.slice();
        const avIdx = nextAvisos.findIndex((a) => a.tipo === 'confirmado_hoje' && a.chave === chave);
        if (avIdx < 0) {
          nextAvisos.push({ id: makeId('av'), tipo: 'confirmado_hoje', ref_id: alvo.id, chave, dispensado_em: '' });
          await commitSheet('Avisos', nextAvisos);
        }
      }
      return confirmado;
    },

    async marcarConquistaVista(id) {
      const s = await ensureLoaded();
      const idx = s.Conquistas.findIndex((c) => c.id === id);
      if (idx < 0) return false;
      const next = s.Conquistas.slice();
      next[idx] = { ...next[idx], visto: true };
      await commitSheet('Conquistas', next);
      return true;
    },
  };
}
