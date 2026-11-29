/**
 * Cuentas para usar la IA de «Personaliza», con Supabase.
 *
 * - Supabase Auth guarda las cuentas (correo + contraseña, o Google), envía
 *   el correo de confirmación y el de «olvidé mi contraseña».
 * - La tabla public.ai_uses (ver supabase/schema.sql) lleva la cuota:
 *   `limit` diseños; cada uno se recupera `windowDays` días después de usarse.
 * - Todo pasa por el servidor: la clave secreta nunca llega al navegador y
 *   los tokens viajan en cookies HttpOnly (ver routes/auth.js).
 *
 * Sin dependencias: se habla con la API de Supabase usando fetch.
 */
import crypto from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // límite de bcrypt, que usa Supabase

export class AccountError extends Error {
  constructor(message, status = 400, code = '', { field, details } = {}) {
    super(message);
    this.name = 'AccountError';
    this.status = status;
    this.code = code;
    this.field = field;
    this.details = details;
  }
}

export function normalizeEmail(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : '';
}

export function validateEmail(email) {
  if (!email) throw new AccountError('Escribe tu correo.', 400, 'correo_invalido', { field: 'email' });
  if (email.length > 254 || !/^[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]{2,}$/.test(email)) {
    throw new AccountError('Ese correo no parece válido.', 400, 'correo_invalido', { field: 'email' });
  }
}

export function validatePassword(password) {
  if (typeof password !== 'string' || !password) {
    throw new AccountError('Escribe una contraseña.', 400, 'clave_invalida', { field: 'password' });
  }
  if (password.length < PASSWORD_MIN) {
    throw new AccountError(`Usa al menos ${PASSWORD_MIN} caracteres.`, 400, 'clave_corta', { field: 'password' });
  }
  if (Buffer.byteLength(password) > PASSWORD_MAX) {
    throw new AccountError('Esa contraseña es demasiado larga.', 400, 'clave_invalida', { field: 'password' });
  }
}

/** Traduce los errores de Supabase Auth a mensajes para la persona. */
function authError(status, body = {}) {
  const code = String(body.error_code ?? body.code ?? body.error ?? '');
  const msg = String(body.msg ?? body.message ?? body.error_description ?? '');
  const known = {
    invalid_credentials: ['El correo o la contraseña no coinciden.', 401, 'credenciales'],
    invalid_grant: ['El correo o la contraseña no coinciden.', 401, 'credenciales'],
    email_not_confirmed: ['Todavía no confirmas tu correo. Revisa tu bandeja (y la carpeta de spam) y toca el enlace.', 403, 'correo_sin_confirmar'],
    user_already_exists: ['Ya hay una cuenta con ese correo. Entra con tu contraseña o con Google.', 409, 'correo_existe'],
    email_exists: ['Ya hay una cuenta con ese correo. Entra con tu contraseña o con Google.', 409, 'correo_existe'],
    weak_password: ['Esa contraseña es muy fácil de adivinar. Prueba con una frase más larga.', 400, 'clave_debil'],
    email_address_invalid: ['Ese correo no parece válido.', 400, 'correo_invalido'],
    over_email_send_rate_limit: ['Ya te enviamos un correo hace poco. Espera un minuto antes de pedir otro.', 429, 'espera_correo'],
    over_request_rate_limit: ['Demasiados intentos. Espera unos minutos y vuelve a intentarlo.', 429, 'demasiados_intentos'],
    signup_disabled: ['Por ahora no se pueden crear cuentas nuevas.', 403, 'registro_cerrado'],
    same_password: ['Esa es tu contraseña actual. Escribe una nueva.', 400, 'misma_clave'],
  };
  const hit = known[code] ?? (/rate limit/i.test(msg) ? known.over_request_rate_limit : null);
  if (hit) {
    const [message, httpStatus, ourCode] = hit;
    const field = ourCode.startsWith('clave') || ourCode === 'misma_clave' ? 'password' : ourCode === 'correo_invalido' || ourCode === 'correo_existe' ? 'email' : undefined;
    return new AccountError(message, httpStatus, ourCode, { field });
  }
  console.error('[cuentas] Supabase Auth respondió', status, code || msg);
  return new AccountError('No pudimos completar eso ahora. Intenta de nuevo en un momento.', 502, 'auth_no_disponible');
}

/** Solo los datos que el resto del código necesita de la cuenta. */
const publicUser = (u) => ({
  id: u.id,
  email: u.email ?? '',
  provider: u.app_metadata?.provider ?? 'email',
  confirmed: Boolean(u.email_confirmed_at ?? u.confirmed_at),
});
const sessionOf = (d) => ({ accessToken: d.access_token, refreshToken: d.refresh_token, user: publicUser(d.user) });
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function createAccounts({
  url,
  anonKey,
  serviceKey,
  limit = 2,
  windowDays = 7,
  fetchImpl = fetch,
} = {}) {
  const enabled = Boolean(url && anonKey && serviceKey);
  const base = enabled ? new URL(url).origin : '';

  async function call(path, { method = 'GET', body, token, key = anonKey, query } = {}) {
    const target = new URL(base + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v) target.searchParams.set(k, v);
    const headers = { apikey: key, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    // Las claves nuevas (sb_publishable_/sb_secret_) van solo en `apikey`;
    // el encabezado Authorization lleva el token de la persona cuando hay uno.
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetchImpl(target, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      console.error('[cuentas] sin respuesta de Supabase:', err.name);
      throw new AccountError('No pudimos conectarnos con el sistema de cuentas. Intenta de nuevo en un momento.', 503, 'auth_no_disponible');
    }
    const text = await response.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { /* respuesta vacía o no JSON */ }
    return { ok: response.ok, status: response.status, data };
  }

  async function auth(path, opts) {
    const r = await call(`/auth/v1${path}`, opts);
    if (!r.ok) throw authError(r.status, r.data);
    return r.data;
  }

  async function rpc(name, args) {
    const r = await call(`/rest/v1/rpc/${name}`, { method: 'POST', body: args, key: serviceKey });
    if (!r.ok) {
      console.error(`[cuentas] rpc ${name} falló`, r.status, r.data?.code, r.data?.message);
      if (r.data?.code === 'PGRST202' || r.data?.code === 'PGRST205') {
        console.error('[cuentas] ⚠ Falta correr backend/supabase/schema.sql en el SQL Editor de Supabase.');
      }
      throw new AccountError('No pudimos revisar tus diseños ahora. Intenta de nuevo en un momento.', 503, 'cuota_no_disponible');
    }
    return r.data;
  }

  const toQuota = ({ used = 0, oldest = null } = {}) => ({
    limit,
    used: Math.min(used, limit),
    remaining: Math.max(0, limit - used),
    windowDays,
    nextAt: oldest ? new Date(Date.parse(oldest) + windowDays * DAY_MS).toISOString() : null,
  });

  // Validar un token con Supabase cuesta una petición: se recuerda un minuto.
  const verified = new Map();
  let providersCache = null;
  const remember = (token, user) => {
    if (verified.size > 500) verified.clear();
    verified.set(hashToken(token), { user, until: Date.now() + 60_000 });
  };

  return {
    enabled,

    /** Crea la cuenta. Con confirmación de correo activa, no hay sesión hasta confirmar. */
    async register(rawEmail, password, redirectTo) {
      const email = normalizeEmail(rawEmail);
      validateEmail(email);
      validatePassword(password);
      const data = await auth('/signup', { method: 'POST', body: { email, password }, query: { redirect_to: redirectTo } });
      // Supabase no revela si el correo ya existía: devuelve un usuario sin identidades.
      const user = data.user ?? data;
      if (Array.isArray(user.identities) && user.identities.length === 0) {
        throw authError(422, { error_code: 'user_already_exists' });
      }
      return data.access_token ? { session: sessionOf(data) } : { pending: { email } };
    },

    async login(rawEmail, password) {
      const email = normalizeEmail(rawEmail);
      if (!email || typeof password !== 'string' || !password || Buffer.byteLength(password) > PASSWORD_MAX) {
        throw new AccountError('Escribe tu correo y tu contraseña.', 400, 'faltan_datos');
      }
      return sessionOf(await auth('/token', { method: 'POST', query: { grant_type: 'password' }, body: { email, password } }));
    },

    async resendConfirmation(rawEmail, redirectTo) {
      const email = normalizeEmail(rawEmail);
      validateEmail(email);
      await auth('/resend', { method: 'POST', body: { type: 'signup', email }, query: { redirect_to: redirectTo } });
    },

    /** Envía el correo de «olvidé mi contraseña». No revela si la cuenta existe. */
    async recover(rawEmail, redirectTo) {
      const email = normalizeEmail(rawEmail);
      validateEmail(email);
      await auth('/recover', { method: 'POST', body: { email }, query: { redirect_to: redirectTo } });
    },

    async updatePassword(accessToken, password) {
      validatePassword(password);
      await auth('/user', { method: 'PUT', token: accessToken, body: { password } });
    },

    /**
     * Cuenta de la sesión. Si el token de acceso venció, lo renueva con el de
     * refresco y devuelve la sesión nueva en `refreshed` (para actualizar las cookies).
     */
    async fromTokens({ accessToken, refreshToken }) {
      if (accessToken && accessToken.length < 4096) {
        const cached = verified.get(hashToken(accessToken));
        if (cached && cached.until > Date.now()) return { user: cached.user };
        const r = await call('/auth/v1/user', { token: accessToken });
        if (r.ok && r.data?.id) {
          const user = publicUser(r.data);
          remember(accessToken, user);
          return { user };
        }
        if (r.status >= 500) throw authError(r.status, r.data);
      }
      if (refreshToken && refreshToken.length < 512) {
        const r = await call('/auth/v1/token', { method: 'POST', query: { grant_type: 'refresh_token' }, body: { refresh_token: refreshToken } });
        if (r.ok && r.data?.access_token) {
          const session = sessionOf(r.data);
          remember(session.accessToken, session.user);
          return { user: session.user, refreshed: session };
        }
        if (r.status >= 500) throw authError(r.status, r.data);
      }
      return { user: null };
    },

    async logout(accessToken) {
      if (!accessToken) return;
      verified.delete(hashToken(accessToken));
      await call('/auth/v1/logout', { method: 'POST', token: accessToken, query: { scope: 'local' } }).catch(() => {});
    },

    /** ¿Está activado «Entrar con Google» en Supabase? (se consulta cada 10 min). */
    async googleEnabled() {
      if (!enabled) return false;
      if (providersCache && providersCache.until > Date.now()) return providersCache.google;
      const r = await call('/auth/v1/settings').catch(() => ({ ok: false }));
      // Si Supabase no respondió, no se guarda nada: la próxima visita vuelve a preguntar.
      if (!r.ok) return providersCache?.google ?? false;
      const google = Boolean(r.data?.external?.google);
      providersCache = { google, until: Date.now() + 10 * 60_000 };
      return google;
    },

    /** Dirección a la que se manda a la persona para entrar con Google. */
    oauthUrl(provider, redirectTo) {
      const target = new URL(`${base}/auth/v1/authorize`);
      target.searchParams.set('provider', provider);
      target.searchParams.set('redirect_to', redirectTo);
      return target.toString();
    },

    async quota(userId) {
      return toQuota(await rpc('ai_quota', { p_user: userId, p_days: windowDays }));
    },

    /**
     * Aparta un diseño antes de llamar a la IA (así dos pestañas a la vez no
     * pueden pasarse del límite). Si la IA falla, se devuelve con `release`.
     */
    async reserve(userId) {
      const r = await rpc('ai_reserve', { p_user: userId, p_limit: limit, p_days: windowDays });
      if (!r.ok) {
        throw new AccountError(`Ya usaste tus ${limit} diseños con IA.`, 429, 'limite_cuenta', { details: { quota: toQuota(r) } });
      }
      return r.id;
    },

    async release(useId) {
      await rpc('ai_release', { p_id: useId }).catch(() => {});
    },
  };
}
