import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  avaliarReservaEmergencia,
  calcularResumoLiberdade,
} from '../src/features/liberdade/liberdade-domain.ts';
import { createDataService } from '../src/core/data-service.ts';
import { createLocalAdapter } from '../src/core/adapters/local-adapter.ts';
import { RESERVA_NOME } from '../src/core/schema.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('F8 + Review Focus #4a: calcularResumoLiberdade calcula aportado, valor hoje, rendimento e semSnapshot sem -100%', () => {
  const res = calcularResumoLiberdade({
    mes: '2026-11',
    categorias: [
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, ativa: true, tipo_investimento: 'reserva', obrigatoria: true },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', ativa: true, tipo_investimento: 'renda_fixa', obrigatoria: false },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Criptomoedas', ativa: true, tipo_investimento: 'outros', obrigatoria: false },
    ],
    lancamentos: [
      { id: 'e1', data: '2026-11-05', tipo: 'entrada', valor: 10000, status: 'realizado', categoria: 'Salário' },
      { id: 'e2', data: '2026-11-20', tipo: 'entrada', valor: 500, status: 'realizado', categoria: 'Investimentos' }, // resgate não abate aportado
      { id: 's1', data: '2026-10-10', tipo: 'saida', valor: 5500, status: 'realizado', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, forma_pagamento: 'pix_dinheiro' },
      { id: 's2', data: '2026-11-10', tipo: 'saida', valor: 2000, status: 'realizado', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', forma_pagamento: 'pix_dinheiro' },
      { id: 's3', data: '2026-11-15', tipo: 'saida', valor: 1000, status: 'realizado', grupo: 'Liberdade financeira', categoria: 'Criptomoedas', forma_pagamento: 'pix_dinheiro' },
      { id: 's4', data: '2026-11-25', tipo: 'saida', valor: 900, status: 'previsto', grupo: 'Liberdade financeira', categoria: 'Tesouro Direto', forma_pagamento: 'pix_dinheiro' },
    ],
    valoresInvestimento: [
      { data: '2026-11-30', categoria: RESERVA_NOME, valor: 6000 },
      { data: '2026-11-30', categoria: 'Tesouro Direto', valor: 2300 },
    ],
    metas: [
      { id: 'm-res', nome: RESERVA_NOME, valor_alvo: 10000, categoria: RESERVA_NOME, obrigatoria: true, ativa: true },
      { id: 'm-tot', nome: 'Primeiro 100k', valor_alvo: 100000, categoria: '*', obrigatoria: false, ativa: true },
      { id: 'm-leg', nome: 'Legada v1', valor_alvo: 5000, valor_atual: 2500, categoria: '', obrigatoria: false, ativa: true },
    ],
    config: {
      porcentagens: { 'Liberdade financeira': 25 },
      meta_liberdade: 1000000,
      reserva_minimo: 5000,
      reserva_ideal: 10000,
    },
  });

  // Criptomoedas sem snapshot -> valorHoje = totalAportado (1000), rendimento = 0, semSnapshot = true
  const cripto = res.categorias.find((c) => c.categoria === 'Criptomoedas');
  assert.equal(cripto.totalAportado, 1000);
  assert.equal(cripto.valorHoje, 1000);
  assert.equal(cripto.rendimentoValor, 0);
  assert.equal(cripto.semSnapshot, true);

  // Total investido hoje inclui Reserva (6000) + Tesouro (2300) + Cripto (1000) = 9300
  assert.equal(res.totalInvestidoHoje, 9300);
  assert.equal(res.totalAportado, 8500);
  assert.equal(res.rendimentoValor, 800);
  assert.equal(res.aportesMes, 3000);
  assert.equal(res.alvoMes, 2625); // 25% de 10500

  // Metas: categoria específica, grupo todo ('*') e legada ('')
  assert.equal(res.metas.find((m) => m.id === 'm-res').valorAtual, 6000);
  assert.equal(res.metas.find((m) => m.id === 'm-tot').valorAtual, 9300);
  assert.equal(res.metas.find((m) => m.id === 'm-leg').valorAtual, 2500);
});

test('F8: avaliarReservaEmergencia produz os 3 estados e respeita faixa customizada', () => {
  const baixo = avaliarReservaEmergencia(3200, { minimo: 5000, ideal: 10000 });
  assert.equal(baixo.status, 'abaixo_minimo');
  assert.match(baixo.mensagem, /Abaixo do mínimo/i);

  const meio = avaliarReservaEmergencia(6000, { minimo: 5000, ideal: 10000 });
  assert.equal(meio.status, 'minimo_atingido');
  assert.match(meio.mensagem, /Mínimo atingido/i);

  const ok = avaliarReservaEmergencia(12000, { minimo: 5000, ideal: 12000 });
  assert.equal(ok.status, 'completa');
  assert.match(ok.mensagem, /Reserva completa/i);
});

test('F8: data-service protege Reserva obrigatória, salva ValoresInvestimento e sincroniza reserva_ideal -> meta', async () => {
  const adapter = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false });
  const data = createDataService(adapter, { cacheStorage: createMemoryStorage() });

  // Não pode desativar nem renomear categoria Reserva de emergência
  await assert.rejects(() =>
    data.saveCategoria({ tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME, ativa: false })
  );
  await assert.rejects(() =>
    data.saveCategoria(
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Outro nome', ativa: true },
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: RESERVA_NOME }
    )
  );

  // Não pode arquivar meta obrigatória Reserva de emergência
  const metas = await data.listMetas();
  const metaRes = metas.find((m) => m.obrigatoria);
  assert.ok(metaRes);
  await assert.rejects(() => data.arquivarMeta({ meta_id: metaRes.id, motivo: 'Teste' }));

  // Salva valor de investimento
  await data.saveValorInvestimento({ data: '2026-12-01', categoria: RESERVA_NOME, valor: '7500,50' });
  const snap1 = await data.getAllSnapshot();
  assert.equal(snap1.ValoresInvestimento[0].valor, 7500.5);

  // Atualiza reserva_ideal -> atualiza valor_alvo da meta obrigatória
  await data.saveConfig({ reserva_minimo: 6000, reserva_ideal: 15000 });
  const snap2 = await data.getAllSnapshot();
  assert.equal(snap2.config.reserva_ideal, 15000);
  assert.equal(snap2.Metas.find((m) => m.obrigatoria).valor_alvo, 15000);
});

test('F8: LIBERDADE_TOOLTIPS contém todos os 10 textos normativos e nav v2 expõe Liberdade e Gráficos', async () => {
  const { LIBERDADE_TOOLTIPS } = await import('../src/features/liberdade/LiberdadeView.tsx');
  const expectedKeys = [
    'pagina', 'meta', 'aportes', 'aportado', 'rendimento',
    'reserva', 'distribuicao', 'tipos', 'valor_hoje', 'metas',
  ];
  for (const k of expectedKeys) {
    assert.ok(LIBERDADE_TOOLTIPS[k] && LIBERDADE_TOOLTIPS[k].length > 25, `Tooltip F8 ausente: ${k}`);
  }
  const { ROUTES, MOBILE_BOTTOM_IDS } = await import('../src/shared/nav.ts');
  assert.ok(ROUTES.some((r) => r.id === 'graficos'));
  assert.ok(ROUTES.some((r) => r.id === 'liberdade' && r.label === 'Liberdade financeira'));
  assert.ok(ROUTES.some((r) => r.id === 'patrimonio' && r.label === 'Patrimônio'));
  assert.deepEqual(MOBILE_BOTTOM_IDS, ['dashboard', 'lancamentos', 'liberdade', 'config']);
});
