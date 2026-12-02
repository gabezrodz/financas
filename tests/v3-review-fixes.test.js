import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { renderDonut } from '../src/shared/charts.ts';
import { loadLoteDraft, getLoteDraftKey } from '../src/features/lancamentos/lote-storage.ts';
import { discardTestModeStorage } from '../src/features/welcome/welcome-domain.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('v3 Review Critical #1: LoteView passa camposReplicados para editarCampoLinha', () => {
  const loteSrc = fs.readFileSync(path.join(ROOT, 'src/features/lancamentos/LoteView.tsx'), 'utf8');
  assert.match(
    loteSrc,
    /editarCampoLinha\([\s\S]{0,140}prev\.preencher\s*\?\s*prev\.campos\s*:\s*new Set\(\)/,
    'editarCampoLinha deve receber camposReplicados para gravar overrides manuais'
  );
});

test('v3 Review Important #2 e #6: CSS mobile .cat-row .stack e .bar > span:not(.mark)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');
  assert.match(css, /\.cat-row\s+\.stack\b/, '.cat-row deve estilizar .stack no mobile e desktop');
  assert.match(css, /\.bar\s*>\s*span:not\(\.mark\)/, '.bar > span não pode sobrescrever .mark');
  assert.doesNotMatch(css, /\.donut-slice\s*\{[^}]*outline:\s*none/, '.donut-slice não deve remover o indicador de foco do teclado');
});

test('v3 Review Important #3: data-service não retorna null em fallback concorrente e useSnapshot cancela efeitos obsoletos', () => {
  const dsSrc = fs.readFileSync(path.join(ROOT, 'src/core/data-service.ts'), 'utf8');
  assert.match(dsSrc, /return state \|\| \{ \.\.\.createEmptyState\(\), \.\.\.cached\.snapshot \}/);

  const hookSrc = fs.readFileSync(path.join(ROOT, 'src/shared/hooks/useSnapshot.ts'), 'utf8');
  assert.match(hookSrc, /if \(!active\) return;/, 'useSnapshot deve descartar resultados de loads obsoletos');
});

test('v3 Review Important #4: alterar #lote-qtd-input preserva digitação via estado controlado', () => {
  const loteSrc = fs.readFileSync(path.join(ROOT, 'src/features/lancamentos/LoteView.tsx'), 'utf8');
  assert.match(loteSrc, /id="lote-qtd-input"/);
  assert.match(loteSrc, /setQtdRaw/);
});

test('v3 Review Minors #7, #8, #9 e #11: donut 0% não esmaece fatias, lote-storage sanitiza, reserva sem stepMismatch e manifest v3', () => {
  const html = renderDonut({
    donutId: 'aloc',
    selectedKey: 'lib',
    parts: [
      { id: 'res', nome: 'Reserva', valor: 5000, pct: 100, cor: 'var(--s-amber)' },
      { id: 'lib', nome: 'Liberdade', valor: 0, pct: 0, cor: 'var(--s-teal)' },
    ],
    centerLabel: 'Liberdade',
    centerValue: 'R$ 0',
    ariaLabel: 'Alocação',
  });
  assert.doesNotMatch(html, /class="donut-slice dimmed"/, 'Fatia única de 100% não deve ficar esmaecida se selectedKey tiver 0%');

  const map = new Map();
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  storage.setItem(getLoteDraftKey('local'), JSON.stringify({
    etapa: 2,
    qtd: 99,
    modelo: ['invalido'],
    linhas: [null, 'bad', ...Array.from({ length: 60 }, (_, i) => ({ descricao: `L${i}` }))],
  }));
  const loaded = loadLoteDraft({ mode: 'local', storage });
  assert.equal(loaded.modelo, null);
  assert.equal(loaded.linhas.length, 50);

  discardTestModeStorage({ localAdapter: { clear() {} }, storage });
  assert.equal(storage.getItem(getLoteDraftKey('local')), null, 'discardTestModeStorage deve limpar rascunho de lote local');

  const cfgSrc = fs.readFileSync(path.join(ROOT, 'src/features/config/ConfigView.tsx'), 'utf8');
  assert.doesNotMatch(cfgSrc, /min="1"\s+step="100"/, 'Inputs da faixa da reserva não devem gerar stepMismatch');

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.theme_color, '#0E6655');
  assert.equal(manifest.background_color, '#EDF0EC');
});
