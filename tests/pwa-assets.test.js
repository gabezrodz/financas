import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('todos os assets listados em sw.js PRECACHE_ASSETS existem no disco', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const match = sw.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(match, 'PRECACHE_ASSETS não encontrado em sw.js');
  const assets = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((a) => a !== './');
  assert.ok(assets.length >= 20);
  for (const rel of assets) {
    const full = path.join(ROOT, rel.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(full), true, `Asset ausente para precache PWA: ${rel}`);
  }
});

test('manifest.json é JSON válido com ícones existentes e sem segredos em js/config.js', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const full = path.join(ROOT, icon.src.replace(/^\.\//, ''));
    assert.equal(fs.existsSync(full), true, `Ícone ausente: ${icon.src}`);
  }
  const cfg = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
  assert.equal(/client_secret\s*[:=]|AIza[0-9A-Za-z_-]{20}|GOCSPX-[0-9A-Za-z_-]+/i.test(cfg), false, 'Nenhum segredo deve existir em js/config.js');
});
