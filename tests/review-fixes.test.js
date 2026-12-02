import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDataService } from '../src/core/data-service.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createGoogleAuth, AuthExpiredError } from '../src/core/auth.ts';
import { createGoogleSheetsAdapter, rowToObject, GoogleApiError } from '../src/core/adapters/sheets-adapter.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Critical #1: rowToObject e loadAll lidam com decimais pt-BR e UNFORMATTED_VALUE', async () => {
  const obj = rowToObject('Lancamentos', [
    'l1', '2026-11-27', 'saida', '1.234,56', 'Mercado', 'pix_dinheiro', '', 'Custo fixo', 'Mercado', 'realizado', '', '', '', '',
  ]);
  assert.equal(obj.valor, 1234.56);

  const rec = rowToObject('Recorrentes', [
    'r1', 'Luz', 'saida', '86,5', 1, 'pix_dinheiro', '', 'Custo fixo', 'Luz', '12', 'permanente', '', '1', '2026-11-12', '', 'true',
  ]);
  assert.equal(rec.valor_estimado, 86.5);
  assert.equal(rec.valor_variavel, true);

  let batchUrl = '';
  const storage = createMemoryStorage();
  storage.setItem('financas_spreadsheet_id', 's1');
  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 't1', refreshSilently: async () => 't2' },
    fetchImpl: async (url) => {
      batchUrl = url;
      return { ok: true, status: 200, json: async () => ({ valueRanges: [] }) };
    },
    storage,
  });
  await adapter.loadAll();
  assert.match(batchUrl, /valueRenderOption=UNFORMATTED_VALUE/);
  assert.doesNotMatch(batchUrl, /A1%3AZ5000/);
});

test('Critical #2: saveSheet grava via PUT antes de limpar linhas excedentes', async () => {
  const ops = [];
  const storage = createMemoryStorage();
  storage.setItem('financas_spreadsheet_id', 's1');
  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 't1', refreshSilently: async () => 't2' },
    fetchImpl: async (url, init = {}) => {
      ops.push(`${init.method || 'GET'} ${url}`);
      return { ok: true, status: 200, json: async () => ({}) };
    },
    storage,
  });
  await adapter.saveSheet('Cartoes', [{ id: 'c1', nome: 'Nubank', cor: '#8A05BE', dia_fechamento: 25, ativo: true }]);
  assert.equal(ops.length, 2);
  assert.match(ops[0], /^PUT /);
  assert.match(ops[1], /^POST .*:clear$/);
  assert.match(ops[1], /A4%3AZ/);
});

test('Critical #3 & #4: leitura cai para cache em AuthExpiredError e escrita falhada não suja estado em memória', async () => {
  const cacheStorage = createMemoryStorage();
  const inner = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: true });
  let expired = false;
  const adapter = {
    mode: 'sheets',
    async loadAll() {
      if (expired) throw new AuthExpiredError();
      return inner.loadAll();
    },
    async saveSheet(name, rows) {
      if (expired) throw new AuthExpiredError();
      return inner.saveSheet(name, rows);
    },
  };

  const svc1 = createDataService(adapter, { cacheStorage });
  const before = await svc1.listLancamentos('2026-11');
  assert.ok(before.length > 0);

  // Falha de escrita não pode deixar item novo sujando estado em memória
  expired = true;
  await assert.rejects(() => svc1.saveLancamento({
    data: '2026-11-29', tipo: 'saida', valor: 50, descricao: 'Nao salvo',
    forma_pagamento: 'pix_dinheiro', grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  }), AuthExpiredError);
  const afterFailedWrite = await svc1.listLancamentos('2026-11');
  assert.equal(afterFailedWrite.length, before.length);

  // Reabrindo app com token expirado: lê do cache em vez de falhar com tela em branco
  const svc2 = createDataService(adapter, { cacheStorage });
  const cached = await svc2.listLancamentos('2026-11');
  assert.equal(cached.length, before.length);
  assert.equal(svc2.isOfflineReadOnly(), true);
});

test('Critical #3b: refreshSilently falhado limpa accessToken para signedIn virar false', async () => {
  const storage = createMemoryStorage();
  storage.setItem('financas_google_token_v1', JSON.stringify({ accessToken: 'revoked', expiresAt: Date.now() + 600_000 }));
  const auth = createGoogleAuth({
    clientId: '123.apps.googleusercontent.com',
    storage,
    tokenClientFactory: ({ error_callback }) => ({
      requestAccessToken: () => error_callback(),
    }),
  });
  assert.equal(auth.getState().signedIn, true);
  await assert.rejects(() => auth.refreshSilently(), AuthExpiredError);
  assert.equal(auth.getState().signedIn, false);
});

test('Critical #5: chamadas concorrentes a ensureSpreadsheet não criam duas planilhas', async () => {
  let createCalls = 0;
  const storage = createMemoryStorage();
  const adapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 't1', refreshSilently: async () => 't2' },
    fetchImpl: async (url, init = {}) => {
      await new Promise((r) => setTimeout(r, 15));
      if (url.includes('drive/v3/files')) return { ok: true, status: 200, json: async () => ({ files: [] }) };
      if (url.endsWith('/v4/spreadsheets') && init.method === 'POST') {
        createCalls += 1;
        return { ok: true, status: 200, json: async () => ({ spreadsheetId: `sheet-${createCalls}` }) };
      }
      if (url.includes('values:batchUpdate')) return { ok: true, status: 200, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ valueRanges: [] }) };
    },
    storage,
  });
  const [id1, id2] = await Promise.all([adapter.ensureSpreadsheet(), adapter.ensureSpreadsheet()]);
  assert.equal(id1, id2);
  assert.equal(createCalls, 1);
});

test('Important #4 & #7: saveSaldo, saveConta e saveOrcamento validam entradas rigorosamente', async () => {
  const data = createDataService(createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false }), { cacheStorage: createMemoryStorage() });
  const ct = await data.saveConta({ nome: 'Nu', tipo: 'conta_corrente', saldo_inicial: '100,50' });
  assert.equal(ct.saldo_inicial, 100.5);
  await assert.rejects(() => data.saveConta({ nome: 'Bad', saldo_inicial: '-50' }));
  await assert.rejects(() => data.saveSaldo({ conta_id: ct.id, data: '2026-11-30', saldo: -10 }));
  await assert.rejects(() => data.saveSaldo({ conta_id: ct.id, data: '2026-11-30', saldo: NaN }));
  await assert.rejects(() => data.saveOrcamento({ mes: '2026-12', escopo: 'categoria', nome: '   ', valor_teto: 100 }));
  await assert.rejects(() => data.saveOrcamento({ mes: 'invalido', escopo: 'grupo', nome: 'Lazer', valor_teto: 100 }));
});

test('Regressão 403: erro HTTP 403 na Sheets API não cai para cache demo local e propaga GoogleApiError', async () => {
  const sharedStorage = createMemoryStorage();
  // Primeiro usa modo local (demo) gravando cache local
  const localSvc = createDataService(createLocalAdapter({ storage: createMemoryStorage(), seedDemo: true }), {
    cacheStorage: sharedStorage,
  });
  await localSvc.getAllSnapshot();

  // Agora em modo sheets com erro 403 (API desativada no Google Cloud)
  const sheetsAdapter = createGoogleSheetsAdapter({
    auth: { ensureToken: async () => 'tok-1', refreshSilently: async () => 'tok-2' },
    fetchImpl: async (url) => {
      if (url.includes('drive/v3/files')) return { ok: true, status: 200, json: async () => ({ files: [] }) };
      return {
        ok: false,
        status: 403,
        text: async () => JSON.stringify({
          error: {
            code: 403,
            message: 'Google Sheets API has not been used in project 144009165644 before or it is disabled.',
            status: 'PERMISSION_DENIED',
          },
        }),
      };
    },
    storage: createMemoryStorage(),
  });

  const sheetsSvc = createDataService(sheetsAdapter, { cacheStorage: sharedStorage });
  await assert.rejects(
    () => sheetsSvc.getAllSnapshot(),
    (err) => err instanceof GoogleApiError && err.status === 403 && /Google Sheets API/i.test(err.message)
  );
  assert.equal(sheetsSvc.isOfflineReadOnly(), false);
});

test('Regressão cache: modo sheets nunca lê cache gravado pelo modo local mesmo em falha de rede', async () => {
  const sharedStorage = createMemoryStorage();
  const localSvc = createDataService(createLocalAdapter({ storage: createMemoryStorage(), seedDemo: true }), {
    cacheStorage: sharedStorage,
  });
  await localSvc.getAllSnapshot();

  const failingSheets = {
    mode: 'sheets',
    async loadAll() {
      throw new TypeError('Failed to fetch');
    },
  };
  const sheetsSvc = createDataService(failingSheets, { cacheStorage: sharedStorage });
  await assert.rejects(() => sheetsSvc.getAllSnapshot(), TypeError);
});
