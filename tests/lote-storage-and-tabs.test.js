import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { saveLoteDraft, loadLoteDraft, clearLoteDraft, getLoteDraftKey } from '../js/features/lancamentos/lote-storage.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('Item 3: lote-storage salva e restaura rascunho completo (incluindo Sets de campos e overrides) isolado por modo', () => {
  const storage = makeStorage();
  const draft = {
    etapa: 2,
    qtd: 3,
    preencher: true,
    campos: new Set(['data', 'categoria', 'status']),
    modelo: {
      tipo: 'entrada',
      data: '2026-12-01',
      categoria: 'Clientes',
      forma_pagamento: 'pix_dinheiro',
      cartao_id: '',
      grupo: 'Lazer',
      status: 'realizado',
      valor: '150,00',
    },
    linhas: [
      { descricao: 'Cliente A', valor: '150,00', data: '2026-12-01', tipo: 'entrada', categoria: 'Clientes', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: '', status: 'realizado', overrides: new Set(['valor']) },
      { descricao: '', valor: '150,00', data: '2026-12-01', tipo: 'entrada', categoria: 'Clientes', forma_pagamento: 'pix_dinheiro', cartao_id: '', grupo: '', status: 'realizado', overrides: new Set() },
    ],
  };

  saveLoteDraft(draft, { mode: 'sheets', storage });
  assert.equal(loadLoteDraft({ mode: 'local', storage }), null);

  const restored = loadLoteDraft({ mode: 'sheets', storage });
  assert.ok(restored);
  assert.equal(restored.etapa, 2);
  assert.equal(restored.qtd, 3);
  assert.equal(restored.preencher, true);
  assert.ok(restored.campos instanceof Set);
  assert.deepEqual([...restored.campos].sort(), ['categoria', 'data', 'status']);
  assert.equal(restored.linhas.length, 2);
  assert.equal(restored.linhas[0].descricao, 'Cliente A');
  assert.ok(restored.linhas[0].overrides instanceof Set);
  assert.equal(restored.linhas[0].overrides.has('valor'), true);

  clearLoteDraft({ mode: 'sheets', storage });
  assert.equal(loadLoteDraft({ mode: 'sheets', storage }), null);
});

test('Item 3: lote-storage ignora JSON corrompido sem lançar exceção', () => {
  const storage = makeStorage();
  storage.setItem(getLoteDraftKey('local'), '{invalido');
  assert.equal(loadLoteDraft({ mode: 'local', storage }), null);
});

test('Itens 2, 4 e 6: Vários lançamentos é aba de Lançamentos, possui botão Resetar e remove o selo 1m', () => {
  const navSrc = fs.readFileSync(path.join(ROOT, 'js/shared/nav.js'), 'utf8');
  const lancSrc = fs.readFileSync(path.join(ROOT, 'js/features/lancamentos/lancamentos-view.js'), 'utf8');
  const loteSrc = fs.readFileSync(path.join(ROOT, 'js/features/lancamentos/lote-view.js'), 'utf8');

  assert.doesNotMatch(navSrc, /data-go="lote"/, 'Sidebar não deve ter item solto para lote');
  assert.match(lancSrc, /Vários lançamentos/, 'Lançamentos deve ter aba Vários lançamentos');
  assert.match(lancSrc, /renderLoteView/, 'Lançamentos deve renderizar renderLoteView na aba lote');
  assert.match(loteSrc, /id="lote-reset"/, 'Vários lançamentos deve ter botão Resetar');
  assert.doesNotMatch(loteSrc, /overrides\.size\}m/, 'Selo críptico 1m deve ser removido');
  assert.match(loteSrc, /lgrid/, 'Vários lançamentos deve usar grid .lgrid do DS v3');
  assert.match(loteSrc, /\brep\b/, 'Vários lançamentos deve usar destaque .rep para campos replicados');
  assert.match(loteSrc, /\bown\b/, 'Vários lançamentos deve usar marca .own para edições manuais');
});
