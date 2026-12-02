import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  CAMPOS_REPLICAVEIS_LOTE,
  LOTE_MAX_LINHAS,
  criarLinhasLote,
  aplicarModeloLote,
  editarCampoLinha,
  validarLote,
  resumirLote,
} from '../src/features/lancamentos/lote-domain.ts';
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

test('F6: criarLinhasLote aceita 1..50 e rejeita 0 ou 51', () => {
  assert.equal(LOTE_MAX_LINHAS, 50);
  assert.equal(CAMPOS_REPLICAVEIS_LOTE.length, 8);
  assert.equal(criarLinhasLote(1).length, 1);
  assert.equal(criarLinhasLote(50).length, 50);
  assert.throws(() => criarLinhasLote(0));
  assert.throws(() => criarLinhasLote(51));
});

test('F6: aplicarModeloLote replica campos marcados e preserva overrides manuais por linha', () => {
  const modelo = { tipo: 'entrada', data: '2026-12-01', categoria: 'Clientes', status: 'realizado', valor: '' };
  const campos = new Set(['tipo', 'data', 'categoria', 'status']);
  let linhas = criarLinhasLote(3, modelo);

  // Edita data manualmente na linha 1 -> vira override
  linhas[1] = editarCampoLinha(linhas[1], 'data', '2026-12-05', campos);
  assert.equal(linhas[1].overrides.has('data'), true);

  // Muda data no modelo -> linha 0 e 2 atualizam, linha 1 preserva '2026-12-05'
  const novoModelo = { ...modelo, data: '2026-12-10', categoria: 'Salário' };
  linhas = aplicarModeloLote(linhas, novoModelo, campos);
  assert.equal(linhas[0].data, '2026-12-10');
  assert.equal(linhas[1].data, '2026-12-05');
  assert.equal(linhas[1].categoria, 'Salário');
  assert.equal(linhas[2].data, '2026-12-10');
});

test('Review Focus #5: saveLancamentosBatch grava 20 lançamentos em 1 única chamada saveSheet e bloqueia tudo se 1 linha falhar', async () => {
  const inner = createLocalAdapter({ storage: createMemoryStorage(), seedDemo: false });
  let saveCalls = 0;
  const spyAdapter = {
    mode: 'sheets',
    loadAll: () => inner.loadAll(),
    saveSheet: async (name, rows) => {
      if (name === 'Lancamentos') saveCalls += 1;
      return inner.saveSheet(name, rows);
    },
  };
  const data = createDataService(spyAdapter, { cacheStorage: createMemoryStorage() });

  // 19 válidas + 1 inválida (valor 0) -> rejeita antes de chamar adapter
  const comErro = criarLinhasLote(20, {
    tipo: 'entrada', data: '2026-12-01', categoria: 'Clientes', status: 'realizado',
  }).map((l, i) => ({ ...l, descricao: `Cliente ${i + 1}`, valor: i === 10 ? '' : '170,00' }));

  const checkErr = validarLote(comErro);
  assert.equal(checkErr.valido, false);
  assert.equal(checkErr.errosPorLinha.has(10), true);
  await assert.rejects(() => data.saveLancamentosBatch(comErro));
  assert.equal(saveCalls, 0);
  assert.equal((await data.listLancamentos('2026-12')).length, 0);

  // Todas as 20 válidas -> 1 única chamada saveSheet('Lancamentos')
  const validas = comErro.map((l) => ({ ...l, valor: '170,00' }));
  const resumo = resumirLote(validas);
  assert.equal(resumo.quantidade, 20);
  assert.equal(resumo.totalEntradas, 3400);

  const salvos = await data.saveLancamentosBatch(validas);
  assert.equal(salvos.length, 20);
  assert.equal(saveCalls, 1);
  assert.equal((await data.listLancamentos('2026-12')).length, 20);
});
