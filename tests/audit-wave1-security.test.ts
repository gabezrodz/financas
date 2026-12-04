import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createDataService } from '../src/core/data-service.ts';
import { createEmptyState } from '../src/core/adapters/local-adapter.ts';
import {
  buildSheetValues,
  createGoogleSheetsAdapter,
  rowToObject,
  validateSheetRow,
} from '../src/core/adapters/sheets-adapter.ts';
import { AuthExpiredError, createGoogleAuth } from '../src/core/auth.ts';
import { SHEET_NAMES, type AppState, type SheetName } from '../src/core/schema.ts';
import type { StorageAdapter } from '../src/core/ports/storage-adapter.ts';

function makeMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

function makeJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe('Onda 1 — Segurança, Perda de Dados e Integridade (itens 1–5)', () => {
  test('Item 1: offlineReadOnly bloqueia gravações até o refresh online recuperar', async () => {
    const cacheStorage = makeMemoryStorage();
    const cachedState = createEmptyState();
    cacheStorage.setItem(
      'financas_app_cache_sheets_v1',
      JSON.stringify({ snapshot: cachedState, savedAt: '2026-12-01T00:00:00Z' })
    );

    let failLoad = true;
    let saveCalls = 0;
    const adapter: StorageAdapter = {
      mode: 'sheets',
      async loadAll() {
        if (failLoad) throw new Error('Network offline');
        return createEmptyState();
      },
      async saveAll() {
        saveCalls += 1;
      },
      async saveSheet() {
        saveCalls += 1;
      },
    };

    const data = createDataService(adapter, { cacheStorage });
    await data.getAllSnapshot();
    expect(data.isOfflineReadOnly()).toBe(true);

    await expect(
      data.saveLancamento({
        data: '2026-12-04',
        tipo: 'saida',
        valor: 50,
        descricao: 'Bloqueado offline',
        forma_pagamento: 'pix_dinheiro',
        grupo: 'Lazer',
        categoria: 'iFood',
        status: 'realizado',
      })
    ).rejects.toThrow(/somente leitura/i);
    expect(saveCalls).toBe(0);

    // Após voltar online e atualizar, grava normalmente
    failLoad = false;
    await data.refresh();
    expect(data.isOfflineReadOnly()).toBe(false);
    await data.saveLancamento({
      data: '2026-12-04',
      tipo: 'saida',
      valor: 50,
      descricao: 'Salvo online',
      forma_pagamento: 'pix_dinheiro',
      grupo: 'Lazer',
      categoria: 'iFood',
      status: 'realizado',
    });
    expect(saveCalls).toBe(1);
  });

  test('Item 2: fila sequencial impede que escritas concorrentes sobrescrevam uma à outra', async () => {
    const remote: AppState = createEmptyState();
    remote.Recorrentes = [
      {
        id: 'rec-1',
        descricao: 'Aluguel',
        tipo: 'saida',
        valor_estimado: 1400,
        valor_variavel: false,
        forma_pagamento: 'pix_dinheiro',
        cartao_id: '',
        grupo: 'Custo fixo',
        categoria: 'Aluguel',
        dia_vencimento: 5,
        modalidade: 'permanente',
        total_parcelas: null,
        parcela_inicial: 1,
        data_inicio: '2026-11-05',
        data_fim: '',
        ativa: true,
      },
    ];

    const adapter: StorageAdapter = {
      mode: 'sheets',
      async loadAll() {
        return structuredClone(remote);
      },
      async saveAll(next) {
        Object.assign(remote, structuredClone(next));
      },
      async saveSheet(sheetName, rows) {
        await new Promise((r) => setTimeout(r, 25));
        (remote as unknown as Record<string, unknown>)[sheetName] = structuredClone(rows);
      },
    };

    const data = createDataService(adapter, { cacheStorage: makeMemoryStorage() });
    await data.getAllSnapshot();

    // Dispara gerarPrevistos e saveLancamento exatamente em paralelo
    await Promise.all([
      data.gerarPrevistos('2026-12'),
      data.saveLancamento({
        data: '2026-12-04',
        tipo: 'saida',
        valor: 99,
        descricao: 'Mercado concorrente',
        forma_pagamento: 'pix_dinheiro',
        grupo: 'Custo fixo',
        categoria: 'Mercado',
        status: 'realizado',
      }),
    ]);

    expect(remote.Lancamentos).toHaveLength(2);
    expect(remote.Lancamentos.some((l) => l.descricao === 'Aluguel')).toBe(true);
    expect(remote.Lancamentos.some((l) => l.descricao === 'Mercado concorrente')).toBe(true);
  });

  test('Item 3: parseSheetNumber rejeita lixo (aciona quarentena) e interpreta milhares PT-BR corretamente', () => {
    const corruptedNum = [
      'l-1', '2026-12-04', 'saida', '#REF!', 'Bug', 'pix_dinheiro', '',
      'Custo fixo', 'Mercado', 'realizado', '', '', '', '2026-12-04T12:00:00Z',
    ];
    expect(validateSheetRow('Lancamentos', corruptedNum).ok).toBe(false);

    const corruptedText = [
      'l-2', '2026-12-04', 'saida', '100o', 'Bug', 'pix_dinheiro', '',
      'Custo fixo', 'Mercado', 'realizado', '', '', '', '2026-12-04T12:00:00Z',
    ];
    expect(validateSheetRow('Lancamentos', corruptedText).ok).toBe(false);

    // Milhar PT-BR "1.500" deve virar 1500 (nunca 1.5!)
    const ptBrThousand = [
      'l-3', '2026-12-04', 'saida', '1.500', 'Aluguel', 'pix_dinheiro', '',
      'Custo fixo', 'Aluguel', 'realizado', '', '', '', '2026-12-04T12:00:00Z',
    ];
    const okThousand = validateSheetRow('Lancamentos', ptBrThousand);
    expect(okThousand.ok).toBe(true);
    if (okThousand.ok) expect(okThousand.data.valor).toBe(1500);

    const ptBrFull = rowToObject('Lancamentos', [
      'l-4', '2026-12-04', 'saida', '1.500,75', 'Aluguel', 'pix_dinheiro', '',
      'Custo fixo', 'Aluguel', 'realizado', '', '', '', '',
    ]);
    expect(ptBrFull.valor).toBe(1500.75);

    // Booleano inválido ("sim") aciona quarentena em vez de virar false silenciosamente
    const badBool = validateSheetRow('Cartoes', ['c-1', 'Nubank', '#820AD1', 25, 'sim']);
    expect(badBool.ok).toBe(false);
  });

  test('Item 4: saveSheet limpa linhas excedentes no mesmo PUT atômico e multi-aba bloqueia se a 2ª aba estiver em quarentena', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const base = createEmptyState();
    base.Lancamentos = [
      {
        id: 'l-1', data: '2026-12-01', tipo: 'saida', valor: 50, descricao: 'A',
        forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Lazer', categoria: 'iFood',
        status: 'realizado', recorrencia_id: '', parcela: '', conta_id: '', criado_em: '',
      },
      {
        id: 'l-2', data: '2026-12-02', tipo: 'saida', valor: 60, descricao: 'B',
        forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Lazer', categoria: 'iFood',
        status: 'realizado', recorrencia_id: '', parcela: '', conta_id: '', criado_em: '',
      },
    ];

    const storage = makeMemoryStorage();
    storage.setItem('financas_spreadsheet_id', 'sheet-atomic');

    const adapter = createGoogleSheetsAdapter({
      auth: { ensureToken: async () => 'tok', refreshSilently: async () => 'tok' },
      storage,
      fetchImpl: async (url, init) => {
        const method = init?.method || 'GET';
        calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url.includes('/values:batchGet')) {
          return makeJsonResponse({
            valueRanges: SHEET_NAMES.map((name) => ({ values: buildSheetValues(name, base[name]) })),
          });
        }
        return makeJsonResponse({});
      },
    });

    await adapter.loadAll();
    calls.length = 0;

    // Reduz de 2 para 1 linha -> 1 único PUT com 1 linha vazia no final, ZERO chamada :clear
    await adapter.saveSheet!('Lancamentos', [base.Lancamentos[0]]);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('PUT');
    expect(calls.some((c) => c.url.includes(':clear'))).toBe(false);
    const sentValues = (calls[0].body as { values: unknown[][] }).values;
    expect(sentValues).toHaveLength(4); // alerta + header + 1 item + 1 linha vazia limpando a antiga linha 4
    expect(sentValues[3].every((cell) => cell === '')).toBe(true);

    // Pre-flight multi-aba: se Lancamentos está em quarentena, deleteRecorrente não toca em Recorrentes
    let savedSheets: SheetName[] = [];
    const quarantinedAdapter: StorageAdapter = {
      mode: 'sheets',
      isSheetQuarantined: (name) => name === 'Lancamentos',
      async loadAll() {
        const s = createEmptyState();
        s.Recorrentes = [
          {
            id: 'r-1', descricao: 'Net', tipo: 'saida', valor_estimado: 100, valor_variavel: false,
            forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Internet',
            dia_vencimento: 5, modalidade: 'permanente', total_parcelas: null, parcela_inicial: 1,
            data_inicio: '2026-11-05', data_fim: '', ativa: true,
          },
        ];
        s.Lancamentos = [
          {
            id: 'l-p1', data: '2026-12-05', tipo: 'saida', valor: 100, descricao: 'Net',
            forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Internet',
            status: 'previsto', recorrencia_id: 'r-1', parcela: '', conta_id: '', criado_em: '',
          },
        ];
        return s;
      },
      async saveAll() {},
      async saveSheet(name) {
        savedSheets.push(name);
      },
    };

    const dataQ = createDataService(quarantinedAdapter, { cacheStorage: makeMemoryStorage() });
    await expect(dataQ.deleteRecorrente('r-1')).rejects.toThrow(/linhas inválidas/i);
    expect(savedSheets).toEqual([]);
  });

  test('Item 5: auth deduplica refreshSilently, aplica timeout, sheets recupera 404 e index.html define CSP', async () => {
    // 5a) Singleflight em refreshSilently
    let factoryCalls = 0;
    const auth = createGoogleAuth({
      clientId: 'client-1',
      storage: makeMemoryStorage(),
      tokenClientFactory: (cfg) => {
        factoryCalls += 1;
        return {
          requestAccessToken: () => {
            setTimeout(() => cfg.callback({ access_token: 'tok-shared', expires_in: 3600 }), 15);
          },
        };
      },
    });

    const [t1, t2] = await Promise.all([auth.refreshSilently(), auth.refreshSilently()]);
    expect(t1).toBe('tok-shared');
    expect(t2).toBe('tok-shared');
    expect(factoryCalls).toBe(1);

    // 5b) Timeout evita promise pendurada
    const hangingAuth = createGoogleAuth({
      clientId: 'client-2',
      storage: makeMemoryStorage(),
      timeoutMs: 30,
      tokenClientFactory: () => ({
        requestAccessToken: () => {
          // nunca chama callback nem error_callback
        },
      }),
    });
    await expect(hangingAuth.signIn()).rejects.toBeInstanceOf(AuthExpiredError);

    // 5c) Recuperação automática de 404 em spreadsheetId obsoleto
    const storage = makeMemoryStorage();
    storage.setItem('financas_spreadsheet_id', 'sheet-deleted');
    const adapter = createGoogleSheetsAdapter({
      auth: { ensureToken: async () => 'tok', refreshSilently: async () => 'tok' },
      storage,
      fetchImpl: async (url) => {
        if (url.includes('sheet-deleted')) {
          return makeJsonResponse({ error: { message: 'Not Found' } }, 404);
        }
        if (url.includes('drive/v3/files')) {
          return makeJsonResponse({ files: [{ id: 'sheet-recovered', name: 'Financas App - Backend' }] });
        }
        if (url.includes('sheet-recovered') && url.includes('/values:batchGet')) {
          const empty = createEmptyState();
          return makeJsonResponse({
            valueRanges: SHEET_NAMES.map((name) => ({ values: buildSheetValues(name, empty[name]) })),
          });
        }
        return makeJsonResponse({});
      },
    });

    await adapter.loadAll();
    expect(adapter.getSpreadsheetId?.()).toBe('sheet-recovered');
    expect(storage.getItem('financas_spreadsheet_id')).toBe('sheet-recovered');

    // 5d) index.html contém CSP
    const html = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'index.html'), 'utf8');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain("object-src 'none'");
  });
});
