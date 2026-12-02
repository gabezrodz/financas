import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  parseValorBRL,
  roundMoney,
  mesDeData,
  createLancamento,
  confirmarPrevisto,
  dispensarLancamento,
  filterLancamentos,
  getCategoriasParaFiltro,
} from '../src/features/lancamentos/lancamentos-domain.ts';

test('parseValorBRL converte formatos pt-BR e rejeita zero/negativo', () => {
  assert.equal(parseValorBRL('1.234,56'), 1234.56);
  assert.equal(parseValorBRL('86,00'), 86);
  assert.equal(parseValorBRL(42.5), 42.5);
  assert.throws(() => parseValorBRL('0'));
  assert.throws(() => parseValorBRL('-10,00'));
  assert.throws(() => parseValorBRL('abc'));
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(mesDeData('2026-11-27'), '2026-11');
});

test('createLancamento aplica regras imutáveis para saída e entrada', () => {
  const saida = createLancamento({
    data: '2026-11-27', tipo: 'saida', valor: '86,00', descricao: 'iFood',
    forma_pagamento: 'cartao', cartao_id: 'c-nubank', grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  }, { id: 'l1', now: '2026-11-27T12:00:00Z' });
  assert.equal(saida.valor, 86);
  assert.equal(saida.cartao_id, 'c-nubank');

  assert.throws(() => createLancamento({
    data: '2026-11-27', tipo: 'saida', valor: 50, descricao: 'Sem cartão',
    forma_pagamento: 'cartao', cartao_id: '', grupo: 'Lazer', categoria: 'iFood', status: 'realizado',
  }, { id: 'l2', now: '2026-11-27T12:00:00Z' }));

  const entrada = createLancamento({
    data: '2026-11-28', tipo: 'entrada', valor: '8.500,00', descricao: 'Salário',
    categoria: 'Salário', status: 'previsto', forma_pagamento: 'cartao', grupo: 'Lazer',
  }, { id: 'l3', now: '2026-11-28T08:00:00Z' });
  assert.equal(entrada.forma_pagamento, '');
  assert.equal(entrada.grupo, '');
  assert.equal(entrada.cartao_id, '');
});

test('confirmarPrevisto atualiza status e valor real; dispensarLancamento marca apenas previsto de recorrente', () => {
  const prev = createLancamento({
    data: '2026-12-05', tipo: 'saida', valor: 150, descricao: 'Luz',
    forma_pagamento: 'pix_dinheiro', grupo: 'Custo fixo', categoria: 'Luz',
    status: 'previsto', recorrencia_id: 'r-luz',
  }, { id: 'l4', now: '2026-12-01T00:00:00Z' });

  const real = confirmarPrevisto(prev, '172,40');
  assert.equal(real.status, 'realizado');
  assert.equal(real.valor, 172.4);

  assert.equal(dispensarLancamento(prev).status, 'dispensado');
  assert.equal(dispensarLancamento(real), null);
});

test('filterLancamentos exclui dispensado por padrão e combina filtros + busca', () => {
  const itens = [
    { id: '1', data: '2026-11-10', tipo: 'saida', valor: 50, descricao: 'Mercado Extra', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Mercado', status: 'realizado' },
    { id: '2', data: '2026-11-15', tipo: 'saida', valor: 100, descricao: 'Mercado Bairro', forma_pagamento: 'cartao', cartao_id: 'c1', grupo: 'Custo fixo', categoria: 'Mercado', status: 'dispensado' },
    { id: '3', data: '2026-12-05', tipo: 'saida', valor: 80, descricao: 'Mercado Dez', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: 'Custo fixo', categoria: 'Mercado', status: 'previsto' },
  ];
  const res = filterLancamentos(itens, { mes: '2026-11', busca: 'mercado' });
  assert.deepEqual(res.map((x) => x.id), ['1']);
});

test('getCategoriasParaFiltro puxa somente categorias ativas configuradas respeitando tipo e grupo', () => {
  const categorias = [
    { tipo: 'entrada', grupo: '', categoria: 'Salário', ordem: 1, ativa: true },
    { tipo: 'saida', grupo: 'Custo fixo', categoria: 'Aluguel', ordem: 2, ativa: true },
    { tipo: 'saida', grupo: 'Lazer', categoria: 'iFood', ordem: 3, ativa: false },
    { tipo: 'saida', grupo: 'Lazer', categoria: 'Cinema', ordem: 4, ativa: true },
  ];

  assert.deepEqual(
    getCategoriasParaFiltro(categorias, {}).map((c) => c.categoria),
    ['Salário', 'Aluguel', 'Cinema']
  );
  assert.deepEqual(
    getCategoriasParaFiltro(categorias, { grupo: 'Lazer' }).map((c) => c.categoria),
    ['Cinema']
  );
  assert.deepEqual(
    getCategoriasParaFiltro(categorias, { tipo: 'entrada' }).map((c) => c.categoria),
    ['Salário']
  );
});
