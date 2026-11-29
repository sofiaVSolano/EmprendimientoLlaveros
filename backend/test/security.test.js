import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, isPublicFrontendPath } from '../src/app.js';
import { createAccounts } from '../src/services/accounts.js';

let server;
let base;

before(async () => {
  server = createApp({ accounts: createAccounts({}) }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const status = async (path, init) => (await fetch(`${base}${path}`, init)).status;

test('Solo se publican los archivos del sitio (lista blanca)', async () => {
  for (const path of ['/', '/index.html', '/css/main.css', '/js/main.js', '/js/components/catalog.js', '/assets/sprite.svg', '/assets/textures/felt.svg']) {
    assert.equal(await status(path), 200, path);
  }
  for (const path of ['/package.json', '/tools/build-assets.mjs', '/tools/check-contrast.mjs', '/DESIGN-SYSTEM.md', '/.env', '/README.md']) {
    assert.equal(await status(path), 404, path);
  }
});

test('Rutas con trucos de recorrido de directorios se rechazan', () => {
  for (const p of ['/js/../tools/build-assets.mjs', '/css/..%2fpackage.json', '//etc/passwd', '/js\main.js', '/assets/../package.json']) {
    assert.equal(isPublicFrontendPath(p), false, p);
  }
  assert.equal(isPublicFrontendPath('/design-system', false), false);
  assert.equal(isPublicFrontendPath('/design-system', true), true);
});

test('Las respuestas de texto viajan comprimidas', async () => {
  const res = await fetch(`${base}/css/components.css`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(res.headers.get('content-encoding'), 'gzip');
});

test('Sin CORS: otro sitio no recibe permiso para usar la API', async () => {
  const res = await fetch(`${base}/api/products`, { headers: { Origin: 'https://otro-sitio.com' } });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('Las imágenes traen tamaño real y variantes responsivas', async () => {
  const { products } = await (await fetch(`${base}/api/products`)).json();
  for (const img of products.flatMap((p) => p.images)) {
    assert.ok(img.width > 0 && img.height > 0, img.src);
    assert.match(img.srcset, /-160\.webp 160w, .*-480\.webp 480w, .*\.webp \d+w$/, img.src);
    for (const candidate of img.srcset.split(', ').map((c) => c.split(' ')[0])) {
      assert.equal(await status(candidate), 200, candidate);
    }
  }
});

test('Límite de solicitudes: demasiados pedidos seguidos reciben 429', async () => {
  const body = JSON.stringify({ items: [{ productId: 'abeja', quantity: 1 }] });
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body };
  const codes = [];
  for (let i = 0; i < 32; i++) codes.push(await status('/api/orders', init));
  assert.ok(codes.slice(0, 30).every((c) => c === 200));
  assert.equal(codes.at(-1), 429);
});
