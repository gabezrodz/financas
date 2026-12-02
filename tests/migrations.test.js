import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  SHEET_NAMES,
  SHEET_SCHEMAS,
  TIPOS_INVESTIMENTO,
  SUGESTOES_CATEGORIAS_INVESTIMENTO,
  MARCOS_PATRIMONIO_PADRAO,
  RESERVA_PADRAO,
} from '../src/core/schema.ts';
import { migrarEstadoV1ParaV2, calcularAbasFaltantes } from '../src/core/migrations.ts';
import { rowToObject, createGoogleSheetsAdapter } from '../src/core/adapters/sheets-adapter.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('schema v2 define 12 abas com novas colunas anexadas ao final de Categorias e Metas', () => {
  assert.equal(SHEET_NAMES.length, 12);
  assert.deepEqual(SHEET_NAMES.slice(9), ['Avisos', 'Conquistas', 'ValoresInvestimento']);
  assert.deepEqual(SHEET_SCHEMAS.Categorias, ['tipo', 'grupo', 'categoria', 'ordem', 'ativa', 'tipo_investimento', 'obrigatoria']);
  assert.deepEqual(SHEET_SCHEMAS.Metas, ['id', 'nome', 'valor_alvo', 'prazo', 'valor_atual', 'ativa', 'categoria', 'obrigatoria']);
  assert.ok(TIPOS_INVESTIMENTO.includes('reserva'));
  assert.ok(SUGESTOES_CATEGORIAS_INVESTIMENTO.includes('Tesouro Direto'));
  assert.equal(MARCOS_PATRIMONIO_PADRAO[0], 1000);
  assert.deepEqual(RESERVA_PADRAO, { minimo: 5000, ideal: 10000 });
});

test('rowToObject lê linha v1 de 6 colunas em Metas sem deslocar campos', () => {
  const meta = rowToObject('Metas', ['m1', 'Viagem', 8000, '2026-12', 3200, 'true']);
  assert.equal(meta.id, 'm1');
  assert.equal(meta.valor_alvo, 8000);
  assert.equal(meta.prazo, '2026-12');
  assert.equal(meta.valor_atual, 3200);
  assert.equal(meta.ativa, true);
  assert.equal(meta.categoria, '');
  assert.equal(meta.obrigatoria, false);
});

test('Review Focus #1: migrarEstadoV1ParaV2 promove Reserva existente preservando valor_alvo e sem duplicar', () => {
  const estadoV1 = {
    Lancamentos: [],
    Categorias: [
      { tipo: 'entrada', grupo: '', categoria: 'Salário', ordem: 1, ativa: true },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', ordem: 2, ativa: true },
    ],
    Cartoes: [],
    Recorrentes: [],
    Orcamento: [],
    Metas: [
      { id: 'm-reserva', nome: 'Reserva de emergência', valor_alvo: 40000, prazo: '2027-06-30', valor_atual: 29900, ativa: true },
    ],
    Contas: [],
    Saldos: [],
    Config: [{ chave: 'moeda', valor: 'BRL' }],
  };

  const { state, changedSheets } = migrarEstadoV1ParaV2(estadoV1);

  const metasReserva = state.Metas.filter((m) => m.nome === 'Reserva de emergência');
  assert.equal(metasReserva.length, 1);
  assert.equal(metasReserva[0].valor_alvo, 40000);
  assert.equal(metasReserva[0].categoria, 'Reserva de emergência');
  assert.equal(metasReserva[0].obrigatoria, true);

  const catReserva = state.Categorias.find((c) => c.grupo === 'Liberdade financeira' && c.categoria === 'Reserva de emergência');
  assert.ok(catReserva);
  assert.equal(catReserva.tipo_investimento, 'reserva');
  assert.equal(catReserva.obrigatoria, true);

  const catTesouro = state.Categorias.find((c) => c.categoria === 'Tesouro Direto');
  assert.equal(catTesouro.tipo_investimento, 'outros');

  assert.ok(Array.isArray(state.Avisos));
  assert.ok(Array.isArray(state.Conquistas));
  assert.ok(Array.isArray(state.ValoresInvestimento));
  assert.ok(changedSheets.includes('Categorias'));
  assert.ok(changedSheets.includes('Metas'));

  // Idempotência: segunda execução não altera nada
  const second = migrarEstadoV1ParaV2(state);
  assert.deepEqual(second.changedSheets, []);
});

test('SheetsAdapter.loadAll cria apenas abas v2 ausentes em planilha v1 existente sem tocar nas 9 antigas', async () => {
  const ops = [];
  const storage = createMemoryStorage();
  storage.setItem('financas_spreadsheet_id', 'sheet-v1');
  const existing9 = SHEET_NAMES.slice(0, 9);
  assert.deepEqual(calcularAbasFaltantes(existing9), ['Avisos', 'Conquistas', 'ValoresInvestimento']);

  let migratedTabs = false;
  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 't1', refreshSilently: async () => 't2' },
    fetchImpl: async (url, init = {}) => {
      ops.push({ method: init.method || 'GET', url, body: init.body ? JSON.parse(init.body) : null });
      if (url.includes('fields=sheets.properties.title')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ sheets: existing9.map((title) => ({ properties: { title } })) }),
        };
      }
      if (url.includes(':batchUpdate') && !url.includes('values:batchUpdate')) {
        migratedTabs = true;
        return { ok: true, status: 200, json: async () => ({ replies: [] }) };
      }
      if (url.includes('values:batchUpdate')) {
        return { ok: true, status: 200, json: async () => ({ totalUpdatedCells: 10 }) };
      }
      if (url.includes('values:batchGet')) {
        if (!migratedTabs) {
          return { ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Unable to parse range: Avisos' } }) };
        }
        return { ok: true, status: 200, json: async () => ({ valueRanges: [] }) };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    },
    storage,
  });

  const loaded = await adapter.loadAll();
  const addSheetsOp = ops.find((o) => o.url.includes(':batchUpdate') && !o.url.includes('values:batchUpdate'));
  assert.ok(addSheetsOp, 'Deve chamar spreadsheets:batchUpdate para criar abas ausentes');
  const addedTitles = addSheetsOp.body.requests.map((r) => r.addSheet.properties.title);
  assert.deepEqual(addedTitles, ['Avisos', 'Conquistas', 'ValoresInvestimento']);
  assert.ok(loaded.Categorias.some((c) => c.categoria === 'Reserva de emergência' && c.obrigatoria));
  assert.ok(loaded.Metas.some((m) => m.nome === 'Reserva de emergência' && m.obrigatoria));
});

test('LocalAdapter normaliza dados v1 existentes com migrarEstadoV1ParaV2', async () => {
  const storage = createMemoryStorage();
  const local = createLocalAdapter({ storage, seedDemo: true });
  const loaded = await local.loadAll();
  assert.ok(Array.isArray(loaded.Avisos));
  assert.ok(Array.isArray(loaded.Conquistas));
  assert.ok(Array.isArray(loaded.ValoresInvestimento));
  assert.ok(loaded.Categorias.some((c) => c.categoria === 'Reserva de emergência' && c.obrigatoria));
  assert.ok(loaded.Metas.some((m) => m.nome === 'Reserva de emergência' && m.obrigatoria));
});
