import { test, expect } from 'vitest';
import {
  buildSheetValues,
  createGoogleSheetsAdapter,
  SHEET_ALERT_TEXT,
  validateSheetRow,
} from '../src/core/adapters/sheets-adapter.ts';
import { createDemoSeed, createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { createDataService } from '../src/core/data-service.ts';
import { SHEET_NAMES, SHEET_SCHEMAS } from '../src/core/schema.ts';

function makeJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

test('Zod validateSheetRow aceita linha válida e rejeita linha corrompida com motivo claro', () => {
  // Ordem real das 14 colunas: id, data, tipo, valor, descricao, forma_pagamento, cartao_id, grupo, categoria, status, recorrencia_id, parcela, conta_id, criado_em
  const validRow = [
    'l-1', '2026-04-10', 'saida', 120.5, 'Compras', 'pix_dinheiro', '',
    'Custo fixo', 'Mercado', 'realizado', '', '', '', '2026-04-10T12:00:00Z',
  ];
  const ok = validateSheetRow('Lancamentos', validRow);
  expect(ok.ok).toBe(true);
  if (ok.ok) {
    expect(ok.data.id).toBe('l-1');
    expect(ok.data.valor).toBe(120.5);
  }

  // Sem ID e tipo inválido
  const badRow = ['', 'data-errada', 'desconhecido', 'abc', '', 'Pix', '', 'Custo fixo', 'Mercado', 'realizado', '', '', '', ''];
  const bad = validateSheetRow('Lancamentos', badRow);
  expect(bad.ok).toBe(false);
  if (!bad.ok) {
    expect(bad.reason.length).toBeGreaterThan(0);
  }
});

test('SheetsAdapter coloca linha corrompida em quarentena, preserva válidas, não faz backfill e bloqueia escrita na aba afetada', async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const fakeFetch = async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({ url, method });

    if (url.includes('/values:batchGet')) {
      const valueRanges = SHEET_NAMES.map((name) => {
        if (name === 'Lancamentos') {
          return {
            values: [
              // Sem linha de alerta para testar também que o backfill é pulado quando há quarentena
              [...SHEET_SCHEMAS.Lancamentos],
              ['l-ok', '2026-04-10', 'saida', 85, 'Feira', 'pix_dinheiro', '', 'Custo fixo', 'Mercado', 'realizado', '', '', '', ''],
              ['', '2026-04-11', 'INVALIDO', 50, 'Corrompida', 'pix_dinheiro', '', 'Custo fixo', 'Mercado', 'realizado', '', '', '', ''],
            ],
          };
        }
        return {
          values: [[SHEET_ALERT_TEXT], [...SHEET_SCHEMAS[name]]],
        };
      });
      return makeJsonResponse({ valueRanges });
    }
    return makeJsonResponse({});
  };

  const storage = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };
  fakeStorage.setItem('financas_spreadsheet_id', 'sheet-123');

  const adapter = createGoogleSheetsAdapter({
    auth: {
      ensureToken: async () => 'fake-token',
      refreshSilently: async () => 'fake-token',
    },
    fetchImpl: fakeFetch,
    storage: fakeStorage,
  });

  const state = await adapter.loadAll();
  expect(state.Lancamentos).toHaveLength(1);
  expect(state.Lancamentos[0].id).toBe('l-ok');

  const warnings = adapter.getQuarantinedWarnings?.() || [];
  expect(warnings).toHaveLength(1);
  expect(warnings[0].sheet).toBe('Lancamentos');
  expect(warnings[0].rowIndex).toBe(3);

  // Não tentou sobrescrever a aba com backfill de alerta
  expect(calls.some((c) => c.url.includes('values:batchUpdate'))).toBe(false);

  // Bloqueia saveSheet na aba em quarentena para não perder o dado original do usuário
  await expect(adapter.saveSheet?.('Lancamentos', state.Lancamentos)).rejects.toThrow(/linhas inválidas/i);

  // Outras abas sem quarentena continuam podendo ser salvas normalmente
  await expect(adapter.saveSheet?.('Config', [])).resolves.toBeUndefined();
});

test('DataService.subscribe notifica ouvintes no load e nas mutações e respeita unsubscribe', async () => {
  const storage = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };

  const localAdapter = createLocalAdapter({ storage: fakeStorage });
  const data = createDataService(localAdapter, { cacheStorage: fakeStorage });

  let notifyCount = 0;
  const unsubscribe = data.subscribe(() => {
    notifyCount += 1;
  });

  const initialSnap = await data.getAllSnapshot();
  const initialLen = initialSnap.Lancamentos.length;
  expect(notifyCount).toBeGreaterThanOrEqual(1);
  const countAfterLoad = notifyCount;

  await data.saveLancamento({
    data: '2026-04-15',
    tipo: 'saida',
    grupo: 'Custo fixo',
    categoria: 'Mercado',
    descricao: 'Teste subscribe',
    valor: 42,
    forma_pagamento: 'pix_dinheiro',
    status: 'realizado',
  });

  expect(notifyCount).toBeGreaterThan(countAfterLoad);
  const snap = await data.getAllSnapshot();
  expect(snap.Lancamentos).toHaveLength(initialLen + 1);

  const countBeforeUnsub = notifyCount;
  unsubscribe();

  await data.saveLancamento({
    data: '2026-04-16',
    tipo: 'saida',
    grupo: 'Lazer',
    categoria: 'Café',
    descricao: 'Após unsubscribe',
    valor: 15,
    forma_pagamento: 'pix_dinheiro',
    status: 'realizado',
  });

  expect(notifyCount).toBe(countBeforeUnsub);
});

test('Regressão Critical #1: round-trip completo de todas as 12 abas (incluindo Config JSON/string) passa no Zod com zero quarentena', async () => {
  const seed = createDemoSeed();
  const fakeFetch = async (url: string) => {
    if (url.includes('/values:batchGet')) {
      const valueRanges = SHEET_NAMES.map((name) => ({
        values: buildSheetValues(name, seed[name]),
      }));
      return makeJsonResponse({ valueRanges });
    }
    return makeJsonResponse({});
  };

  const storage = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
  };
  fakeStorage.setItem('financas_spreadsheet_id', 'sheet-roundtrip');

  const adapter = createGoogleSheetsAdapter({
    auth: {
      ensureToken: async () => 'fake-token',
      refreshSilently: async () => 'fake-token',
    },
    fetchImpl: fakeFetch,
    storage: fakeStorage,
  });

  const loaded = await adapter.loadAll();
  expect(adapter.getQuarantinedWarnings?.() || []).toEqual([]);
  expect(loaded.Config.length).toBe(seed.Config.length);
  const pctRow = loaded.Config.find((r) => r.chave === 'porcentagens');
  expect(typeof pctRow?.valor).toBe('string');
  expect(JSON.parse(pctRow!.valor)['Custo fixo']).toBe(30);
  const moedaRow = loaded.Config.find((r) => r.chave === 'moeda');
  expect(moedaRow?.valor).toBe('BRL');

  // Config não deve estar em quarentena: salvar deve funcionar normalmente
  await expect(adapter.saveSheet?.('Config', loaded.Config)).resolves.toBeUndefined();
});
