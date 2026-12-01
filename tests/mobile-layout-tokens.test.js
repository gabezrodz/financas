import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('F2: css/tokens.css define escala fixa de espaçamentos (4, 8, 12, 16, 24, 32 px) e toque >= 44px', () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'css/tokens.css'), 'utf8');
  const expected = [
    ['--sp-1', '4px'],
    ['--sp-2', '8px'],
    ['--sp-3', '12px'],
    ['--sp-4', '16px'],
    ['--sp-5', '24px'],
    ['--sp-6', '32px'],
    ['--touch-min', '44px'],
  ];
  for (const [name, val] of expected) {
    assert.match(tokens, new RegExp(`${name}\\s*:\\s*${val}`), `Token ${name}: ${val} ausente`);
  }
  assert.match(tokens, /font-variant-numeric:\s*tabular-nums/);
});

test('F2: index.html e css/app.css garantem safe areas iOS, inputs 16px e zero rolagem horizontal', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');

  assert.match(html, /viewport-fit=cover/);
  assert.match(css, /overflow-x:\s*clip/);
  assert.match(css, /\.scroll-x\s*\{[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /input,\s*select,\s*textarea\s*\{[\s\S]*font-size:\s*16px/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /padding:\s*var\(--sp-4\)/);
});

test('F7: visual Apple/iOS em mobile e desktop usa fonte de sistema, materiais translúcidos e preserva paleta atual', async () => {
  const tokens = fs.readFileSync(path.join(ROOT, 'css/tokens.css'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  assert.match(tokens, /--font-sans:\s*-apple-system,\s*BlinkMacSystemFont/);
  assert.match(tokens, /--font-display:\s*-apple-system,\s*BlinkMacSystemFont/);
  assert.match(tokens, /--accent:\s*#0F6B5F/);
  assert.match(tokens, /--bg:\s*#F4F5F2/);
  assert.match(tokens, /--bg:\s*#0F1214/);
  assert.doesNotMatch(html, /fonts\.googleapis\.com/);

  assert.match(css, /backdrop-filter:\s*blur\(20px\)\s*saturate\(180%\)/);
  assert.match(css, /prefers-reduced-transparency:\s*reduce/);
  assert.match(css, /\.sheet-panel\s*\{/);

  const { attachSheetDragDismiss } = await import('../js/shared/modal.js');
  assert.equal(typeof attachSheetDragDismiss, 'function');
});
