import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  resolveStartupScreen,
  WELCOME_COPY,
  RECONNECT_SYNC_MESSAGE,
  TEST_MODE_BANNER_TEXT,
  discardTestModeStorage,
} from '../src/features/welcome/welcome-domain.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('F1: sem sessão nem modo salvo abre tela de boas-vindas com copy normativa', () => {
  assert.equal(resolveStartupScreen({ savedMode: null, signedIn: false }), 'welcome');
  assert.equal(resolveStartupScreen({ savedMode: '', signedIn: false }), 'welcome');
  assert.match(WELCOME_COPY, /Boas-vindas! Organize suas finanças mês a mês/i);
  assert.match(TEST_MODE_BANNER_TEXT, /Modo de teste: dados só neste aparelho/i);
});

test('F1: modo de teste salvo entra direto no app usando LocalAdapter', () => {
  assert.equal(resolveStartupScreen({ savedMode: 'local', signedIn: false }), 'app');
  assert.equal(resolveStartupScreen({ savedMode: 'test', signedIn: false }), 'app');
});

test('Review Focus #2: usuário Google recorrente (token expirado ou offline) abre app com cache e banner explicando sincronização', () => {
  assert.equal(resolveStartupScreen({ savedMode: 'sheets', signedIn: false }), 'app');
  assert.equal(resolveStartupScreen({ savedMode: 'sheets', signedIn: true }), 'app');
  assert.match(RECONNECT_SYNC_MESSAGE, /sincronizar/i);
});

test('F1: ao sair do modo de teste para conta Google, dados de teste locais são descartados', async () => {
  const storage = createMemoryStorage();
  const local = createLocalAdapter({ storage, seedDemo: true });
  await local.loadAll();
  storage.setItem('financas_app_cache_local_v1', '{"snapshot":{}}');
  storage.setItem('financas_app_cache_v1', '{"snapshot":{}}');

  discardTestModeStorage({ localAdapter: local, storage });

  assert.equal(storage.getItem('financas_app_local_db_v1'), null);
  assert.equal(storage.getItem('financas_app_cache_local_v1'), null);
  assert.equal(storage.getItem('financas_app_cache_v1'), null);
});
