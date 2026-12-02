import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createPwaInstaller } from '../js/shared/pwa-install.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `PNG inválido: ${filePath}`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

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

test('F3: manifest.json e index.html definem ícones PNG 180, 192, 512 e 512 maskable sem segredos em js/config.js', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.name && manifest.short_name && manifest.start_url && manifest.theme_color && manifest.background_color);

  const icon192 = manifest.icons.find((i) => i.sizes === '192x192' && i.type === 'image/png');
  const icon512 = manifest.icons.find((i) => i.sizes === '512x512' && i.type === 'image/png' && !String(i.purpose || '').includes('maskable'));
  const iconMask = manifest.icons.find((i) => i.sizes === '512x512' && i.type === 'image/png' && String(i.purpose || '').includes('maskable'));
  assert.ok(icon192, 'Ícone PNG 192x192 ausente no manifest');
  assert.ok(icon512, 'Ícone PNG 512x512 ausente no manifest');
  assert.ok(iconMask, 'Ícone PNG 512x512 maskable ausente no manifest');

  assert.deepEqual(readPngSize(path.join(ROOT, icon192.src.replace(/^\.\//, ''))), { width: 192, height: 192 });
  assert.deepEqual(readPngSize(path.join(ROOT, icon512.src.replace(/^\.\//, ''))), { width: 512, height: 512 });
  assert.deepEqual(readPngSize(path.join(ROOT, iconMask.src.replace(/^\.\//, ''))), { width: 512, height: 512 });

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /apple-touch-icon[^>]*icon-180\.png/);
  assert.deepEqual(readPngSize(path.join(ROOT, 'assets/icons/icon-180.png')), { width: 180, height: 180 });

  const cfg = fs.readFileSync(path.join(ROOT, 'src/config.ts'), 'utf8');
  assert.equal(/client_secret\s*[:=]|AIza[0-9A-Za-z_-]{20}|GOCSPX-[0-9A-Za-z_-]+/i.test(cfg), false, 'Nenhum segredo deve existir em src/config.ts');
});

test('F3: createPwaInstaller gerencia standalone, Android beforeinstallprompt, iOS Safari e dispensa', async () => {
  const listeners = new Map();
  let prompted = false;
  const fakeWin = {
    innerWidth: 390,
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/125.0 Mobile', standalone: false },
    matchMedia: (q) => ({ matches: q.includes('standalone') ? false : false }),
    addEventListener: (ev, fn) => listeners.set(ev, fn),
  };
  const storage = createMemoryStorage();
  const pwa = createPwaInstaller({ win: fakeWin, storage });

  assert.equal(pwa.isStandalone(), false);
  assert.equal(pwa.shouldShowTopBanner(), true);

  // Simula beforeinstallprompt do Chrome Android
  const fakeEvent = {
    preventDefault() {},
    async prompt() { prompted = true; },
    userChoice: Promise.resolve({ outcome: 'accepted' }),
  };
  listeners.get('beforeinstallprompt')(fakeEvent);
  assert.equal(pwa.canPromptAndroid(), true);
  const res = await pwa.triggerInstall();
  assert.equal(prompted, true);
  assert.equal(res, 'prompted');

  // Dispensa banner
  pwa.dismissBanner();
  assert.equal(pwa.shouldShowTopBanner(), false);

  // iOS Safari retorna guia ilustrado
  const iosWin = {
    innerWidth: 390,
    navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile Safari/604.1', standalone: false },
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
  };
  const pwaIos = createPwaInstaller({ win: iosWin, storage: createMemoryStorage() });
  assert.equal(pwaIos.isIosSafari(), true);
  assert.equal(await pwaIos.triggerInstall(), 'ios-guide');

  // Standalone oculta tudo
  const installedWin = {
    innerWidth: 390,
    navigator: { userAgent: 'Chrome Mobile', standalone: true },
    matchMedia: (q) => ({ matches: q.includes('standalone') }),
    addEventListener: () => {},
  };
  const pwaInstalled = createPwaInstaller({ win: installedWin, storage: createMemoryStorage() });
  assert.equal(pwaInstalled.isStandalone(), true);
  assert.equal(pwaInstalled.shouldShowTopBanner(), false);
});
