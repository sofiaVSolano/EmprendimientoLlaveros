import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadCatalog } from '../src/services/catalog.js';
import { createAiPreviewService, buildPrompt, isOutOfCredits } from '../src/services/ai-preview.js';
import { config } from '../src/config/index.js';
import { createFakeSupabase } from './fake-supabase.js';

// PNG de 1x1 transparente: lo que "devuelve" la IA falsa.
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const catalog = loadCatalog();
const calls = [];
let reply = () => ({ status: 200, body: { data: [{ b64_json: PNG_1PX }] } });

const fakeFetch = async (url, init) => {
  calls.push({ url, form: init.body, auth: init.headers.Authorization });
  const { status, body } = reply(init.body);
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
};

let server;
let base;
let cookie = '';
const created = [];

/** Crea una cuenta ya confirmada en el Supabase falso y devuelve sus cookies de sesión. */
async function signUp(url, supa) {
  const tokens = supa.googleUser(`p${Math.random().toString(36).slice(2)}@prueba.co`);
  const res = await fetch(`${url}/api/auth/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tokens),
  });
  assert.equal(res.status, 200);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

before(async () => {
  const aiPreview = createAiPreviewService({ catalog, fetchImpl: fakeFetch, apiKey: 'sk-prueba' });
  // Límites altos: aquí todas las pruebas comparten la misma cuenta y la misma IP.
  const supa = createFakeSupabase();
  server = createApp({ catalog, aiPreview, accounts: supa.accounts({ limit: 100 }), aiPerIpLimit: 100, registerPerIp: 100 }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = await signUp(base, supa);
});
after(() => {
  server.close();
  for (const f of created) fs.rmSync(path.join(config.paths.generated, path.basename(f)), { force: true });
});

const post = (p, body, c = cookie) => fetch(`${base}${p}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(body),
});

test('La instrucción incluye la idea, los colores y el diseño base', () => {
  const pingu = catalog.findAvailable('pinguino');
  const prompt = buildPrompt({ idea: 'pingüino rosado con bufanda', colors: ['Rosado'], baseProduct: pingu });
  assert.match(prompt, /chenille pipe cleaners/);
  assert.match(prompt, /«pingüino rosado con bufanda»/);
  assert.match(prompt, /Rosado/);
  assert.match(prompt, /reference design "Pingüino"/);
});

test('Genera la imagen con las fotos reales como referencia y la sirve', async () => {
  calls.length = 0;
  const res = await post('/api/custom-previews', { idea: 'Un gatito naranja con lazo rosado', colors: ['Naranja'], baseProductId: 'abeja' });
  assert.equal(res.status, 200);
  const data = await res.json();
  created.push(data.url);
  assert.match(data.url, /^\/generated\/[a-f0-9]{32}\.png$/);
  const form = calls[0].form;
  assert.equal(form.get('model'), config.ai.imageModel);
  assert.equal(form.get('output_format'), 'webp');
  assert.equal(form.getAll('image[]').length, 2, 'las 2 vistas de la abeja');
  assert.equal(calls[0].auth, 'Bearer sk-prueba');
  const img = await fetch(`${base}${data.url}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
});

test('Si el modelo no acepta WebP, reintenta en PNG', async () => {
  calls.length = 0;
  reply = (form) => form.get('output_format')
    ? { status: 400, body: { error: { message: 'Unknown parameter: output_format', param: 'output_format' } } }
    : { status: 200, body: { data: [{ b64_json: PNG_1PX }] } };
  const res = await post('/api/custom-previews', { idea: 'Una ranita verde con corona' });
  assert.equal(res.status, 200);
  created.push((await res.json()).url);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].form.get('output_format'), null);
});

test('Contenido bloqueado por seguridad → mensaje amable (422)', async () => {
  reply = () => ({ status: 400, body: { error: { code: 'moderation_blocked', message: 'blocked by safety system' } } });
  const res = await post('/api/custom-previews', { idea: 'algo que el filtro bloquea' });
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /otra forma/);
});

test('Entradas inválidas no llegan a la IA', async () => {
  calls.length = 0;
  assert.equal((await post('/api/custom-previews', { idea: 'gato' })).status, 400);
  assert.equal((await post('/api/custom-previews', { idea: 'Un gatito naranja', baseProductId: 'unicornio' })).status, 400);
  assert.equal(calls.length, 0);
});

test('La clave nunca sale del servidor', async () => {
  const cfg = await (await fetch(`${base}/api/config`)).text();
  assert.doesNotMatch(cfg, /sk-/);
  assert.match(cfg, /"aiPreview":true/);
});

test('Tope diario: al llegar al límite responde 429 sin llamar a OpenAI', async () => {
  reply = () => ({ status: 200, body: { data: [{ b64_json: PNG_1PX }] } });
  let t = Date.parse('2026-01-01T12:00:00Z');
  const svc = createAiPreviewService({ catalog, fetchImpl: fakeFetch, apiKey: 'sk-prueba', now: () => t });
  for (let i = 0; i < config.ai.dailyLimit; i++) created.push((await svc.generate({ idea: 'idea de prueba', colors: [] })).url);
  calls.length = 0;
  await assert.rejects(svc.generate({ idea: 'idea de prueba', colors: [] }), (e) => e.status === 429);
  assert.equal(calls.length, 0);
  t += 24 * 60 * 60 * 1000; // al día siguiente se reinicia
  created.push((await svc.generate({ idea: 'idea de prueba', colors: [] })).url);
});

test('El pedido personalizado menciona el diseño base y la imagen de referencia', async () => {
  reply = () => ({ status: 200, body: { data: [{ b64_json: PNG_1PX }] } });
  const prev = await (await post('/api/custom-previews', { idea: 'Pingüino rosado con bufanda' })).json();
  created.push(prev.url);
  const res = await post('/api/custom-orders', {
    idea: 'Pingüino rosado con bufanda', baseProductId: 'pinguino', previewId: prev.id, quantity: 2,
  });
  const { message } = await res.json();
  assert.match(message, /Me basé en el diseño: Pingüino/);
  assert.match(message, /imagen de referencia con IA/i);
  assert.equal((await post('/api/custom-orders', { idea: 'Pingüino rosado', previewId: 'f'.repeat(32) })).status, 400);
});

/** App aparte (límites propios) con una IA falsa y una cuenta ya creada. */
async function withApp({ limit = 2, ipLimit = 100, answer, now }, fn) {
  const svc = createAiPreviewService({
    catalog,
    apiKey: 'sk-prueba',
    fetchImpl: async () => {
      const { status, body } = answer();
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    },
  });
  const supa = createFakeSupabase({ now });
  const srv = createApp({ catalog, aiPreview: svc, accounts: supa.accounts({ limit, windowDays: 7 }), aiPerIpLimit: ipLimit, registerPerIp: 100 }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const session = await signUp(url, supa);
  const send = (body, c = session) => fetch(`${url}/api/custom-previews`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(body),
  });
  try { await fn({ url, send, newAccount: () => signUp(url, supa), supa }); } finally { srv.close(); }
}

const ok = () => ({ status: 200, body: { data: [{ b64_json: PNG_1PX }] } });
const DAY = 24 * 60 * 60 * 1000;

test('Sin cuenta no se puede usar la IA (401) y no se llama a OpenAI', async () => {
  calls.length = 0;
  const res = await post('/api/custom-previews', { idea: 'Un gatito naranja' }, '');
  assert.equal(res.status, 401);
  assert.equal((await res.json()).code, 'requiere_cuenta');
  assert.equal(calls.length, 0);
});

test('Cada cuenta tiene 2 diseños: el tercero responde 429 con la fecha de recarga', async () => {
  let n = 0;
  await withApp({ answer: () => { n += 1; return ok(); } }, async ({ send }) => {
    const first = await (await send({ idea: 'Un gatito naranja' })).json();
    created.push(first.url);
    assert.equal(first.ai.remaining, 1);
    assert.equal(first.ai.limit, 2);
    const second = await (await send({ idea: 'Un gatito naranja' })).json();
    created.push(second.url);
    assert.equal(second.ai.remaining, 0);
    const third = await send({ idea: 'Un gatito naranja' });
    assert.equal(third.status, 429);
    const body = await third.json();
    assert.equal(body.code, 'limite_cuenta');
    assert.ok(Date.parse(body.quota.nextAt) > Date.now() + 6 * DAY, 'se recarga en ~7 días');
    assert.equal(n, 2, 'el tercer intento no llega a OpenAI');
  });
});

test('Cada diseño se recarga 7 días después de usarse (ventana móvil)', async () => {
  let t = Date.parse('2026-12-01T10:00:00Z');
  await withApp({ answer: ok, now: () => t }, async ({ send }) => {
    created.push((await (await send({ idea: 'Un gatito naranja' })).json()).url);
    t += 2 * DAY;
    created.push((await (await send({ idea: 'Un gatito naranja' })).json()).url);
    const spent = await (await send({ idea: 'Un gatito naranja' })).json();
    assert.equal(spent.quota.nextAt, '2026-12-08T10:00:00.000Z');
    t += 5 * DAY + 1000; // vuelve solo el primero
    const again = await (await send({ idea: 'Un gatito naranja' })).json();
    created.push(again.url);
    assert.equal(again.ai.remaining, 0);
  });
});

test('Otra cuenta tiene sus propios diseños; el respaldo por IP frena a quien crea muchas', async () => {
  await withApp({ limit: 1, ipLimit: 2, answer: ok }, async ({ send, newAccount }) => {
    created.push((await (await send({ idea: 'Un gatito naranja' })).json()).url);
    assert.equal((await send({ idea: 'Un gatito naranja' })).status, 429);
    const second = await newAccount();
    created.push((await (await send({ idea: 'Un gatito naranja' }, second)).json()).url);
    const res = await send({ idea: 'Un gatito naranja' }, await newAccount());
    assert.equal(res.status, 429);
    assert.equal((await res.json()).code, 'limite_ip');
  });
});

test('Un error de la IA no gasta diseños de la cuenta', async () => {
  let fail = true;
  await withApp({ limit: 1, answer: () => (fail ? { status: 500, body: { error: { message: 'boom' } } } : ok()) }, async ({ send }) => {
    assert.equal((await send({ idea: 'Un gatito naranja' })).status, 502);
    fail = false;
    const res = await send({ idea: 'Un gatito naranja' });
    assert.equal(res.status, 200);
    created.push((await res.json()).url);
  });
});

test('Sin saldo en OpenAI → código sin_saldo, no gasta intentos y pausa la IA', async () => {
  let n = 0;
  await withApp({
    limit: 2,
    answer: () => { n += 1; return { status: 429, body: { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } } }; },
  }, async ({ url, send }) => {
    for (let i = 0; i < 3; i++) {
      const res = await send({ idea: 'Un gatito naranja' });
      assert.equal(res.status, 503, 'los errores no gastan los 2 intentos');
      const body = await res.json();
      assert.equal(body.code, 'sin_saldo');
      assert.match(body.error, /sin saldo/);
    }
    assert.equal(n, 1, 'tras el primer aviso no se vuelve a llamar a OpenAI');
    const cfg = await (await fetch(`${url}/api/config`)).json();
    assert.equal(cfg.aiOutOfCredits, true);
    assert.match(cfg.aiNotifyUrl, /^https:\/\/wa\.me\/\d+\?text=.*sin%20saldo/);
  });
});

test('Reconoce los avisos de saldo de OpenAI', () => {
  assert.ok(isOutOfCredits(429, { code: 'insufficient_quota' }));
  assert.ok(isOutOfCredits(400, { code: 'billing_hard_limit_reached' }));
  assert.ok(isOutOfCredits(401, {}));
  assert.ok(!isOutOfCredits(429, { code: 'rate_limit_exceeded', message: 'Rate limit reached' }));
  assert.ok(!isOutOfCredits(400, { code: 'moderation_blocked' }));
});
