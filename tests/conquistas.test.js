import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  avaliarConquistas,
  calcularProximoMarco,
} from '../src/features/patrimonio/conquistas-domain.ts';
import { MARCOS_PATRIMONIO_PADRAO, RESERVA_NOME } from '../src/core/schema.ts';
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

test('F5: cruzar marco gera conquista única e oscilar abaixo/acima não repete', () => {
  const base = [{ id: 'c1', tipo: 'marco', ref: '1000', valor: 1000, atingido_em: '2026-10-01T00:00:00Z', visto: true }];
  const novas = avaliarConquistas({
    patrimonioTotal: 10200,
    conquistasExistentes: base,
    marcosConfig: MARCOS_PATRIMONIO_PADRAO,
    nowISO: '2026-11-30T12:00:00Z',
  });
  assert.equal(novas.length, 1);
  assert.equal(novas[0].tipo, 'marco');
  assert.equal(novas[0].ref, '10000');
  assert.equal(novas[0].visto, false);

  // Cai para 9.500 e sobe de volta para 10.500 -> não dispara novamente
  const todas = [...base, ...novas];
  const repetida = avaliarConquistas({
    patrimonioTotal: 10500,
    conquistasExistentes: todas,
    marcosConfig: MARCOS_PATRIMONIO_PADRAO,
    nowISO: '2026-12-05T12:00:00Z',
  });
  assert.equal(repetida.length, 0);
});

test('F5: primeiro uso com patrimônio alto (R$ 35.000) registra marcos anteriores como visto=true e só comemora o maior', () => {
  const novas = avaliarConquistas({
    patrimonioTotal: 35000,
    conquistasExistentes: [],
    marcosConfig: MARCOS_PATRIMONIO_PADRAO,
    nowISO: '2026-11-30T12:00:00Z',
  });
  // Marcos <= 35000: 1000, 10000, 15000, 20000, 30000
  assert.equal(novas.length, 5);
  const naoVistas = novas.filter((c) => !c.visto);
  assert.equal(naoVistas.length, 1);
  assert.equal(naoVistas[0].valor, 30000);
});

test('F5: reserva (mínimo/ideal editável) e metas ativas geram conquistas; meta arquivada não dispara', () => {
  const c1 = avaliarConquistas({
    patrimonioTotal: 0,
    reservaValor: 10000,
    reservaMinimo: 5000,
    reservaIdeal: 10000,
    metasComProgresso: [
      { id: 'm1', nome: 'Viagem', valor_alvo: 8000, valorAtual: 8200, ativa: true, obrigatoria: false },
      { id: 'm2', nome: 'Arquivada', valor_alvo: 1000, valorAtual: 5000, ativa: false, obrigatoria: false },
    ],
    conquistasExistentes: [],
  });
  assert.ok(c1.some((c) => c.tipo === 'reserva_minimo' && c.valor === 5000));
  assert.ok(c1.some((c) => c.tipo === 'reserva_ideal' && c.valor === 10000));
  assert.ok(c1.some((c) => c.tipo === 'meta' && c.ref === 'Viagem' && c.valor === 8000));
  assert.equal(c1.some((c) => c.ref === 'Arquivada'), false);

  // Eleva ideal da reserva para 15.000 e atinge -> dispara nova conquista para 15.000
  const c2 = avaliarConquistas({
    patrimonioTotal: 0,
    reservaValor: 15000,
    reservaMinimo: 5000,
    reservaIdeal: 15000,
    metasComProgresso: [],
    conquistasExistentes: c1,
  });
  assert.equal(c2.length, 1);
  assert.equal(c2[0].tipo, 'reserva_ideal');
  assert.equal(c2[0].valor, 15000);
});

test('F5: calcularProximoMarco acima de R$ 1M avança de R$ 1M em R$ 1M', () => {
  const p = calcularProximoMarco(1_450_000, MARCOS_PATRIMONIO_PADRAO);
  assert.equal(p.anterior, 1_000_000);
  assert.equal(p.proximo, 2_000_000);
  assert.equal(p.falta, 550_000);
});

test('F5: data-service dispara conquistas automaticamente em saveSaldo e sincroniza marcarConquistaVista', async () => {
  const data = createDataService(createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false }), { cacheStorage: createMemoryStorage() });
  const ct = await data.saveConta({ nome: 'Nubank', tipo: 'conta_corrente', saldo_inicial: 9800, data_saldo_inicial: '2026-11-01' });
  await data.saveSaldo({ conta_id: ct.id, data: '2026-11-30', saldo: 10200 });

  let snap = await data.getAllSnapshot();
  const marco10k = snap.Conquistas.find((c) => c.tipo === 'marco' && c.valor === 10000);
  assert.ok(marco10k);
  assert.equal(marco10k.visto, false);

  await data.marcarConquistaVista(marco10k.id);
  snap = await data.getAllSnapshot();
  assert.equal(snap.Conquistas.find((c) => c.id === marco10k.id).visto, true);

  // Reserva atingida via saveValorInvestimento
  await data.saveValorInvestimento({ data: '2026-12-01', categoria: RESERVA_NOME, valor: 5200 });
  snap = await data.getAllSnapshot();
  assert.ok(snap.Conquistas.some((c) => c.tipo === 'reserva_minimo' && c.valor === 5000));
});
