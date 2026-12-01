import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHEET_SCHEMAS,
  SHEET_NAMES,
  GRUPOS,
  GRUPO_NOMES,
  STATUS_LANCAMENTO,
  getDefaultPorcentagens,
  validatePorcentagens,
} from '../js/domain/schema.js';

test('planilha padrão define exatamente as 9 abas do escopo', () => {
  assert.deepEqual(SHEET_NAMES, [
    'Lancamentos',
    'Categorias',
    'Cartoes',
    'Recorrentes',
    'Orcamento',
    'Metas',
    'Contas',
    'Saldos',
    'Config',
  ]);
  assert.equal(SHEET_SCHEMAS.Lancamentos.length, 14);
  assert.equal(SHEET_SCHEMAS.Recorrentes.length, 16);
});

test('grupos imutáveis têm 6 itens cujas porcentagens iniciais somam 100%', () => {
  assert.equal(GRUPOS.length, 6);
  assert.deepEqual(GRUPO_NOMES, [
    'Custo fixo',
    'Liberdade financeira',
    'Metas',
    'Conforto',
    'Lazer',
    'Conhecimento',
  ]);

  const defaults = getDefaultPorcentagens();
  const check = validatePorcentagens(defaults);
  assert.equal(check.valido, true);
  assert.equal(check.soma, 100);
});

test('validatePorcentagens rejeita soma diferente de 100% ou valor negativo', () => {
  const somaInvalida = { ...getDefaultPorcentagens(), Lazer: 15 };
  assert.equal(validatePorcentagens(somaInvalida).valido, false);
  assert.equal(validatePorcentagens(somaInvalida).soma, 105);

  const negativo = { ...getDefaultPorcentagens(), Conhecimento: -5, Lazer: 20 };
  assert.equal(validatePorcentagens(negativo).valido, false);
});

test('status de lançamento inclui previsto, realizado e dispensado (ADR-0002)', () => {
  assert.deepEqual(STATUS_LANCAMENTO, ['previsto', 'realizado', 'dispensado']);
});
