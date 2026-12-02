import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { calcularProgressoPrimeirosPassos, AJUDA_FAQS } from '../js/features/ajuda/ajuda-view.js';
import { ROUTES, MONTH_SCOPED_ROUTES } from '../js/shared/nav.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('Ajuda: calcularProgressoPrimeirosPassos calcula passos concluídos e percentual corretamente', () => {
  const vazio = calcularProgressoPrimeirosPassos({
    Cartoes: [],
    Categorias: [{ tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Reserva de emergência', ativa: true, obrigatoria: true }],
    Contas: [],
    Recorrentes: [],
    Lancamentos: [],
    config: { meta_liberdade: 0 },
  });
  assert.equal(vazio.total, 6);
  assert.equal(vazio.concluidos, 0);
  assert.equal(vazio.percentual, 0);

  const parcial = calcularProgressoPrimeirosPassos({
    Cartoes: [{ id: 'c1', nome: 'Nubank', ativo: true }],
    Categorias: [
      { tipo: 'saida', grupo: 'Liberdade financeira', categoria: 'Reserva de emergência', ativa: true, obrigatoria: true },
      { tipo: 'saida', grupo: 'Custo fixo', categoria: 'Aluguel', ativa: true },
    ],
    Contas: [{ id: 'ct1', nome: 'Nubank', ativa: true }],
    Recorrentes: [],
    Lancamentos: [{ id: 'l1', status: 'realizado', valor: 100 }],
    config: { meta_liberdade: 0 },
  });
  assert.equal(parcial.concluidos, 4);
  assert.equal(parcial.percentual, 67);
});

test('Ajuda: rota #ajuda está registrada na navegação, app.js e sw.js sem seletor de mês', () => {
  assert.ok(ROUTES.some((r) => r.id === 'ajuda' && r.label === 'Ajuda'));
  assert.equal(MONTH_SCOPED_ROUTES.has('ajuda'), false);
  assert.ok(AJUDA_FAQS.length >= 5);

  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.match(appSrc, /'ajuda'/);
  assert.match(appSrc, /ajuda-view\.js/);

  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(swSrc, /js\/features\/ajuda\/ajuda-view\.js/);
});
