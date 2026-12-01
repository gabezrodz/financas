import test from 'node:test';
import assert from 'node:assert/strict';
import { SHEET_NAMES } from '../js/core/schema.js';
import { AuthExpiredError, createGoogleAuth } from '../js/core/auth.js';
import {
  rowToObject,
  objectToRow,
  createGoogleSheetsAdapter,
} from '../js/core/adapters/sheets-adapter.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('rowToObject e objectToRow preservam tipos numéricos e booleanos', () => {
  const rec = {
    id: 'r1', descricao: 'Luz', tipo: 'saida', valor_estimado: 195.5, valor_variavel: true,
    forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Luz',
    dia_vencimento: 12, modalidade: 'permanente', total_parcelas: null, parcela_inicial: 1,
    data_inicio: '2026-11-12', data_fim: '', ativa: true,
  };
  const row = objectToRow('Recorrentes', rec);
  const back = rowToObject('Recorrentes', row);
  assert.equal(back.valor_estimado, 195.5);
  assert.equal(back.valor_variavel, true);
  assert.equal(back.ativa, true);
  assert.equal(back.dia_vencimento, 12);
});

test('ensureSpreadsheet cria planilha com as 9 abas exatas quando não existe no Drive', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });
    if (url.includes('drive/v3/files')) {
      return { ok: true, status: 200, json: async () => ({ files: [] }) };
    }
    if (url.endsWith('/v4/spreadsheets') && init.method === 'POST') {
      return { ok: true, status: 200, json: async () => ({ spreadsheetId: 'sheet-new-1' }) };
    }
    if (url.includes('values:batchUpdate')) {
      return { ok: true, status: 200, json: async () => ({ totalUpdatedCells: 50 }) };
    }
    return { ok: true, status: 200, json: async () => ({ valueRanges: [] }) };
  };

  const auth = { ensureToken: async () => 'tok-1', refreshSilently: async () => 'tok-2' };
  const storage = createMemoryStorage();
  const adapter = createGoogleSheetsAdapter({ auth, fetchImpl, storage });

  const id = await adapter.ensureSpreadsheet();
  assert.equal(id, 'sheet-new-1');

  const createCall = calls.find((c) => c.url.endsWith('/v4/spreadsheets') && c.method === 'POST');
  assert.deepEqual(createCall.body.sheets.map((s) => s.properties.title), SHEET_NAMES);
  assert.equal(storage.getItem('financas_spreadsheet_id'), 'sheet-new-1');
});

test('em resposta 401 tenta renovação silenciosa 1x e lança AuthExpiredError se falhar', async () => {
  let attempts = 0;
  let refreshed = false;
  const fetchImpl = async () => {
    attempts += 1;
    if (attempts === 1) return { ok: false, status: 401, text: async () => 'Unauthorized' };
    return { ok: true, status: 200, json: async () => ({ valueRanges: [] }) };
  };
  const storage = createMemoryStorage();
  storage.setItem('financas_spreadsheet_id', 'sheet-1');
  const auth = {
    ensureToken: async () => 'tok-old',
    refreshSilently: async () => { refreshed = true; return 'tok-fresh'; },
  };
  const adapter = createGoogleSheetsAdapter({ auth, fetchImpl, storage });
  await adapter.loadAll();
  assert.equal(refreshed, true);
  assert.equal(attempts, 2);

  // Agora simulando falha na renovação silenciosa -> AuthExpiredError
  const failingAdapter = createGoogleSheetsAdapter({
    auth: {
      ensureToken: async () => 'tok-old',
      refreshSilently: async () => { throw new AuthExpiredError(); },
    },
    fetchImpl: async () => ({ ok: false, status: 401, text: async () => 'Unauthorized' }),
    storage,
  });
  await assert.rejects(() => failingAdapter.saveSheet('Lancamentos', []), AuthExpiredError);
});

test('createGoogleAuth gerencia estado sem clientId configurado com segurança', () => {
  const auth = createGoogleAuth({ clientId: '', storage: createMemoryStorage() });
  assert.equal(auth.getState().configured, false);
  assert.equal(auth.getState().signedIn, false);
});
