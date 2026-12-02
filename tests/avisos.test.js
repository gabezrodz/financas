import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildAvisoKey, calcularAvisosDoDia } from '../src/features/dashboard/avisos-domain.ts';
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

test('F4: calcularAvisosDoDia ordena conquistas -> atrasados (mais antigo primeiro) -> hoje -> confirmados hoje', () => {
  const res = calcularAvisosDoDia({
    hojeISO: '2026-12-15',
    conquistas: [
      { id: 'c1', tipo: 'marco', ref: '10000', valor: 10000, atingido_em: '2026-12-15T10:00:00Z', visto: false },
      { id: 'c2', tipo: 'marco', ref: '1000', valor: 1000, atingido_em: '2026-11-01T10:00:00Z', visto: true },
    ],
    lancamentos: [
      { id: 'l-hoje', data: '2026-12-15', tipo: 'saida', valor: 1600, descricao: 'Aluguel', status: 'previsto' },
      { id: 'l-atr2', data: '2026-12-12', tipo: 'saida', valor: 180, descricao: 'Luz', status: 'previsto' },
      { id: 'l-atr1', data: '2026-12-10', tipo: 'saida', valor: 120, descricao: 'Internet', status: 'previsto' },
      { id: 'l-conf', data: '2026-12-15', tipo: 'saida', valor: 90, descricao: 'Gás', status: 'realizado' },
      { id: 'l-fut', data: '2026-12-20', tipo: 'saida', valor: 500, descricao: 'Presente', status: 'previsto' },
    ],
    avisos: [
      { id: 'a1', tipo: 'confirmado_hoje', ref_id: 'l-conf', chave: buildAvisoKey('l-conf', '2026-12-15'), dispensado_em: '' },
    ],
  });

  assert.deepEqual(
    res.itens.map((i) => `${i.tipo}:${i.ref_id}`),
    ['conquista:c1', 'atrasado:l-atr1', 'atrasado:l-atr2', 'hoje:l-hoje', 'confirmado_hoje:l-conf']
  );
  assert.equal(res.resumoMes.restantesValor, 2400);
});

test('Review Focus #3: dispensar aviso oculta pela chave ref_id|data, mas remarcar e atrasar de novo faz o aviso reaparecer', async () => {
  const adapter = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false });
  const data = createDataService(adapter, { cacheStorage: createMemoryStorage() });

  const l = await data.saveLancamento({
    data: '2026-11-10',
    tipo: 'saida',
    valor: 120,
    descricao: 'Internet',
    forma_pagamento: 'pix_dinheiro',
    grupo: 'Custo fixo',
    categoria: 'Internet',
    status: 'previsto',
  });

  await data.dispensarAviso({ tipo: 'atrasado', ref_id: l.id, data: '2026-11-10' });
  let snap = await data.getAllSnapshot();
  let avisos = calcularAvisosDoDia({ hojeISO: '2026-11-11', lancamentos: snap.Lancamentos, avisos: snap.Avisos, conquistas: snap.Conquistas });
  assert.equal(avisos.itens.length, 0);

  // Remarca para 12/11 -> em 13/11 a chave mudou para `${l.id}|2026-11-12` e volta a aparecer
  await data.remarcarLancamento(l.id, '2026-11-12');
  snap = await data.getAllSnapshot();
  avisos = calcularAvisosDoDia({ hojeISO: '2026-11-13', lancamentos: snap.Lancamentos, avisos: snap.Avisos, conquistas: snap.Conquistas });
  assert.equal(avisos.itens.length, 1);
  assert.equal(avisos.itens[0].tipo, 'atrasado');
  assert.equal(avisos.itens[0].data, '2026-11-12');
});

test('F4: confirmarPrevistoInline efetiva valor real, marca confirmado_hoje quando data === hoje e some ao dispensar', async () => {
  const adapter = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false });
  const data = createDataService(adapter, { cacheStorage: createMemoryStorage() });

  const l = await data.saveLancamento({
    data: '2026-12-05',
    tipo: 'saida',
    valor: 1600,
    descricao: 'Aluguel',
    forma_pagamento: 'pix_dinheiro',
    grupo: 'Custo fixo',
    categoria: 'Aluguel',
    status: 'previsto',
  });

  const confirmado = await data.confirmarPrevistoInline(l.id, '1650,00', '2026-12-05');
  assert.equal(confirmado.status, 'realizado');
  assert.equal(confirmado.valor, 1650);

  let snap = await data.getAllSnapshot();
  let res = calcularAvisosDoDia({ hojeISO: '2026-12-05', lancamentos: snap.Lancamentos, avisos: snap.Avisos, conquistas: snap.Conquistas });
  assert.equal(res.itens.length, 1);
  assert.equal(res.itens[0].tipo, 'confirmado_hoje');

  await data.dispensarAviso({ tipo: 'confirmado_hoje', ref_id: l.id, data: '2026-12-05' });
  snap = await data.getAllSnapshot();
  res = calcularAvisosDoDia({ hojeISO: '2026-12-05', lancamentos: snap.Lancamentos, avisos: snap.Avisos, conquistas: snap.Conquistas });
  assert.equal(res.itens.length, 0);
});
