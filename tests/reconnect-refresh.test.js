import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDataService } from '../src/core/data-service.ts';
import { AuthExpiredError } from '../src/core/auth.ts';
import { reconnectGoogleSession } from '../src/core/reconnect.ts';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Item 1: reconnectGoogleSession aguarda signIn -> refresh -> render e limpa banner/offline imediatamente', async () => {
  const storage = makeMemoryStorage();
  storage.setItem('financas_app_mode_v1', 'sheets');

  let online = false;
  let loadCalls = 0;
  const adapter = {
    mode: 'sheets',
    async loadAll() {
      loadCalls += 1;
      if (!online) throw new AuthExpiredError();
      return {
        Lancamentos: [{ id: 'live-1', data: '2026-12-01', tipo: 'entrada', valor: 9999, descricao: 'Salário ao vivo', status: 'realizado' }],
      };
    },
    async saveAll() {},
  };

  // Prepara cache offline anterior para simular usuário recorrente com sessão expirada
  storage.setItem('financas_app_cache_sheets_v1', JSON.stringify({
    snapshot: { Lancamentos: [{ id: 'old-1', data: '2026-11-01', tipo: 'entrada', valor: 100, descricao: 'Antigo', status: 'realizado' }] },
    savedAt: '2026-11-01T10:00:00.000Z',
  }));

  const data = createDataService(adapter, { cacheStorage: storage });
  const before = await data.getAllSnapshot();
  assert.equal(before.Lancamentos[0].id, 'old-1');
  assert.equal(data.isOfflineReadOnly(), true);
  assert.equal(data.isAuthRequired(), true);

  const steps = [];
  let banner = 'Reconecte com o Google para sincronizar.';
  let renderedLancs = null;

  await reconnectGoogleSession({
    signIn: async () => {
      steps.push('signIn');
      online = true;
    },
    storage,
    modeKey: 'financas_app_mode_v1',
    discardTestMode: () => steps.push('discardTest'),
    selectAdapter: () => steps.push('selectAdapter'),
    getData: () => data,
    clearBanner: () => {
      banner = null;
      steps.push('clearBanner');
    },
    render: async () => {
      steps.push('render');
      const snap = await data.getAllSnapshot();
      renderedLancs = snap.Lancamentos;
    },
  });

  assert.deepEqual(steps, ['signIn', 'selectAdapter', 'clearBanner', 'render']);
  assert.equal(loadCalls, 2);
  assert.equal(banner, null);
  assert.equal(data.isOfflineReadOnly(), false);
  assert.equal(data.isAuthRequired(), false);
  assert.equal(renderedLancs[0].id, 'live-1');
});

test('Item 1: reconnectGoogleSession saindo do modo teste descarta dados demo antes de sincronizar e renderizar', async () => {
  const storage = makeMemoryStorage();
  storage.setItem('financas_app_mode_v1', 'test');
  const calls = [];
  const fakeData = {
    isOfflineReadOnly: () => false,
    isAuthRequired: () => false,
    refresh: async () => { calls.push('refresh'); },
  };

  await reconnectGoogleSession({
    signIn: async () => { calls.push('signIn'); },
    storage,
    modeKey: 'financas_app_mode_v1',
    discardTestMode: () => calls.push('discardTest'),
    selectAdapter: () => calls.push('selectAdapter'),
    getData: () => fakeData,
    clearBanner: () => calls.push('clearBanner'),
    render: async () => { calls.push('render'); },
  });

  assert.equal(storage.getItem('financas_app_mode_v1'), 'sheets');
  assert.deepEqual(calls, ['signIn', 'discardTest', 'selectAdapter', 'refresh', 'clearBanner', 'render']);
});

test('Item 1: se refresh continuar offline ou falhar após signIn, propaga erro em vez de engolir silenciosamente', async () => {
  const storage = makeMemoryStorage();
  storage.setItem('financas_app_mode_v1', 'sheets');
  const fakeData = {
    isOfflineReadOnly: () => true,
    isAuthRequired: () => false,
    refresh: async () => {},
  };

  await assert.rejects(
    () => reconnectGoogleSession({
      signIn: async () => {},
      storage,
      modeKey: 'financas_app_mode_v1',
      discardTestMode: () => {},
      selectAdapter: () => {},
      getData: () => fakeData,
      clearBanner: () => {},
      render: async () => {},
    }),
    /não foi possível sincronizar/i
  );
});
