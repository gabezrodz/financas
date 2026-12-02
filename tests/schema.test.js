import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  SHEET_SCHEMAS,
  SHEET_NAMES,
  GRUPOS,
  GRUPO_NOMES,
  STATUS_LANCAMENTO,
  getDefaultPorcentagens,
  validatePorcentagens,
} from '../src/core/schema.ts';

test('planilha padrão define exatamente as 12 abas do schema v2', () => {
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
    'Avisos',
    'Conquistas',
    'ValoresInvestimento',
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
  const checkAcima = validatePorcentagens(somaInvalida);
  assert.equal(checkAcima.valido, false);
  assert.equal(checkAcima.soma, 105);
  assert.match(checkAcima.erro, /passou de 100%|reduza 5%/i);

  const somaAbaixo = { ...getDefaultPorcentagens(), Lazer: 5 };
  const checkAbaixo = validatePorcentagens(somaAbaixo);
  assert.equal(checkAbaixo.valido, false);
  assert.equal(checkAbaixo.soma, 95);
  assert.match(checkAbaixo.erro, /abaixo de 100%|adicione 5%/i);

  const negativo = { ...getDefaultPorcentagens(), Conhecimento: -5, Lazer: 20 };
  assert.equal(validatePorcentagens(negativo).valido, false);
});

test('tooltips educativos de porcentagens cobrem o cabeçalho e todos os 6 grupos', async () => {
  const { PORCENTAGENS_HEADER_TOOLTIP, GRUPO_TOOLTIPS } = await import('../src/features/config/ConfigView.tsx');
  assert.ok(PORCENTAGENS_HEADER_TOOLTIP && PORCENTAGENS_HEADER_TOOLTIP.length > 30);
  for (const nome of GRUPO_NOMES) {
    assert.ok(GRUPO_TOOLTIPS[nome] && GRUPO_TOOLTIPS[nome].length > 30, `Tooltip ausente para ${nome}`);
  }
});

test('status de lançamento inclui previsto, realizado e dispensado (ADR-0002)', () => {
  assert.deepEqual(STATUS_LANCAMENTO, ['previsto', 'realizado', 'dispensado']);
});
