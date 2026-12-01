import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createAccounts } from '../src/services/accounts.js';
import { createLedger, inventory, summarize, todayIn } from '../src/services/ledger.js';
import { createFakeSupabase } from './fake-supabase.js';

let server;
let base;
let supa;
let adminCookie;
let otherCookie;

const cookieFrom = (tokens) => `llv_at=${tokens.access_token}; llv_rt=${tokens.refresh_token}`;

before(async () => {
  supa = createFakeSupabase();
  server = createApp({ accounts: supa.accounts(), ledger: supa.ledger(), adminEmails: ['Dueña@Pizpireta.co'] }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  adminCookie = cookieFrom(supa.googleUser('dueña@pizpireta.co'));
  otherCookie = cookieFrom(supa.googleUser('cliente@correo.co'));
});
after(() => server.close());

const call = (path, { method = 'GET', body, cookie = adminCookie, headers = {} } = {}) => fetch(`${base}/api/admin${path}`, {
  method,
  headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
  body: body ? JSON.stringify(body) : undefined,
});

test('Sin sesión o con una cuenta que no es admin, no se ven las cuentas', async () => {
  const anon = await call('/me', { cookie: '' });
  assert.deepEqual(await anon.json(), { user: null, admin: false });
  assert.equal((await call('/cuentas', { cookie: '' })).status, 401);

  const other = await call('/cuentas', { cookie: otherCookie });
  assert.equal(other.status, 403);
  assert.equal((await other.json()).code, 'no_admin');
  assert.equal((await call('/ventas', { method: 'POST', cookie: otherCookie, body: { producto: 'abeja', cantidad: 1, total: 1 } })).status, 403);
  assert.equal(supa.tables.ventas.length, 0);
});

test('La administradora entra (el correo no distingue mayúsculas)', async () => {
  const res = await call('/me');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { user: { email: 'dueña@pizpireta.co' }, admin: true });
});

test('Una compra de material pide qué es, cuánto y cuánto pagaste', async () => {
  const sin = await call('/compras', { method: 'POST', body: { cantidad: 10, total: 1000 } });
  assert.equal(sin.status, 400);
  assert.equal((await sin.json()).field, 'elemento');
  const cero = await call('/compras', { method: 'POST', body: { elemento: 'Ojitos', cantidad: 0, total: 1000 } });
  assert.equal((await cero.json()).field, 'cantidad');
  assert.equal(supa.tables.compras.length, 0);
});

test('El costo sale de la ficha de cada llavero × los vendidos', async () => {
  // Ficha del Pollito Rana: 3 limpiapipas a 200 + 2 ojitos a 150 = 900 por llavero.
  const ficha = await call('/recetas', { method: 'POST', body: { producto: 'pollito-rana', materiales: [
    { material: 'Limpiapipas', color: 'Amarillo', cantidad: 3, costo: 200 },
    { material: 'Ojitos', cantidad: 2, costo: 150 },
  ] } });
  assert.equal(ficha.status, 201);
  const venta = await call('/ventas', { method: 'POST', body: { producto: 'pollito-rana', cantidad: 3, total: 15000, cliente: 'Ana' } });
  assert.equal(venta.status, 201);
  assert.equal((await venta.json()).fecha, todayIn(), 'sin fecha, usa la de hoy');
  await call('/ventas', { method: 'POST', body: { producto: 'general', descripcion: 'Gatito con lazo', cantidad: 1, total: 9000 } });
  await call('/ventas', { method: 'POST', body: { producto: 'abeja', cantidad: 1, total: 5000 } });

  const data = await (await call('/cuentas')).json();
  assert.deepEqual(data.compras, []);
  assert.equal(data.inventario.invertido, 0);
  assert.equal(data.ventas.length, 3);
  assert.ok(data.productos.some((p) => p.id === 'pollito-rana' && p.precio === 5000));
  const pollito = data.resumen.porProducto.find((r) => r.producto === 'pollito-rana');
  assert.deepEqual([pollito.costoUnitario, pollito.costo, pollito.recibido, pollito.ganancia, pollito.vendidos], [900, 2700, 15000, 12300, 3]);
  const general = data.resumen.porProducto.find((r) => r.producto === 'general');
  assert.deepEqual([general.costo, general.recibido], [0, 9000]);
  assert.deepEqual(
    { costo: data.resumen.costo, recibido: data.resumen.recibido, ganancia: data.resumen.ganancia, vendidos: data.resumen.vendidos },
    { costo: 2700, recibido: 29000, ganancia: 26300, vendidos: 5 },
  );
  assert.deepEqual(data.resumen.sinCosto, ['Abeja'], 'avisa de los vendidos sin ficha');
});

test('Corregir y borrar un registro', async () => {
  const [row] = supa.tables.ventas;
  const put = await call(`/ventas/${row.id}`, { method: 'PUT', body: { producto: 'pollito-rana', cantidad: 2, total: 10000 } });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).total, 10000);

  assert.equal((await call(`/ventas/${row.id}`, { method: 'DELETE' })).status, 204);
  assert.equal((await call(`/ventas/${row.id}`, { method: 'DELETE' })).status, 404, 'ya no existe');
  assert.equal((await call('/ventas/abc', { method: 'DELETE' })).status, 404);
});

test('Valida lo que llega del formulario', async () => {
  const cases = [
    [{ producto: 'abeja', cantidad: 0, total: 1 }, 'cantidad'],
    [{ producto: 'abeja', cantidad: 1, total: -5 }, 'total'],
    [{ producto: 'abeja', cantidad: 1, total: 'mucho' }, 'total'],
    [{ producto: 'no-existe', cantidad: 1, total: 1 }, 'producto'],
    [{ producto: 'abeja', cantidad: 1, total: 1, fecha: '2999-01-01' }, 'fecha'],
    [{ producto: 'abeja', cantidad: 1, total: 1, fecha: '30/11/2026' }, 'fecha'],
  ];
  for (const [body, field] of cases) {
    const res = await call('/ventas', { method: 'POST', body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal((await res.json()).field, field);
  }
  const sale = await call('/ventas', { method: 'POST', body: { producto: 'general', cantidad: 1, total: 5000 } });
  assert.equal((await sale.json()).field, 'descripcion', 'un personalizado necesita descripción');
  const half = await call('/ventas', { method: 'POST', body: { producto: 'abeja', cantidad: 1.5, total: 5000 } });
  assert.equal((await half.json()).field, 'cantidad');
});

test('Otro sitio no puede escribir con la sesión de la administradora (CSRF)', async () => {
  const res = await call('/ventas', { method: 'POST', headers: { Origin: 'https://malo.example', 'Sec-Fetch-Site': 'cross-site' }, body: { producto: 'abeja', cantidad: 1, total: 1 } });
  assert.equal(res.status, 403);
});

test('Sin ADMIN_EMAILS o sin Supabase, el panel avisa que no está configurado', async () => {
  const s = createApp({ accounts: createAccounts({}), ledger: createLedger({}), adminEmails: [] }).listen(0);
  await new Promise((r) => s.once('listening', r));
  const res = await fetch(`http://127.0.0.1:${s.address().port}/api/admin/me`);
  s.close();
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'admin_no_configurado');
});

test('La página /admin se sirve sin indexar', async () => {
  const res = await fetch(`${base}/admin`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('x-robots-tag'), /noindex/);
  assert.match(await res.text(), /data-login-form/);
  assert.equal((await fetch(`${base}/js/admin.js`)).status, 200);
  assert.equal((await fetch(`${base}/css/admin.css`)).status, 200);
});

test('JS y CSS siempre se revalidan (tras publicar no se mezcla un script viejo con la página nueva)', async () => {
  for (const file of ['/js/admin.js', '/css/admin.css', '/js/main.js']) {
    assert.equal((await fetch(`${base}${file}`)).headers.get('cache-control'), 'no-cache', file);
  }
});

test('Google puede volver al panel', async () => {
  const res = await fetch(`${base}/api/auth/google?volver=admin`, { redirect: 'manual' });
  assert.match(decodeURIComponent(res.headers.get('location')), /redirect_to=http:\/\/127\.0\.0\.1:\d+\/admin$/);
});

test('summarize: los llaveros sin movimientos aparecen en cero', () => {
  const r = summarize([], [], [{ id: 'a', name: 'A' }]);
  assert.deepEqual(r.porProducto, [{ producto: 'a', nombre: 'A', costoUnitario: null, costo: 0, recibido: 0, propinas: 0, vendidos: 0, ganancia: 0 }]);
  assert.equal(r.ganancia, 0);
});

test('El menú de la cuenta sabe quién es administradora (para mostrar «Mis cuentas»)', async () => {
  const me = (cookie) => fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } }).then((r) => r.json());
  assert.equal((await me(adminCookie)).user.admin, true);
  assert.equal((await me(otherCookie)).user.admin, undefined);
});

test('inventory: lo que queda, para cuántos alcanza y cuánto falta para recuperar', () => {
  const products = [{ id: 'pollito', name: 'Pollito', price: 5000 }, { id: 'gato', name: 'Gato', price: 8000 }];
  const recetas = [
    { id: 1, producto_id: 'pollito', materiales: [
      { material: 'Limpiapipas', color: 'Amarillo', cantidad: 3, unidad: 'unidades' },
      { material: 'Ojitos', color: '', cantidad: 2, unidad: 'unidades' },
    ] },
    { id: 2, producto_id: 'gato', materiales: [
      { material: 'Limpiapipas', color: 'Naranja', cantidad: 4, unidad: 'unidades' },
      { material: 'Ojitos', color: 'Verde', cantidad: 2, unidad: 'unidad' },
    ] },
  ];
  const compras = [
    { fecha: '2026-11-10', elemento: 'limpiapipas ', color: 'amarillo', cantidad: 100, unidad: 'unidades', total: 20000 },
    { fecha: '2026-11-12', elemento: 'Ojítos', color: '', cantidad: 50, unidad: 'unidad', total: 10000 },
  ];
  const ventas = [
    { fecha: '2026-11-01', producto_id: 'pollito', cantidad: 5, total: 25000 }, // antes de comprar: no gasta
    { fecha: '2026-11-15', producto_id: 'pollito', cantidad: 4, total: 20000, propina: 1000 },
  ];
  const inv = inventory(compras, recetas, ventas, products);
  const lp = inv.materiales.find((m) => m.material.startsWith('limpia'));
  const oj = inv.materiales.find((m) => m.material === 'Ojítos');
  assert.deepEqual([lp.comprado, lp.usado, lp.quedan, lp.precioUnidad], [100, 12, 88, 200]);
  assert.deepEqual([oj.usado, oj.quedan], [8, 42], 'los ojitos sin color sirven para cualquiera');
  const pollito = inv.llaveros.find((l) => l.producto === 'pollito');
  assert.deepEqual([pollito.alcanza, pollito.limita, pollito.faltan], [21, 'Ojitos', []]);
  const gato = inv.llaveros.find((l) => l.producto === 'gato');
  assert.deepEqual([gato.alcanza, gato.faltan], [0, ['Limpiapipas Naranja']]);
  assert.deepEqual([inv.invertido, inv.recibido, inv.desde, inv.falta], [30000, 21000, '2026-11-10', 9000]);
});

test('inventory: sin compras no hay inversión que recuperar', () => {
  const inv = inventory(null, [], [{ fecha: '2026-11-01', producto_id: null, cantidad: 1, total: 5000 }], []);
  assert.deepEqual([inv.invertido, inv.recibido, inv.falta, inv.materiales, inv.llaveros], [0, 0, 0, [], []]);
});

test('Una compra puede traer varios materiales de una vez', async () => {
  const before = supa.tables.compras.length;
  const bad = await call('/compras', { method: 'POST', body: { fecha: '2026-11-20', items: [
    { elemento: 'Pompón', cantidad: 20, total: 4000 },
    { elemento: 'Cadena', cantidad: 0, total: 3000 },
  ] } });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /«Cadena»/);
  assert.equal(supa.tables.compras.length, before, 'si uno está mal, no se guarda ninguno');

  const ok = await call('/compras', { method: 'POST', body: { fecha: '2026-11-20', proveedor: 'Centro', items: [
    { elemento: 'Pompón', color: 'Variado pastel', cantidad: 20, total: 4000 },
    { elemento: 'Cadena', cantidad: 10, unidad: 'metros', total: 3000 },
  ] } });
  assert.equal(ok.status, 201);
  const rows = await ok.json();
  assert.deepEqual(rows.map((r) => [r.elemento, r.color, r.proveedor, r.fecha]), [
    ['Pompón', 'Variado pastel', 'Centro', '2026-11-20'], ['Cadena', '', 'Centro', '2026-11-20'],
  ]);
});

test('inventory: el color variado sirve para cualquier color y se gasta en orden', () => {
  const products = [{ id: 'oso', name: 'Oso', price: 6000 }];
  const recetas = [{ id: 1, producto_id: 'oso', materiales: [{ material: 'Pompón', color: 'Rosado', cantidad: 2, unidad: 'unidades' }] }];
  const compras = [
    { fecha: '2026-11-01', elemento: 'Pompón', color: 'Variado', cantidad: 10, unidad: 'unidades', total: 2000 },
    { fecha: '2026-11-05', elemento: 'pompon', color: 'Variado pastel', cantidad: 20, unidad: 'unidades', total: 5000 },
  ];
  const ventas = [{ fecha: '2026-11-10', producto_id: 'oso', cantidad: 7, total: 42000 }];
  const inv = inventory(compras, recetas, ventas, products);
  assert.deepEqual(inv.materiales.map((m) => [m.color, m.usado, m.quedan]), [['Variado', 10, 0], ['Variado pastel', 4, 16]]);
  assert.deepEqual([inv.llaveros[0].alcanza, inv.llaveros[0].faltan], [8, []]);
});
