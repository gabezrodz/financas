import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('DS v3: css/tokens.css define paleta validada (claro e escuro), tipografia Inter + Space Grotesk e escala de espaço/raios', () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'src/styles/tokens.css'), 'utf8');
  const expected = [
    ['--page', '#EDF0EC'],
    ['--surface', '#FFFFFF'],
    ['--sunken', '#F3F5F2'],
    ['--line', '#DCE1DB'],
    ['--line-strong', '#C2C9C1'],
    ['--ink', '#15191C'],
    ['--ink-2', '#55606A'],
    ['--accent', '#0E6655'],
    ['--accent-ink', '#FFFFFF'],
    ['--accent-soft', '#E1EFEA'],
    ['--pos', '#1B7A4B'],
    ['--neg', '#B14A1B'],
    ['--info', '#2F6FD0'],
    ['--cel', '#6A4CE2'],
    ['--s-blue', '#2F6FD0'],
    ['--s-teal', '#0E9E85'],
    ['--s-violet', '#6A4CE2'],
    ['--s-amber', '#C98500'],
    ['--s-magenta', '#D9578F'],
    ['--s-green', '#3A8F2E'],
    ['--pix', '#0A8EA0'],
    ['--card', '#6A4CE2'],
    ['--meta', '#B9C0C6'],
    ['--mark', '#15191C'],
    // Tema escuro
    ['--page', '#0B0E10'],
    ['--surface', '#161B1F'],
    ['--sunken', '#1F262B'],
    ['--accent', '#4CC3AE'],
    ['--pos', '#5CC98A'],
    ['--neg', '#F08A55'],
    ['--s-blue', '#4A8DEB'],
    ['--s-green', '#4FAE45'],
    // Espaços, raios e toque
    ['--sp-1', '4px'],
    ['--sp-2', '8px'],
    ['--sp-3', '12px'],
    ['--sp-4', '16px'],
    ['--sp-5', '20px'],
    ['--sp-6', '24px'],
    ['--sp-8', '32px'],
    ['--r-sm', '8px'],
    ['--r-md', '10px'],
    ['--r-lg', '16px'],
    ['--r-full', '999px'],
    ['--touch', '44px'],
  ];
  for (const [name, val] of expected) {
    assert.match(tokens, new RegExp(`${name}\\s*:\\s*${val.replace('#', '#')}`, 'i'), `Token ${name}: ${val} ausente`);
  }
  assert.match(tokens, /--font-ui:\s*Inter,/);
  assert.match(tokens, /--font-num:\s*'Space Grotesk'/);
  assert.match(tokens, /font-variant-numeric:\s*tabular-nums/);
});

test('DS v3: index.html carrega Inter + Space Grotesk com fallback e css/app.css preserva safe areas, 16px mobile e zero overflow', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'src/styles/app.css'), 'utf8');

  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /fonts\.googleapis\.com[\s\S]*Inter[\s\S]*Space\+Grotesk/);
  assert.match(css, /overflow-x:\s*clip/);
  assert.match(css, /\.scroll-x\s*\{[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /input,\s*select,\s*textarea\s*\{[\s\S]*font-size:\s*16px/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /\.swatch\.custom\s*\{/);
  assert.match(css, /\.lgrid\s*\{/);
  assert.match(css, /\.rep\s*\{/);
  assert.match(css, /\.own\s*\{/);
  assert.match(css, /\.sheet-panel\s*\{/);

  const { attachSheetDragDismiss } = await import('../src/shared/modal.ts');
  assert.equal(typeof attachSheetDragDismiss, 'function');
});

test('DS v3: DESIGN.md, biblioteca SVG icons.js e tela #design existem e expõem os primitivos do sistema', async () => {
  const designMd = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  assert.match(designMd, /Design System v3/i);
  assert.match(designMd, /#0E6655/);
  assert.match(designMd, /Space Grotesk/);

  const { icon, ICON_NAMES, GOOGLE_LOGO_SVG } = await import('../src/shared/icons.ts');
  assert.ok(ICON_NAMES.length >= 25);
  assert.match(icon('home', 18), /<svg/);
  assert.match(GOOGLE_LOGO_SVG, /<svg/);

  const { DesignView } = await import('../src/features/design/DesignView.tsx');
  assert.equal(typeof DesignView, 'function');
});
