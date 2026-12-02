import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  calcularDadosGraficosMes,
  calcularSomaCategorias,
} from '../src/features/graficos/graficos-domain.ts';
import { RESERVA_NOME, getDefaultPorcentagens } from '../src/core/schema.ts';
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

test('F9: trocar de mês altera gráficos de fluxo mas mantém alocação de investimentos (posição de hoje) fixa', () => {
  const base = {
    hojeISO: '2026-11-30',
    categorias: [
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, ativa: true, tipo_investimento: 'reserva', obrigatoria: true },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', ativa: true, tipo_investimento: 'renda_fixa' },
      { tipo: 'saida', grupo: 'Metas', categoria: 'Viagem', ativa: true },
    ],
    lancamentos: [
      { id: 'e1', data: '2026-11-05', tipo: 'entrada', valor: 10000, status: 'realizado', categoria: 'Salário' },
      { id: 's1', data: '2026-11-10', tipo: 'saida', valor: 1600, status: 'realizado', forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Aluguel' },
      { id: 's2', data: '2026-11-15', tipo: 'saida', valor: 1200, status: 'realizado', forma_pagamento: 'pix_dinheiro', grupo: 'Metas', categoria: 'Viagem' },
      { id: 's3', data: '2026-11-20', tipo: 'saida', valor: 400, status: 'realizado', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Lazer', categoria: 'iFood' },
      { id: 'e2', data: '2026-12-05', tipo: 'entrada', valor: 12000, status: 'previsto', categoria: 'Salário' },
      { id: 's4', data: '2026-12-10', tipo: 'saida', valor: 2000, status: 'previsto', forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Aluguel' },
    ],
    recorrentes: [],
    valoresInvestimento: [
      { data: '2026-11-30', categoria: RESERVA_NOME, valor: 6000 },
      { data: '2026-11-30', categoria: 'Tesouro Direto', valor: 14000 },
    ],
    contas: [
      { id: 'ct1', nome: 'Nubank', tipo: 'conta_corrente', saldo_inicial: 3000, ativa: true },
      { id: 'ct2', nome: 'Corretora', tipo: 'investimento', saldo_inicial: 20000, ativa: true },
    ],
    saldos: [{ data: '2026-11-30', conta_id: 'ct1', saldo: 5200 }],
    config: { porcentagens: getDefaultPorcentagens(), reserva_minimo: 5000, reserva_ideal: 10000 },
  };

  const nov = calcularDadosGraficosMes({ ...base, mes: '2026-11' });
  const dez = calcularDadosGraficosMes({ ...base, mes: '2026-12' });

  assert.equal(nov.ehFuturo, false);
  assert.equal(dez.ehFuturo, true);
  assert.equal(nov.kpis.saidas, 3200);
  assert.equal(dez.kpis.saidas, 2000);
  assert.equal(nov.kpis.saldoEmConta, 5200);
  assert.deepEqual(nov.alocacaoInvestimentos, dez.alocacaoInvestimentos);

  const [fatRes, fatLib, fatMet] = nov.alocacaoInvestimentos.fatias;
  assert.equal(fatRes.id, 'res');
  assert.equal(fatRes.total, 6000);
  assert.equal(fatLib.id, 'lib');
  assert.equal(fatLib.total, 14000);
  assert.equal(fatMet.id, 'met');
  assert.equal(fatMet.total, 1200);
});

test('Review Focus #4b: mês sem entradas/saídas não gera NaN/Infinity e Meta x Real escala >= 125%', () => {
  const vazio = calcularDadosGraficosMes({
    mes: '2026-01',
    hojeISO: '2026-11-30',
    lancamentos: [],
    recorrentes: [],
    categorias: [],
    valoresInvestimento: [],
    contas: [],
    saldos: [],
    config: { porcentagens: getDefaultPorcentagens() },
  });
  assert.equal(vazio.metaVsReal.escalaMax, 125);
  for (const l of vazio.metaVsReal.linhas) {
    assert.equal(Number.isFinite(l.realPct), true);
    assert.equal(l.realPct, 0);
  }

  // Quando gasto passa muito da renda (ex.: 140%), escala sobe para múltiplo de 25 (>= 150)
  const estourado = calcularDadosGraficosMes({
    mes: '2026-11',
    hojeISO: '2026-11-30',
    lancamentos: [
      { id: 'e1', data: '2026-11-05', tipo: 'entrada', valor: 1000, status: 'realizado', categoria: 'Salário' },
      { id: 's1', data: '2026-11-10', tipo: 'saida', valor: 1400, status: 'realizado', forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Aluguel' },
    ],
    recorrentes: [],
    categorias: [],
    valoresInvestimento: [],
    contas: [],
    saldos: [],
    config: { porcentagens: getDefaultPorcentagens() },
  });
  assert.ok(estourado.metaVsReal.escalaMax >= 150);
  assert.equal(estourado.metaVsReal.escalaMax % 25, 0);
});

test('F9: calcularSomaCategorias soma Pix x Cartão e Config.somas_salvas persiste combinações nomeadas', async () => {
  const gastos = [
    { nome: 'iFood', grupo: 'Lazer', pix: 60, cartao: 340, total: 400 },
    { nome: 'Mercado', grupo: 'Custo fixo', pix: 520, cartao: 120, total: 640 },
    { nome: 'Uber', grupo: 'Conforto', pix: 0, cartao: 280, total: 280 },
  ];
  const soma = calcularSomaCategorias({ categoriasSelecionadas: ['iFood', 'Mercado'], gastosPorCategoria: gastos });
  assert.equal(soma.total, 1040);
  assert.equal(soma.pix, 580);
  assert.equal(soma.cartao, 460);

  const data = createDataService(createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false }), { cacheStorage: createMemoryStorage() });
  await data.saveConfig({ somas_salvas: [{ id: 's1', nome: 'Comida', categorias: ['iFood', 'Mercado'] }] });
  const cfg = await data.getConfig();
  assert.equal(cfg.somas_salvas.length, 1);
  assert.equal(cfg.somas_salvas[0].nome, 'Comida');
});
