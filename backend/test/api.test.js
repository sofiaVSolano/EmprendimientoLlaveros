import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createAccounts } from '../src/services/accounts.js';
import { buildWhatsappLink } from '../src/services/whatsapp.js';
import { business } from '../src/config/business.js';

let server;
let base;

before(async () => {
  server = createApp({ accounts: createAccounts({}) }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = (path, body) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('GET /api/products lista el catálogo real', async () => {
  const res = await fetch(`${base}/api/products`);
  assert.equal(res.status, 200);
  const { products } = await res.json();
  assert.deepEqual(products.map((p) => p.id), ['pollito-rana', 'pinguino', 'abeja', 'pato', 'reno-exotico', 'reno-macho', 'reno-hembra', 'papa-noel', 'mama-noel', 'perro', 'vaca']);
  // Todos usan el precio central, salvo la Vaca, que tiene precio propio.
  assert.ok(products.every((p) => p.price === (p.id === 'vaca' ? 6000 : 5000)), 'precios del catálogo');
  // Colección: los exóticos salen en su propia sección; el resto son clásicos.
  assert.deepEqual(
    products.map((p) => p.collection),
    ['clasicos', 'clasicos', 'clasicos', 'clasicos', 'exoticos', 'clasicos', 'clasicos', 'clasicos', 'clasicos', 'clasicos', 'clasicos'],
  );
});

test('Cada producto trae su enlace de pedido con el mensaje exacto', async () => {
  const { products } = await (await fetch(`${base}/api/products`)).json();
  // Los que tienen opciones (llavero / prendedor) se prueban aparte.
  for (const p of products.filter((x) => !x.options.length)) {
    const url = new URL(p.orderUrl);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.host, 'wa.me');
    assert.equal(url.pathname, '/573128186817');
    assert.equal(url.searchParams.get('text'), `¡Hola! Me interesa pedir el llavero ${p.name}. ¿Está disponible?`);
  }
});

test('Los mensajes se codifican de forma segura en la URL', () => {
  const tricky = '¡Hola! Ñandú & café #1 ¿50% + más? 🌼\nlínea 2 = sí';
  const url = buildWhatsappLink(tricky);
  const query = url.split('?')[1];
  // Ni espacios, ni saltos de línea, ni & / # / + sin codificar dentro del texto.
  assert.doesNotMatch(query.slice('text='.length), /[\s&#+?=]/);
  assert.equal(new URL(url).searchParams.get('text'), tricky);
  assert.equal(decodeURIComponent(query.slice('text='.length)), tricky);
});

test('Precio central y mensajes del negocio salen de config/business.js', async () => {
  const data = await (await fetch(`${base}/api/config`)).json();
  assert.equal(data.defaultPrice, business.defaultPrice);
  assert.equal(business.whatsappNumber, '573128186817');
});

test('GET /api/config expone el enlace de contacto con el número central', async () => {
  const data = await (await fetch(`${base}/api/config`)).json();
  assert.match(data.contactUrl, /^https:\/\/wa\.me\/573128186817\?text=/);
  assert.equal(
    decodeURIComponent(data.quoteUrl.split('text=')[1]),
    '¡Hola! Me gustaría cotizar un llavero personalizado. Tengo una idea que quisiera compartirles.',
  );
  assert.equal(data.whatsappDisplay, '+57 312 818 6817');
});

test('POST /api/orders calcula el total en el servidor', async () => {
  const res = await post('/api/orders', {
    items: [
      { productId: 'pinguino', quantity: 2 },
      { productId: 'abeja', quantity: 1, price: 1 },
      { productId: 'pinguino', quantity: 1 },
    ],
    customer: { name: 'Ana', city: 'Medellín' },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.total, 20000);
  assert.equal(data.units, 4);
  assert.match(data.url, /^https:\/\/wa\.me\/573128186817\?text=/);
  const text = decodeURIComponent(data.url.split('text=')[1]);
  assert.match(text, /^¡Hola! Me interesa pedir estos llaveros:/);
  assert.match(text, /3 × Pingüino/);
  assert.match(text, /Mi nombre: Ana/);
});

test('Papá Noel y Mamá Noel se piden de llavero o de prendedor', async () => {
  const { products } = await (await fetch(`${base}/api/products`)).json();
  const papa = products.find((p) => p.id === 'papa-noel');
  assert.deepEqual(papa.options.map((o) => o.id), ['llavero', 'prendedor']);
  const text = (url) => decodeURIComponent(url.split('text=')[1]);
  assert.equal(text(papa.orderUrl), '¡Hola! Me interesa pedir Papá Noel como llavero (con argolla). ¿Está disponible?');
  assert.match(text(papa.options[1].orderUrl), /Papá Noel como prendedor \(con gancho para la ropa\)/);
  // Los demás no traen opciones y su mensaje no cambia.
  const abeja = products.find((p) => p.id === 'abeja');
  assert.deepEqual(abeja.options, []);
  assert.match(text(abeja.orderUrl), /pedir el llavero Abeja\./);

  const res = await post('/api/orders', {
    items: [
      { productId: 'papa-noel', option: 'prendedor', quantity: 2 },
      { productId: 'papa-noel', option: 'llavero', quantity: 1 },
      { productId: 'mama-noel', quantity: 1 },
      { productId: 'papa-noel', option: 'prendedor', quantity: 1 },
    ],
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.units, 5);
  assert.match(data.message, /3 × Papá Noel — prendedor \(con gancho para la ropa\)/);
  assert.match(data.message, /1 × Papá Noel — llavero \(con argolla\)/);
  assert.match(data.message, /1 × Mamá Noel — llavero \(con argolla\)/);

  assert.equal((await post('/api/orders', { items: [{ productId: 'papa-noel', option: 'iman', quantity: 1 }] })).status, 400);
});

test('POST /api/orders rechaza productos inexistentes y cantidades inválidas', async () => {
  assert.equal((await post('/api/orders', { items: [{ productId: 'unicornio', quantity: 1 }] })).status, 400);
  assert.equal((await post('/api/orders', { items: [{ productId: 'abeja', quantity: 0 }] })).status, 400);
  assert.equal((await post('/api/orders', { items: [{ productId: 'abeja', quantity: 1.5 }] })).status, 400);
  assert.equal((await post('/api/orders', { items: [] })).status, 400);
});

test('POST /api/orders rechaza JSON mal formado', async () => {
  const res = await post('/api/orders', '{nope');
  assert.equal(res.status, 400);
  assert.ok((await res.json()).error);
});

test('POST /api/custom-orders arma el mensaje y limpia caracteres de control', async () => {
  const res = await post('/api/custom-orders', {
    idea: 'Un gatito naranja\u0000 con lazo rosado',
    colors: ['Naranja', 'Rosado', 'Naranja'],
    quantity: 3,
  });
  assert.equal(res.status, 200);
  const { message } = await res.json();
  assert.match(message, /^¡Hola! Me gustaría cotizar un llavero personalizado\. Esta es mi idea:\n\nUn gatito naranja con lazo rosado\n/);
  assert.match(message, /Colores: Naranja, Rosado\n/);
  assert.match(message, /Cantidad: 3/);
});

test('POST /api/custom-orders exige describir la idea', async () => {
  const res = await post('/api/custom-orders', { idea: 'gato' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).field, 'idea');
});

test('Cabeceras de seguridad presentes', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('Rutas desconocidas devuelven 404', async () => {
  assert.equal((await fetch(`${base}/api/nada`)).status, 404);
  assert.equal((await fetch(`${base}/media/../src/config/index.js`)).status, 404);
});
