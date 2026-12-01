/**
 * Supabase falso, en memoria, para las pruebas: responde como la API real
 * (Auth + las funciones de supabase/schema.sql) sin tocar internet.
 */
import crypto from 'node:crypto';
import { createAccounts } from '../src/services/accounts.js';
import { createLedger } from '../src/services/ledger.js';

export const FAKE_URL = 'https://proyecto-falso.supabase.co';
const ANON = 'sb_publishable_prueba';
const SECRET = 'sb_secret_prueba';
const DAY = 24 * 60 * 60 * 1000;

export function createFakeSupabase({ now = () => Date.now(), google = false } = {}) {
  const users = new Map(); // email → { id, email, password, confirmed, provider }
  const tokens = new Map(); // access → { userId, expired }
  const refresh = new Map(); // refresh → userId
  const uses = []; // { id, userId, at }
  const mails = []; // { type, email, redirectTo }
  let nextUse = 1;
  // Tablas del panel /admin (PostgREST: GET/POST/PATCH/DELETE con ?id=eq.N).
  const tables = { compras: [], ventas: [], recetas: [] };
  let nextRow = 1;

  const byId = (id) => [...users.values()].find((u) => u.id === id);
  const userJson = (u) => ({
    id: u.id, email: u.email, identities: [{ provider: u.provider }],
    email_confirmed_at: u.confirmed ? new Date().toISOString() : null,
    app_metadata: { provider: u.provider },
  });
  function issue(u) {
    const access = `at_${crypto.randomBytes(8).toString('hex')}`;
    const rt = `rt_${crypto.randomBytes(8).toString('hex')}`;
    tokens.set(access, { userId: u.id, expired: false });
    refresh.set(rt, u.id);
    return { access_token: access, refresh_token: rt, expires_in: 3600, user: userJson(u) };
  }
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const window = (userId, days) => uses.filter((x) => x.userId === userId && x.at > now() - days * DAY);

  async function fetchImpl(input, init = {}) {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const key = init.headers?.apikey;
    const body = init.body ? JSON.parse(init.body) : {};
    const bearer = (init.headers?.Authorization ?? '').replace(/^Bearer /, '');
    const route = `${method} ${url.pathname}`;

    if (url.pathname.startsWith('/rest/v1/')) {
      if (key !== SECRET) return json(401, { message: 'permission denied' });
      if (route === 'POST /rest/v1/rpc/ai_quota') {
        const w = window(body.p_user, body.p_days);
        return json(200, { used: w.length, oldest: w.length ? new Date(Math.min(...w.map((x) => x.at))).toISOString() : null });
      }
      if (route === 'POST /rest/v1/rpc/ai_reserve') {
        const w = window(body.p_user, body.p_days);
        const oldest = w.length ? new Date(Math.min(...w.map((x) => x.at))).toISOString() : null;
        if (w.length >= body.p_limit) return json(200, { ok: false, used: w.length, oldest });
        const id = nextUse++;
        uses.push({ id, userId: body.p_user, at: now() });
        return json(200, { ok: true, id, used: w.length + 1, oldest: oldest ?? new Date(now()).toISOString() });
      }
      if (route === 'POST /rest/v1/rpc/ai_release') {
        const i = uses.findIndex((x) => x.id === body.p_id);
        if (i >= 0) uses.splice(i, 1);
        return json(204, null);
      }
      const table = url.pathname.slice('/rest/v1/'.length);
      if (tables[table]) {
        const rows = tables[table];
        const idEq = Number((url.searchParams.get('id') ?? '').replace(/^eq\./, ''));
        const hits = () => rows.filter((r) => r.id === idEq);
        if (method === 'GET') {
          const order = table === 'recetas'
            ? (a, b) => a.nombre.localeCompare(b.nombre) || a.id - b.id
            : (a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id;
          return json(200, [...rows].sort(order));
        }
        if (method === 'POST') {
          const made = (Array.isArray(body) ? body : [body]).map((b) => ({ id: nextRow++, ...b, created_at: new Date(now()).toISOString() }));
          rows.push(...made);
          return json(201, made);
        }
        if (method === 'PATCH') return json(200, hits().map((r) => Object.assign(r, body)));
        if (method === 'DELETE') {
          const gone = hits();
          tables[table] = rows.filter((r) => r.id !== idEq);
          return json(200, gone);
        }
      }
      return json(404, { code: 'PGRST202' });
    }

    if (key !== ANON) return json(401, { msg: 'Invalid API key' });
    const redirectTo = url.searchParams.get('redirect_to');
    switch (route) {
      case 'GET /auth/v1/settings':
        return json(200, { external: { email: true, google } });
      case 'POST /auth/v1/signup': {
        if (users.has(body.email)) return json(200, { id: crypto.randomUUID(), email: body.email, identities: [] });
        const u = { id: crypto.randomUUID(), email: body.email, password: body.password, confirmed: false, provider: 'email' };
        users.set(body.email, u);
        mails.push({ type: 'signup', email: body.email, redirectTo });
        return json(200, userJson(u));
      }
      case 'POST /auth/v1/token': {
        if (url.searchParams.get('grant_type') === 'refresh_token') {
          const userId = refresh.get(body.refresh_token);
          if (!userId) return json(400, { error_code: 'refresh_token_not_found' });
          refresh.delete(body.refresh_token);
          return json(200, issue(byId(userId)));
        }
        const u = users.get(body.email);
        if (!u || u.password !== body.password) return json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
        if (!u.confirmed) return json(400, { error_code: 'email_not_confirmed' });
        return json(200, issue(u));
      }
      case 'GET /auth/v1/user': {
        const t = tokens.get(bearer);
        if (!t || t.expired) return json(401, { error_code: 'bad_jwt' });
        return json(200, userJson(byId(t.userId)));
      }
      case 'PUT /auth/v1/user': {
        const t = tokens.get(bearer);
        if (!t || t.expired) return json(401, { error_code: 'bad_jwt' });
        const u = byId(t.userId);
        if (u.password === body.password) return json(422, { error_code: 'same_password' });
        u.password = body.password;
        return json(200, userJson(u));
      }
      case 'POST /auth/v1/logout': {
        // Como el real: cierra la sesión entera (acceso y refresco).
        const t = tokens.get(bearer);
        tokens.delete(bearer);
        if (t) for (const [rt, userId] of refresh) if (userId === t.userId) refresh.delete(rt);
        return json(204, null);
      }
      case 'POST /auth/v1/resend':
      case 'POST /auth/v1/recover':
        if (mails.filter((m) => m.email === body.email).length >= 4) return json(429, { error_code: 'over_email_send_rate_limit' });
        mails.push({ type: route.endsWith('resend') ? 'signup' : 'recovery', email: body.email, redirectTo });
        return json(200, {});
      default:
        return json(404, { msg: 'no existe' });
    }
  }

  return {
    fetchImpl,
    mails,
    uses,
    tables,
    ledger: () => createLedger({ url: FAKE_URL, serviceKey: SECRET, fetchImpl }),
    accounts: (opts = {}) => createAccounts({ url: `${FAKE_URL}/rest/v1/`, anonKey: ANON, serviceKey: SECRET, fetchImpl, ...opts }),
    /** Simula tocar el enlace del correo: confirma y devuelve los tokens del fragmento. */
    clickLink(email) {
      const u = users.get(email);
      u.confirmed = true;
      return issue(u);
    },
    /** Crea una cuenta ya confirmada (como si entrara con Google). */
    googleUser(email) {
      const u = { id: crypto.randomUUID(), email, password: crypto.randomUUID(), confirmed: true, provider: 'google' };
      users.set(email, u);
      return issue(u);
    },
    expireAccess(token) { tokens.get(token).expired = true; },
  };
}
