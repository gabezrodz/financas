import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularResumoMes, calcularVisaoAnual } from '../js/features/dashboard/dashboard-domain.js';
import { avaliarOrcamentoMes } from '../js/features/orcamento/orcamento-domain.js';
import { calcularPatrimonio, calcularProgressoMetas } from '../js/features/patrimonio/patrimonio-domain.js';
import { getDefaultPorcentagens } from '../js/core/schema.js';

test('alvos por grupo usam entradas realizadas + previstas e não contam em dobro após apuração', () => {
  const pcts = getDefaultPorcentagens();
  const basePrevista = calcularResumoMes('2026-12', {
    lancamentos: [
      { id: 'e1', data: '2026-12-05', tipo: 'entrada', valor: 10000, status: 'previsto', categoria: 'Salário' },
      { id: 's1', data: '2026-12-06', tipo: 'saida', valor: 1200, status: 'realizado', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Lazer', categoria: 'iFood' },
    ],
    recorrentes: [], cartoes: [{ id: 'c1', nome: 'Nubank', cor: '#8A05BE', ativo: true }], porcentagens: pcts,
  });
  const lazerPrev = basePrevista.porGrupo.find((g) => g.nome === 'Lazer');
  assert.equal(basePrevista.entradasBase, 10000);
  assert.equal(lazerPrev.alvo, 1000);
  assert.equal(lazerPrev.acimaDoAlvo, true);

  // Após apurar a entrada prevista com valor real de 12500:
  const baseApurada = calcularResumoMes('2026-12', {
    lancamentos: [
      { id: 'e1', data: '2026-12-05', tipo: 'entrada', valor: 12500, status: 'realizado', categoria: 'Salário' },
      { id: 's1', data: '2026-12-06', tipo: 'saida', valor: 1200, status: 'realizado', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Lazer', categoria: 'iFood' },
    ],
    recorrentes: [], cartoes: [{ id: 'c1', nome: 'Nubank', cor: '#8A05BE', ativo: true }], porcentagens: pcts,
  });
  const lazerReal = baseApurada.porGrupo.find((g) => g.nome === 'Lazer');
  assert.equal(baseApurada.entradasBase, 12500);
  assert.equal(lazerReal.alvo, 1250);
  assert.equal(lazerReal.acimaDoAlvo, false);
});

test('mês sem entradas não produz NaN ou Infinity', () => {
  const vazio = calcularResumoMes('2026-01', { lancamentos: [], recorrentes: [], cartoes: [], porcentagens: getDefaultPorcentagens() });
  assert.equal(vazio.entradasBase, 0);
  for (const g of vazio.porGrupo) {
    assert.equal(Number.isFinite(g.alvo), true);
    assert.equal(Number.isFinite(g.percentualDoAlvo), true);
  }
});

test('avaliarOrcamentoMes classifica ok, atencao (>=80%) e estourado (>100%)', () => {
  const res = avaliarOrcamentoMes('2026-12', {
    lancamentos: [
      { id: '1', data: '2026-12-02', tipo: 'saida', valor: 250, status: 'realizado', grupo: 'Conforto', categoria: 'Uber' },
      { id: '2', data: '2026-12-10', tipo: 'saida', valor: 100, status: 'previsto', grupo: 'Conforto', categoria: 'Uber' },
      { id: '3', data: '2026-12-11', tipo: 'saida', valor: 850, status: 'realizado', grupo: 'Lazer', categoria: 'Restaurantes' },
    ],
    tetos: [
      { mes: '2026-12', escopo: 'categoria', nome: 'Uber', valor_teto: 300 },
      { mes: '2026-12', escopo: 'grupo', nome: 'Lazer', valor_teto: 1000 },
    ],
  });
  assert.equal(res[0].total, 350);
  assert.equal(res[0].alerta, 'estourado');
  assert.equal(res[1].total, 850);
  assert.equal(res[1].alerta, 'atencao');
});

test('calcularPatrimonio usa último snapshot manual em Saldos com fallback para saldo_inicial', () => {
  const contas = [
    { id: 'ct1', nome: 'Nubank', tipo: 'conta_corrente', saldo_inicial: 1000, data_saldo_inicial: '2026-11-01', ativa: true },
    { id: 'ct2', nome: 'Tesouro', tipo: 'investimento', saldo_inicial: 5000, data_saldo_inicial: '2026-11-01', ativa: true },
  ];
  const saldos = [
    { data: '2026-11-15', conta_id: 'ct1', saldo: 1400 },
    { data: '2026-11-30', conta_id: 'ct1', saldo: 1850 },
  ];
  const pat = calcularPatrimonio({ contas, saldos });
  assert.equal(pat.total, 6850);
  assert.equal(pat.porConta.find((c) => c.id === 'ct1').saldoAtual, 1850);
  assert.equal(pat.porConta.find((c) => c.id === 'ct2').saldoAtual, 5000);
  assert.ok(pat.evolucao.length >= 2);

  const metas = calcularProgressoMetas([{ id: 'm1', nome: 'Reserva', valor_alvo: 20000, valor_atual: 5000, prazo: '2027-12-31', ativa: true }]);
  assert.equal(metas[0].percentual, 25);
  assert.equal(metas[0].restante, 15000);
});

test('calcularVisaoAnual consolida 12 meses incluindo projeção de recorrentes', () => {
  const ano = calcularVisaoAnual(2026, {
    lancamentos: [{ id: '1', data: '2026-11-05', tipo: 'entrada', valor: 5000, status: 'realizado' }],
    recorrentes: [{
      id: 'r1', descricao: 'Aluguel', tipo: 'saida', valor_estimado: 1500, valor_variavel: false,
      forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Aluguel',
      dia_vencimento: 5, modalidade: 'permanente', data_inicio: '2026-11-05', data_fim: '', ativa: true,
    }],
  });
  assert.equal(ano.length, 12);
  assert.equal(ano[10].mes, '2026-11');
  assert.equal(ano[10].entradas, 5000);
  assert.equal(ano[10].saidas, 1500);
  assert.equal(ano[11].mes, '2026-12');
  assert.equal(ano[11].saidas, 1500);
});
