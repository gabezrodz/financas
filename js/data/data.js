import { getDefaultPorcentagens, validatePorcentagens } from '../domain/schema.js';
import { createLancamento, dispensarLancamento, filterLancamentos, parseValorBRL, roundMoney } from '../domain/lancamentos.js';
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
  let offlineReadOnly = false;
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
    try {
      const loaded = await adapter.loadAll();
      state = { ...createEmptyState(), ...loaded };
      offlineReadOnly = false;
      lastSyncAt = new Date().toISOString();
      writeCache(state);
      return state;
    } catch (err) {
      if (err?.name === 'AuthExpiredError') throw err;
      const cached = readCache();
      if (cached?.snapshot) {
        state = { ...createEmptyState(), ...cached.snapshot };
        offlineReadOnly = true;
        lastSyncAt = cached.savedAt || lastSyncAt;
        return state;
      }
      throw err;
    }
  }

  async function persistSheet(sheetName) {
    if (adapter.saveSheet) {
      await adapter.saveSheet(sheetName, state[sheetName]);
    } else {
      await adapter.saveAll(state);
    }
    offlineReadOnly = false;
    lastSyncAt = new Date().toISOString();
    writeCache(state);
  }

  return {
    getMode: () => adapter.mode || 'local',
    isOfflineReadOnly: () => offlineReadOnly,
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
      if (idx >= 0) s.Lancamentos[idx] = record;
      else s.Lancamentos.push(record);
      await persistSheet('Lancamentos');
      return record;
    },

    async deleteLancamento(id) {
      const s = await ensureLoaded();
      const idx = s.Lancamentos.findIndex((l) => l.id === id);
      if (idx < 0) return false;
      const alvo = s.Lancamentos[idx];
      const dispensado = dispensarLancamento(alvo);
      if (dispensado) {
        s.Lancamentos[idx] = dispensado;
      } else {
        s.Lancamentos.splice(idx, 1);
      }
      await persistSheet('Lancamentos');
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
      if (idx >= 0) s.Recorrentes[idx] = record;
      else s.Recorrentes.push(record);
      await persistSheet('Recorrentes');

      if (idx >= 0 && mesCorte) {
        const atualizados = aplicarEdicaoRecorrenteEmPrevistos(record, s.Lancamentos, mesCorte);
        if (atualizados.length > 0) {
          const byId = new Map(atualizados.map((l) => [l.id, l]));
          s.Lancamentos = s.Lancamentos.map((l) => byId.get(l.id) || l);
          await persistSheet('Lancamentos');
        }
      }
      return record;
    },

    async gerarPrevistos(mes) {
      const s = await ensureLoaded();
      const novos = gerarPrevistosDoMes(mes, s.Recorrentes, s.Lancamentos, { makeId: () => makeId('l') });
      if (novos.length === 0) return [];
      s.Lancamentos.push(...novos);
      if (!offlineReadOnly) {
        await persistSheet('Lancamentos');
      }
      return novos;
    },

    async getOrcamento(mes) {
      const s = await ensureLoaded();
      return s.Orcamento.filter((o) => !mes || o.mes === mes);
    },

    async saveOrcamento(item) {
      const s = await ensureLoaded();
      const valor_teto = parseValorBRL(item.valor_teto);
      const record = { mes: item.mes, escopo: item.escopo, nome: String(item.nome).trim(), valor_teto };
      const idx = s.Orcamento.findIndex(
        (o) => o.mes === record.mes && o.escopo === record.escopo && o.nome === record.nome
      );
      if (idx >= 0) s.Orcamento[idx] = record;
      else s.Orcamento.push(record);
      await persistSheet('Orcamento');
      return record;
    },

    async deleteOrcamento({ mes, escopo, nome }) {
      const s = await ensureLoaded();
      s.Orcamento = s.Orcamento.filter((o) => !(o.mes === mes && o.escopo === escopo && o.nome === nome));
      await persistSheet('Orcamento');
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
      s.Config = toConfigRows(next);
      await persistSheet('Config');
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
      const idx = s.Categorias.findIndex(matchFn);
      if (idx >= 0) s.Categorias[idx] = record;
      else s.Categorias.push(record);
      await persistSheet('Categorias');
      return record;
    },

    async saveCategoriasAll(lista) {
      const s = await ensureLoaded();
      s.Categorias = lista.map((c, i) => ({ ...c, ordem: i + 1 }));
      await persistSheet('Categorias');
      return s.Categorias;
    },

    async listCartoes() {
      const s = await ensureLoaded();
      return structuredClone(s.Cartoes);
    },

    async saveCartao(cartao) {
      const s = await ensureLoaded();
      const nome = String(cartao?.nome || '').trim();
      if (!nome) throw new Error('Nome do cartão é obrigatório.');
      const idx = cartao?.id ? s.Cartoes.findIndex((c) => c.id === cartao.id) : -1;
      const record = {
        id: idx >= 0 ? s.Cartoes[idx].id : cartao?.id || makeId('card'),
        nome,
        cor: cartao?.cor || '#3B6FE0',
        dia_fechamento: cartao?.dia_fechamento ? Number(cartao.dia_fechamento) : '',
        ativo: cartao?.ativo !== false,
      };
      if (idx >= 0) s.Cartoes[idx] = record;
      else s.Cartoes.push(record);
      await persistSheet('Cartoes');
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
      const idx = meta?.id ? s.Metas.findIndex((m) => m.id === meta.id) : -1;
      const record = {
        id: idx >= 0 ? s.Metas[idx].id : meta?.id || makeId('meta'),
        nome,
        valor_alvo: parseValorBRL(meta.valor_alvo),
        prazo: String(meta?.prazo || ''),
        valor_atual: parseValorBRL(meta?.valor_atual ?? 0, { allowZero: true }),
        ativa: meta?.ativa !== false,
      };
      if (idx >= 0) s.Metas[idx] = record;
      else s.Metas.push(record);
      await persistSheet('Metas');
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
      const idx = conta?.id ? s.Contas.findIndex((c) => c.id === conta.id) : -1;
      const record = {
        id: idx >= 0 ? s.Contas[idx].id : conta?.id || makeId('ct'),
        nome,
        tipo: conta?.tipo || 'conta_corrente',
        saldo_inicial: roundMoney(Number(conta?.saldo_inicial) || 0),
        data_saldo_inicial: String(conta?.data_saldo_inicial || new Date().toISOString().slice(0, 10)),
        ativa: conta?.ativa !== false,
      };
      if (idx >= 0) s.Contas[idx] = record;
      else s.Contas.push(record);
      await persistSheet('Contas');
      return record;
    },

    async getPatrimonio() {
      const s = await ensureLoaded();
      return calcularPatrimonio({ contas: s.Contas, saldos: s.Saldos });
    },

    async saveSaldo(registro) {
      const s = await ensureLoaded();
      const record = {
        data: String(registro?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        conta_id: String(registro?.conta_id || '').trim(),
        saldo: roundMoney(Number(typeof registro?.saldo === 'string' ? parseValorBRL(registro.saldo, { allowZero: true }) : registro?.saldo)),
      };
      if (!record.conta_id) throw new Error('Selecione uma conta.');
      const idx = s.Saldos.findIndex((r) => r.data === record.data && r.conta_id === record.conta_id);
      if (idx >= 0) s.Saldos[idx] = record;
      else s.Saldos.push(record);
      await persistSheet('Saldos');
      return record;
    },
  };
}
