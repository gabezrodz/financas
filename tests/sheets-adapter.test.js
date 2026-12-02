import { test } from 'vitest';
import assert from 'node:assert/strict';
import { SHEET_NAMES, SHEET_SCHEMAS } from '../src/core/schema.ts';
import { AuthExpiredError, createGoogleAuth } from '../src/core/auth.ts';
import {
  SHEET_ALERT_TEXT,
  SHEET_ALERT_STYLE,
  rowToObject,
  objectToRow,
  extractDataRows,
  buildSheetValues,
  buildAlertFormattingRequests,
  createGoogleSheetsAdapter,
} from '../src/core/adapters/sheets-adapter.ts';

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

test('alerta na linha 1: buildSheetValues, extractDataRows (legado + novo) e formatação vermelha legível', () => {
  const values = buildSheetValues('Cartoes', [
    { id: 'c1', nome: 'Nubank', cor: '#820AD1', dia_fechamento: 25, ativo: true },
  ]);
  assert.deepEqual(values[0], [SHEET_ALERT_TEXT]);
  assert.deepEqual(values[1], SHEET_SCHEMAS.Cartoes);
  assert.equal(values[2][0], 'c1');

  // Lê aba nova (linha 1 alerta, linha 2 cabeçalho, linha 3 dados)
  const fromNew = extractDataRows('Cartoes', values);
  assert.equal(fromNew.length, 1);
  assert.equal(fromNew[0][0], 'c1');

  // Lê aba legada sem linha de alerta (linha 1 cabeçalho, linha 2 dados) sem perder dados
  const legacyRows = [
    SHEET_SCHEMAS.Cartoes,
    ['c1', 'Nubank', '#820AD1', 25, 'true'],
    ['c2', 'Inter', '#EC7000', 10, 'true'],
  ];
  const fromLegacy = extractDataRows('Cartoes', legacyRows);
  assert.equal(fromLegacy.length, 2);
  assert.equal(fromLegacy[0][0], 'c1');
  assert.equal(fromLegacy[1][0], 'c2');

  // Formatação vermelha legível (fundo suave + texto escuro negrito + merge + 2 linhas congeladas)
  const reqs = buildAlertFormattingRequests([{ properties: { sheetId: 42, title: 'Cartoes' } }]);
  const repeat = reqs.find((r) => r.repeatCell && r.repeatCell.range.startRowIndex === 0);
  const merge = reqs.find((r) => r.mergeCells);
  const freeze = reqs.find((r) => r.updateSheetProperties);
  assert.ok(repeat, 'Deve formatar a linha 1 de alerta');
  assert.deepEqual(repeat.repeatCell.cell.userEnteredFormat.backgroundColor, SHEET_ALERT_STYLE.backgroundColor);
  assert.deepEqual(repeat.repeatCell.cell.userEnteredFormat.textFormat.foregroundColor, SHEET_ALERT_STYLE.foregroundColor);
  assert.equal(repeat.repeatCell.cell.userEnteredFormat.textFormat.bold, true);
  assert.ok(merge && merge.mergeCells.range.endColumnIndex >= 6);
  assert.equal(freeze.updateSheetProperties.properties.gridProperties.frozenRowCount, 2);
});

test('ensureSpreadsheet grava linha de alerta em todas as abas e aplica formatação vermelha', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || 'GET', body });
    if (url.includes('drive/v3/files')) return { ok: true, status: 200, json: async () => ({ files: [] }) };
    if (url.endsWith('/v4/spreadsheets') && init.method === 'POST') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          spreadsheetId: 'sheet-alert-1',
          sheets: SHEET_NAMES.map((title, i) => ({ properties: { sheetId: i + 1, title } })),
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };

  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 'tok', refreshSilently: async () => 'tok' },
    fetchImpl,
    storage: createMemoryStorage(),
  });
  await adapter.ensureSpreadsheet();

  const valuesCall = calls.find((c) => c.url.includes('values:batchUpdate'));
  assert.equal(valuesCall.body.data.length, SHEET_NAMES.length);
  for (const entry of valuesCall.body.data) {
    assert.deepEqual(entry.values[0], [SHEET_ALERT_TEXT]);
  }
  const formatCall = calls.find((c) => c.url.includes(':batchUpdate') && !c.url.includes('values:batchUpdate'));
  assert.ok(formatCall, 'Deve chamar spreadsheets:batchUpdate para formatar linha de alerta em todas as abas');
  const mergeCount = formatCall.body.requests.filter((r) => r.mergeCells).length;
  assert.equal(mergeCount, SHEET_NAMES.length);
});

test('loadAll em planilha legada preserva dados e injeta automaticamente linha de alerta formatada', async () => {
  const calls = [];
  const storage = createMemoryStorage();
  storage.setItem('financas_spreadsheet_id', 'sheet-legacy-1');

  const fetchImpl = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ url, method: init.method || 'GET', body });
    if (url.includes('values:batchGet')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          valueRanges: SHEET_NAMES.map((name) => {
            if (name === 'Cartoes') {
              return { values: [SHEET_SCHEMAS.Cartoes, ['c1', 'Nubank', '#820AD1', 25, 'true']] };
            }
            return { values: [SHEET_SCHEMAS[name]] };
          }),
        }),
      };
    }
    if (url.includes('fields=sheets.properties.title')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          sheets: SHEET_NAMES.map((title, i) => ({ properties: { sheetId: i + 10, title } })),
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({}) };
  };

  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 'tok', refreshSilently: async () => 'tok' },
    fetchImpl,
    storage,
  });
  const loaded = await adapter.loadAll();

  assert.equal(loaded.Cartoes.length, 1);
  assert.equal(loaded.Cartoes[0].nome, 'Nubank');

  const backfillValues = calls.find((c) => c.url.includes('values:batchUpdate'));
  assert.ok(backfillValues, 'Deve gravar linha de alerta nas abas legadas');
  const cartoesPatch = backfillValues.body.data.find((d) => d.range === 'Cartoes!A1');
  assert.deepEqual(cartoesPatch.values[0], [SHEET_ALERT_TEXT]);
  assert.deepEqual(cartoesPatch.values[1], SHEET_SCHEMAS.Cartoes);
  assert.equal(cartoesPatch.values[2][0], 'c1');

  const formatCall = calls.find((c) => c.url.includes(':batchUpdate') && !c.url.includes('values:batchUpdate'));
  assert.ok(formatCall, 'Deve formatar a linha de alerta nas abas atualizadas');
});
