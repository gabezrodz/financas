import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createDataService } from '../src/core/data-service.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('data service + local adapter executa CRUD de lançamentos, cartões, categorias e config', async () => {
  const storage = createMemoryStorage();
  const data = createDataService(createLocalAdapter({ storage, seedDemo: false }), { cacheStorage: storage });

  const cartao = await data.saveCartao({ nome: 'Nubank', cor: '#8A05BE', dia_fechamento: 25, ativo: true });
  assert.equal((await data.listCartoes()).length, 1);

  const saved = await data.saveLancamento({
    data: '2026-11-27', tipo: 'saida', valor: '86,00', descricao: 'iFood',
    forma_pagamento: 'cartao', cartao_id: cartao.id, grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  });
  assert.equal((await data.listLancamentos('2026-11')).length, 1);

  await data.deleteLancamento(saved.id);
  assert.equal((await data.listLancamentos('2026-11')).length, 0);

  await assert.rejects(() => data.saveConfig({ porcentagens: { 'Custo fixo': 90 } }));
});

test('gerarPrevistos é idempotente e exclusão de previsto recorrente grava dispensado', async () => {
  const storage = createMemoryStorage();
  const data = createDataService(createLocalAdapter({ storage, seedDemo: false }), { cacheStorage: storage });

  await data.saveRecorrente({
    descricao: 'Aluguel', tipo: 'saida', valor_estimado: 1600, valor_variavel: false,
    forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Aluguel',
    dia_vencimento: 5, modalidade: 'permanente', data_inicio: '2026-11-05', ativa: true,
  });

  const criados1 = await data.gerarPrevistos('2026-12');
  assert.equal(criados1.length, 1);
  const criados2 = await data.gerarPrevistos('2026-12');
  assert.equal(criados2.length, 0);

  await data.deleteLancamento(criados1[0].id);
  assert.equal((await data.listLancamentos('2026-12')).length, 0);

  // Reabrir dezembro não recria o dispensado
  const criados3 = await data.gerarPrevistos('2026-12');
  assert.equal(criados3.length, 0);
  assert.equal((await data.listLancamentos('2026-12')).length, 0);
});

test('cache local permite leitura offline quando adapter falha na rede', async () => {
  const cacheStorage = createMemoryStorage();
  let failNetwork = false;
  const inner = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: true });
  const flakyAdapter = {
    mode: 'sheets',
    async loadAll() {
      if (failNetwork) throw new Error('NetworkError');
      return inner.loadAll();
    },
    async saveAll(state) {
      if (failNetwork) throw new Error('NetworkError');
      return inner.saveAll(state);
    },
  };

  const data = createDataService(flakyAdapter, { cacheStorage });
  const onlineList = await data.listLancamentos('2026-11');
  assert.ok(onlineList.length > 0);

  failNetwork = true;
  // Simula reabrir a PWA sem internet lendo o último snapshot do cache local
  const offlineData = createDataService(flakyAdapter, { cacheStorage });
  const offlineList = await offlineData.listLancamentos('2026-11');
  assert.equal(offlineList.length, onlineList.length);
  assert.equal(offlineData.isOfflineReadOnly(), true);
});
