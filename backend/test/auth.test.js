import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createAccounts } from '../src/services/accounts.js';
import { createFakeSupabase, FAKE_URL } from './fake-supabase.js';

let server;
let base;
let supa;

before(async () => {
  supa = createFakeSupabase({ google: true });
  server = createApp({ accounts: supa.accounts(), registerPerIp: 100 }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (p, body, headers = {}) => fetch(`${base}/api/auth${p}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const me = async (cookie = '') => (await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } })).json();
/** Junta las cookies de una respuesta en un encabezado Cookie. */
const cookiesOf = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');

test('Crear cuenta envía el correo de confirmación y no deja entrar hasta confirmar', async () => {
  const res = await post('/register', { email: '  Ana@Correo.co ', password: 'pompones1' });
  assert.equal(res.status, 202);
  assert.deepEqual(await res.json(), { pending: true, email: 'ana@correo.co' });
  const mail = supa.mails.at(-1);
  assert.equal(mail.type, 'signup');
  assert.match(mail.redirectTo, /\/personaliza$/, 'el enlace vuelve a Personaliza');

  const early = await post('/login', { email: 'ana@correo.co', password: 'pompones1' });
  assert.equal(early.status, 403);
  assert.equal((await early.json()).code, 'correo_sin_confirmar');
});

test('El enlace del correo abre la sesión (cookies HttpOnly limitadas a /api) con 2 diseños', async () => {
  const tokens = supa.clickLink('ana@correo.co');
  const res = await post('/session', tokens);
  assert.equal(res.status, 200);
  const raw = res.headers.getSetCookie().join('\n');
  assert.match(raw, /llv_at=.*HttpOnly/i);
  assert.match(raw, /Path=\/api/);
  assert.match(raw, /SameSite=Lax/i);
  const body = await res.json();
  assert.equal(body.user.email, 'ana@correo.co');
  assert.deepEqual([body.ai.limit, body.ai.remaining, body.ai.windowDays], [2, 2, 7]);
  assert.equal((await me(cookiesOf(res))).user.email, 'ana@correo.co');
});

test('Un token inventado no abre sesión', async () => {
  const res = await post('/session', { access_token: 'inventado', refresh_token: 'tambien' });
  assert.equal(res.status, 401);
  assert.deepEqual(await me('llv_at=inventado'), { user: null, ai: null });
});

test('Entrar con contraseña: correcta sí; equivocada o correo inexistente, mismo mensaje', async () => {
  const good = await post('/login', { email: 'ANA@correo.co', password: 'pompones1' });
  assert.equal(good.status, 200);
  assert.equal((await me(cookiesOf(good))).user.email, 'ana@correo.co');
  const wrong = await post('/login', { email: 'ana@correo.co', password: 'equivocada' });
  const ghost = await post('/login', { email: 'nadie@correo.co', password: 'equivocada' });
  assert.equal(wrong.status, 401);
  assert.equal(ghost.status, 401);
  assert.equal((await wrong.json()).error, (await ghost.json()).error);
});

test('Correo repetido, correo inválido y contraseña corta se rechazan con el campo', async () => {
  const dup = await post('/register', { email: 'ana@correo.co', password: 'otraclave1' });
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).field, 'email');
  const bad = await post('/register', { email: 'sin-arroba', password: 'pompones1' });
  assert.equal((await bad.json()).field, 'email');
  const short = await post('/register', { email: 'nuevo@correo.co', password: 'corta' });
  assert.equal((await short.json()).code, 'clave_corta');
});

test('Si el token de acceso venció, se renueva solo con el de refresco', async () => {
  const login = await post('/login', { email: 'ana@correo.co', password: 'pompones1' });
  const cookie = cookiesOf(login);
  supa.expireAccess(cookie.match(/llv_at=([^;]+)/)[1]);
  const res = await fetch(`${base}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal((await res.json()).user.email, 'ana@correo.co');
  assert.match(res.headers.getSetCookie().join(), /llv_at=at_/, 'entrega el token nuevo');
});

test('Olvidé mi contraseña: correo de recuperación y contraseña nueva', async () => {
  const sent = await post('/recover', { email: 'ana@correo.co' });
  assert.equal(sent.status, 200);
  assert.equal(supa.mails.at(-1).type, 'recovery');
  const link = await post('/session', supa.clickLink('ana@correo.co'));
  const cookie = cookiesOf(link);
  const same = await post('/password', { password: 'pompones1' }, { Cookie: cookie });
  assert.equal((await same.json()).code, 'misma_clave');
  assert.equal((await post('/password', { password: 'nuevaclave99' }, { Cookie: cookie })).status, 200);
  assert.equal((await post('/login', { email: 'ana@correo.co', password: 'nuevaclave99' })).status, 200);
});

test('Reenviar la confirmación respeta el límite de correos', async () => {
  await post('/register', { email: 'beto@correo.co', password: 'pompones1' });
  assert.equal((await post('/resend', { email: 'beto@correo.co' })).status, 200);
  for (let i = 0; i < 2; i++) await post('/resend', { email: 'beto@correo.co' });
  const tooMany = await post('/resend', { email: 'beto@correo.co' });
  assert.equal(tooMany.status, 429);
  assert.equal((await tooMany.json()).code, 'espera_correo');
});

test('Entrar con Google lleva a Supabase y vuelve a Personaliza', async () => {
  const res = await fetch(`${base}/api/auth/google`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('location'));
  assert.equal(to.origin, FAKE_URL);
  assert.equal(to.searchParams.get('provider'), 'google');
  assert.match(to.searchParams.get('redirect_to'), /\/personaliza$/);
  const cfg = await (await fetch(`${base}/api/config`)).json();
  assert.equal(cfg.googleLogin, true);
});

test('Salir cierra la sesión', async () => {
  const login = await post('/login', { email: 'ana@correo.co', password: 'nuevaclave99' });
  const cookie = cookiesOf(login);
  const out = await post('/logout', {}, { Cookie: cookie });
  assert.match(out.headers.getSetCookie().join(), /llv_at=;/);
  assert.equal((await me(cookie)).user, null, 'el token ya no sirve');
});

test('Peticiones desde otro sitio se rechazan (CSRF)', async () => {
  const res = await post('/login', { email: 'x@correo.co', password: 'limpiapipas' }, { Origin: 'https://otro-sitio.com' });
  assert.equal(res.status, 403);
  const fetchSite = await post('/login', { email: 'x@correo.co', password: 'limpiapipas' }, { 'Sec-Fetch-Site': 'cross-site' });
  assert.equal(fetchSite.status, 403);
});

test('Sin Supabase configurado, las cuentas y la IA quedan apagadas', async () => {
  const srv = createApp({ accounts: createAccounts({}) }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await fetch(`${url}/api/auth/me`)).status, 503);
    const cfg = await (await fetch(`${url}/api/config`)).json();
    assert.equal(cfg.aiPreview, false);
    assert.equal(cfg.googleLogin, false);
  } finally { srv.close(); }
});
