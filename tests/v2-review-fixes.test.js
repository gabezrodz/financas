import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createGoogleAuth, AuthExpiredError } from '../src/core/auth.ts';
import { createDataService } from '../src/core/data-service.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { migrarEstadoV1ParaV2 } from '../src/core/migrations.ts';
import { RESERVA_NOME } from '../src/core/schema.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Review Critical #1a: clearToken em auth.js não dispara notify() quando já estava desconectado (evita loop infinito)', async () => {
  let notifications = 0;
  const auth = createGoogleAuth({
    clientId: '123.apps.googleusercontent.com',
    storage: createMemoryStorage(),
    tokenClientFactory: ({ error_callback }) => ({
      requestAccessToken: () => error_callback(),
    }),
  });
  auth.onStateChange(() => { notifications += 1; });

  await assert.rejects(() => auth.ensureToken(), AuthExpiredError);
  await assert.rejects(() => auth.ensureToken(), AuthExpiredError);
  assert.equal(notifications, 0, 'Não deve notificar listeners quando token já era null');
});

test('Review Critical #1b: data-service em offlineReadOnly não refaz loadAll a cada leitura do mesmo render', async () => {
  const cacheStorage = createMemoryStorage();
  const inner = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: true });
  let loadCalls = 0;
  let offline = false;
  const adapter = {
    mode: 'sheets',
    async loadAll() {
      loadCalls += 1;
      if (offline) throw new AuthExpiredError();
      return inner.loadAll();
    },
  };
  const svc1 = createDataService(adapter, { cacheStorage });
  await svc1.getAllSnapshot();

  // Simula reabertura com token expirado: 1ª leitura cai no cache; leituras seguintes usam cache sem re-chamar loadAll
  offline = true;
  loadCalls = 0;
  const svc2 = createDataService(adapter, { cacheStorage });
  await svc2.gerarPrevistos('2026-11');
  await svc2.getAllSnapshot();
  await svc2.listLancamentos('2026-11');
  assert.equal(svc2.isOfflineReadOnly(), true);
  assert.equal(loadCalls, 1, 'Deve tentar adapter.loadAll apenas 1 vez até refresh() explícito');
});

test('Review Critical #2: handleAuthAction só faz logout se signedIn === true (não limpa cache em token expirado)', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/app/AppProvider.tsx'), 'utf8');
  assert.doesNotMatch(
    appSrc,
    /if\s*\(\s*auth\.getState\(\)\.signedIn\s*\|\|\s*localStorage\.getItem\(MODE_KEY\)\s*===\s*'sheets'\s*\)/,
    'handleAuthAction não deve deslogar nem limpar cache quando signedIn for false'
  );
  const shellSrc = fs.readFileSync(path.join(ROOT, 'src/shared/components/AppShell.tsx'), 'utf8');
  assert.match(shellSrc, /Reconectar Google/, 'Sidebar deve mostrar "Reconectar Google" em modo sheets expirado');
});

test('Review Important #4: migrarEstadoV1ParaV2 reativa Reserva de emergência desativada na v1 (ativa: true)', () => {
  const estadoV1 = {
    Categorias: [
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, ordem: 1, ativa: false },
    ],
    Metas: [
      { id: 'm-res', nome: RESERVA_NOME, valor_alvo: 25000, prazo: '', valor_atual: 4000, ativa: false },
    ],
    Config: [],
  };
  const { state } = migrarEstadoV1ParaV2(estadoV1);
  const cat = state.Categorias.find((c) => c.categoria === RESERVA_NOME);
  const meta = state.Metas.find((m) => m.nome === RESERVA_NOME);
  assert.equal(cat.obrigatoria, true);
  assert.equal(cat.ativa, true, 'Categoria obrigatória não pode ficar presa como ativa=false');
  assert.equal(meta.obrigatoria, true);
  assert.equal(meta.ativa, true, 'Meta obrigatória não pode ficar presa como ativa=false');
  assert.equal(meta.valor_alvo, 25000);
});

test('Review Important #1, #2, #3, #5 e #6: regressões de UI mobile/lote/liberdade/reset de estado', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
  assert.doesNotMatch(css, /\.lote-sticky-model\s*\{[^}]*position:\s*sticky/, 'Card modelo gigante do lote não deve ser sticky no mobile');

  const loteSrc = fs.readFileSync(path.join(ROOT, 'src/features/lancamentos/LoteView.tsx'), 'utf8');
  assert.match(loteSrc, /Selecione\.\.\./, 'Select de categoria/cartão vazio não deve fingir seleção');
  assert.match(loteSrc, /aplicarModeloLote/, 'Alterar linha-modelo deve propagar para linhas não sobrescritas');

  const libSrc = fs.readFileSync(path.join(ROOT, 'src/features/liberdade/LiberdadeView.tsx'), 'utf8');
  assert.match(libSrc, /data-tooltip=/, 'Liberdade financeira deve usar tooltips padrão do sistema sem listeners manuais em document');
  assert.doesNotMatch(libSrc, /document\.addEventListener/, 'Liberdade financeira não deve registrar listeners globais em document');

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'src/features/config/ConfigView.tsx'), 'utf8');
  assert.doesNotMatch(cfgSrc, /grid-template-columns:1fr auto auto auto/, 'Form inline de edição de cartão deve quebrar linha em 320-360px');

  const patSrc = fs.readFileSync(path.join(ROOT, 'src/features/patrimonio/PatrimonioView.tsx'), 'utf8');
  assert.doesNotMatch(patSrc, /grid-template-columns:1fr 1fr auto/, 'Form inline de saldo deve quebrar linha em 320-360px');

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/app/AppProvider.tsx'), 'utf8');
  assert.match(appSrc, /resetViewUIState/, 'Trocar adaptador deve limpar rascunhos/estado de UI do modo anterior');
});
