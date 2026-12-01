import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { recipeCost } from '../src/services/ledger.js';
import { createFakeSupabase, FAKE_URL } from './fake-supabase.js';
import { createPhotoStore, sniffImage } from '../src/services/photos.js';

// Storage falso: acepta crear el balde y subir archivos.
const uploads = [];
const storageFetch = async (input, init = {}) => {
  const url = String(input);
  if (url.endsWith('/storage/v1/bucket')) return new Response('{}', { status: 200 });
  uploads.push({ url, type: init.headers?.['Content-Type'] });
  return new Response('{}', { status: 200 });
};
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(20)]);

let server;
let base;
let supa;
let cookie;

before(async () => {
  supa = createFakeSupabase();
  const photos = createPhotoStore({ url: FAKE_URL, serviceKey: 'sb_secret_prueba', fetchImpl: storageFetch });
  server = createApp({ accounts: supa.accounts(), ledger: supa.ledger(), photos, adminEmails: ['admin@pizpireta.co'] }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const t = supa.googleUser('admin@pizpireta.co');
  cookie = `llv_at=${t.access_token}; llv_rt=${t.refresh_token}`;
});
after(() => server.close());

const call = (path, { method = 'GET', body } = {}) => fetch(`${base}/api/admin${path}`, {
  method,
  headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});

test('Crear la ficha de un llavero del catálogo: el nombre sale del catálogo', async () => {
  const res = await call('/recetas', {
    method: 'POST',
    body: {
      producto: 'pollito-rana',
      nombre: '',
      materiales: [
        { material: 'Limpiapipas', color: 'Amarillo', cantidad: '4', unidad: '', costo: '150' },
        { material: 'Limpiapipas', color: 'Verde neón', cantidad: 2, costo: 150 },
        { material: 'Ojitos', cantidad: 2, unidad: 'unidades', costo: '' },
      ],
    },
  });
  assert.equal(res.status, 201);
  const r = await res.json();
  assert.equal(r.nombre, 'Pollito Rana');
  assert.equal(r.materiales[0].unidad, 'unidades');
  assert.equal(r.materiales[0].cantidad, 4);
  assert.equal(r.materiales[2].costo, null, 'sin precio queda vacío');
  assert.equal(recipeCost(r.materiales), 900);
});

test('Un llavero nuevo (fuera del catálogo) necesita nombre y materiales', async () => {
  const noName = await call('/recetas', { method: 'POST', body: { producto: 'general', materiales: [{ material: 'Pompón', cantidad: 1 }] } });
  assert.equal((await noName.json()).field, 'nombre');
  const noMats = await call('/recetas', { method: 'POST', body: { nombre: 'Gatito', materiales: [] } });
  assert.equal((await noMats.json()).field, 'materiales');
  const badQty = await call('/recetas', { method: 'POST', body: { nombre: 'Gatito', materiales: [{ material: 'Pompón', cantidad: 0 }] } });
  assert.equal(badQty.status, 400);

  const ok = await call('/recetas', { method: 'POST', body: { producto: 'general', nombre: 'Gatito naranja', materiales: [{ material: 'Limpiapipas', color: 'Naranja', cantidad: 5 }] } });
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).producto_id, null);
});

test('Las fichas llegan con las cuentas, ordenadas por nombre, y se pueden corregir y borrar', async () => {
  const data = await (await call('/cuentas')).json();
  assert.deepEqual(data.recetas.map((r) => r.nombre), ['Gatito naranja', 'Pollito Rana']);
  const gatito = data.recetas[0];
  const put = await call(`/recetas/${gatito.id}`, { method: 'PUT', body: { nombre: 'Gatito naranja', materiales: [{ material: 'Limpiapipas', color: 'Naranja', cantidad: 6, costo: 100 }] } });
  assert.equal((await put.json()).materiales[0].cantidad, 6);
  assert.equal((await call(`/recetas/${gatito.id}`, { method: 'DELETE' })).status, 204);
  assert.equal(supa.tables.recetas.length, 1);
});

test('Si falta la tabla de fichas, el resto del panel sigue funcionando', async () => {
  const saved = supa.tables.recetas;
  delete supa.tables.recetas;
  const res = await call('/cuentas');
  supa.tables.recetas = saved;
  assert.equal(res.status, 200);
  assert.equal((await res.json()).recetas, null);
});

test('Subir la foto de una ficha: solo imágenes de verdad, y la ficha solo acepta fotos de su balde', async () => {
  const up = (body, type) => fetch(`${base}/api/admin/fotos`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': type }, body });
  const bad = await up(Buffer.from('<script>alert(1)</script>'), 'image/png');
  assert.equal(bad.status, 400, 'un archivo que no es imagen se rechaza aunque diga image/png');
  const res = await up(WEBP, 'image/webp');
  assert.equal(res.status, 201);
  const { url } = await res.json();
  assert.match(url, /^https:\/\/proyecto-falso\.supabase\.co\/storage\/v1\/object\/public\/fichas\/[a-f0-9]{32}\.webp$/);
  assert.equal(uploads.at(-1).type, 'image/webp');

  const mats = [{ material: 'Limpiapipas', cantidad: 1 }];
  const ok = await call('/recetas', { method: 'POST', body: { nombre: 'Osito', foto: url, materiales: mats } });
  assert.equal((await ok.json()).foto, url);
  const evil = await call('/recetas', { method: 'POST', body: { nombre: 'Osito', foto: 'https://malo.example/x.webp', materiales: mats } });
  assert.equal((await evil.json()).field, 'foto');
  assert.equal(sniffImage(Buffer.from('hola mundo, nada')), null);
});

test('Un llavero nuevo entra solo a las cuentas: compras, ventas, resumen y precio de venta', async () => {
  const created = await (await call('/recetas', { method: 'POST', body: { nombre: 'Gatito', precio: 7000, materiales: [{ material: 'Limpiapipas', color: 'Naranja', cantidad: 5, costo: 100 }] } })).json();
  const id = `ficha-${created.id}`;
  let data = await (await call('/cuentas')).json();
  const gatito = data.productos.find((p) => p.id === id);
  assert.deepEqual([gatito.nombre, gatito.precio, gatito.ficha], ['Gatito', 7000, true]);

  assert.equal((await call('/compras', { method: 'POST', body: { producto: id, elemento: 'Limpiapipas naranja', cantidad: 20, total: 2000 } })).status, 201);
  assert.equal((await call('/ventas', { method: 'POST', body: { producto: id, cantidad: 2, total: 14000 } })).status, 201);
  assert.equal((await (await call('/ventas', { method: 'POST', body: { producto: 'ficha-999999', cantidad: 1, total: 1 } })).json()).field, 'producto');

  data = await (await call('/cuentas')).json();
  const row = data.resumen.porProducto.find((r) => r.producto === id);
  assert.deepEqual([row.nombre, row.invertido, row.recibido, row.ganancia, row.vendidos], ['Gatito', 2000, 14000, 12000, 2]);

  const del = await call(`/recetas/${created.id}`, { method: 'DELETE' });
  assert.equal(del.status, 409, 'con compras o ventas no se borra');
  assert.equal((await del.json()).code, 'ficha_en_uso');
});

test('Una ficha del catálogo no guarda precio propio (usa el del catálogo)', async () => {
  const r = await (await call('/recetas', { method: 'POST', body: { producto: 'abeja', precio: 9999, materiales: [{ material: 'Ojitos', cantidad: 2 }] } })).json();
  assert.equal(r.precio, null);
  assert.equal(r.nombre, 'Abeja');
});
