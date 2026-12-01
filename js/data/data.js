import { ESCOPOS_ORCAMENTO, getDefaultPorcentagens, validatePorcentagens } from '../domain/schema.js';
import { createLancamento, dispensarLancamento, filterLancamentos, parseValorBRL } from '../domain/lancamentos.js';
import { createRecorrente, gerarPrevistosDoMes, aplicarEdicaoRecorrenteEmPrevistos } from '../domain/recorrentes.js';
import { calcularPatrimonio } from '../domain/patrimonio.js';
import { createEmptyState } from './local-adapter.js';

function makeId(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseConfigRows(rows = []) {
  const map = new Map(rows.map((r) => [r.chave, r.valor]));
  let porcentagens = getDefaultPorcentagens();
  if (map.has('porcentagens')) {
    try {
      porcentagens = { ...porcentagens, ...JSON.parse(map.get('porcentagens')) };
    } catch {
      // mantém padrão se JSON corrompido
    }
  }
  return {
    porcentagens,
    moeda: map.get('moeda') || 'BRL',
    nome: map.get('nome') || '',
    tema: map.get('tema') || '',
  };
}

function toConfigRows(cfg) {
  return [
    { chave: 'porcentagens', valor: JSON.stringify(cfg.porcentagens) },
    { chave: 'moeda', valor: cfg.moeda || 'BRL' },
    { chave: 'nome', valor: cfg.nome || '' },
    ...(cfg.tema ? [{ chave: 'tema', valor: cfg.tema }] : []),
  ];
}

export function createDataService(adapter, { cacheStorage = globalThis.localStorage, cacheKey = 'financas_app_cache_v1' } = {}) {
  let state = null;
  let loadPromise = null;
  let offlineReadOnly = false;
  let authRequired = false;
  let lastSyncAt = null;

  function writeCache(snapshot) {
    try {
      cacheStorage?.setItem(cacheKey, JSON.stringify({ snapshot, savedAt: new Date().toISOString() }));
    } catch {
      // ignora erro de quota
    }
  }

  function readCache() {
    try {
      const raw = cacheStorage?.getItem(cacheKey);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async function ensureLoaded(forceReload = false) {
    if (state && !forceReload && !offlineReadOnly) return state;
    if (loadPromise && !forceReload) return loadPromise;

    loadPromise = (async () => {
      try {
        const loaded = await adapter.loadAll();
        state = { ...createEmptyState(), ...loaded };
        offlineReadOnly = false;
        authRequired = false;
        lastSyncAt = new Date().toISOString();
        writeCache(state);
        return state;
      } catch (err) {
        const isAuth = err?.name === 'AuthExpiredError';
        const cached = readCache();
        if (cached?.snapshot) {
          state = { ...createEmptyState(), ...cached.snapshot };
          offlineReadOnly = true;
          authRequired = isAuth;
          lastSyncAt = cached.savedAt || lastSyncAt;
          return state;
        }
        throw err;
      }
    })();

    try {
      return await loadPromise;
    } finally {
      loadPromise = null;
    }
  }

  // Persiste antes de commitar no estado em memória para evitar dirty state em falha de rede/401
  async function commitSheet(sheetName, nextRows) {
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

      if (idx >= 0 && mesCorte) {
        const atualizados = aplicarEdicaoRecorrenteEmPrevistos(record, s.Lancamentos, mesCorte);
        if (atualizados.length > 0) {
          const byId = new Map(atualizados.map((l) => [l.id, l]));
          const nextLancs = s.Lancamentos.map((l) => byId.get(l.id) || l);
          await commitSheet('Lancamentos', nextLancs);
        }
      }
      return record;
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
      await commitSheet('Config', toConfigRows(next));
      return next;
    },

    async listCategorias() {
      const s = await ensureLoaded();
      return s.Categorias.slice().sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
    },

    async saveCategoria(cat, oldKey = null) {
      const s = await ensureLoaded();
      const record = {
        tipo: cat.tipo,
        grupo: cat.tipo === 'saida' ? cat.grupo : '',
        categoria: String(cat.categoria || '').trim(),
        ordem: Number(cat.ordem) || s.Categorias.length + 1,
        ativa: cat.ativa !== false,
      };
      if (!record.categoria) throw new Error('Nome da categoria é obrigatório.');
      const matchFn = (c) =>
        oldKey
          ? c.tipo === oldKey.tipo && c.grupo === oldKey.grupo && c.categoria === oldKey.categoria
          : c.tipo === record.tipo && c.grupo === record.grupo && c.categoria === record.categoria;
      const next = s.Categorias.slice();
      const idx = next.findIndex(matchFn);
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
      const record = {
        id: idx >= 0 ? next[idx].id : meta?.id || makeId('meta'),
        nome,
        valor_alvo: parseValorBRL(meta.valor_alvo),
        prazo: String(meta?.prazo || ''),
        valor_atual: parseValorBRL(meta?.valor_atual ?? 0, { allowZero: true }),
        ativa: meta?.ativa !== false,
      };
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      await commitSheet('Metas', next);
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
      return record;
    },
  };
}
