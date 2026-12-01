/**
 * Cuentas (solo para la IA de «Personaliza»), con Supabase Auth.
 *
 *   GET  /api/auth/me        sesión actual y diseños con IA que quedan
 *   POST /api/auth/register  { email, password } → envía el correo de confirmación
 *   POST /api/auth/login     { email, password }
 *   POST /api/auth/resend    { email } → reenvía el correo de confirmación
 *   POST /api/auth/recover   { email } → correo para crear una contraseña nueva
 *   POST /api/auth/session   { access_token, refresh_token } → sesión que llega
 *                            en el enlace del correo o al volver de Google
 *   POST /api/auth/password  { password } → contraseña nueva (tras el enlace de recuperación)
 *   GET  /api/auth/google    lleva a entrar con Google (?volver=admin → vuelve a /admin)
 *   POST /api/auth/logout
 *
 * Los tokens viajan en cookies HttpOnly + SameSite=Lax limitadas a /api:
 * JavaScript no puede leerlas y el navegador solo las envía a este sitio.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { requireObject } from '../middleware/validate.js';
import { makeIsAdmin } from './admin.js';

export const ACCESS_COOKIE = 'llv_at';
export const REFRESH_COOKIE = 'llv_rt';
const COOKIE_PATH = '/api';

function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return ''; }
    }
  }
  return '';
}

const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: COOKIE_PATH });

export function setSessionCookies(res, session) {
  const maxAge = config.accounts.sessionDays * 24 * 60 * 60 * 1000;
  res.cookie(ACCESS_COOKIE, session.accessToken, { ...cookieOptions(), maxAge });
  res.cookie(REFRESH_COOKIE, session.refreshToken, { ...cookieOptions(), maxAge });
}

export function clearSessionCookies(res) {
  res.clearCookie(ACCESS_COOKIE, cookieOptions());
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

/** Pone en req.user la cuenta de la sesión (o null). Renueva la sesión si hace falta. */
export function loadUser(accounts) {
  return async (req, res, next) => {
    req.accessToken = readCookie(req, ACCESS_COOKIE);
    const refreshToken = readCookie(req, REFRESH_COOKIE);
    req.user = null;
    if (!accounts.enabled || (!req.accessToken && !refreshToken)) return next();
    const { user, refreshed } = await accounts.fromTokens({ accessToken: req.accessToken, refreshToken });
    if (refreshed) {
      setSessionCookies(res, refreshed);
      req.accessToken = refreshed.accessToken;
    }
    if (!user) clearSessionCookies(res);
    req.user = user;
    return next();
  };
}

/** Orígenes desde los que se aceptan peticiones que cambian algo. */
function allowedOrigins() {
  return new Set([config.publicUrl, ...config.allowedOrigins].filter(Boolean));
}

/**
 * Las peticiones que cambian algo deben venir de esta misma página (o del
 * dominio público, cuando Vercel reenvía /api a Render).
 * Defensa CSRF junto con SameSite=Lax y el cuerpo JSON obligatorio.
 */
export function sameOrigin(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Origen no permitido.' });
  const origin = req.get('origin');
  if (origin && !allowedOrigins().has(origin)) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* origen inválido */ }
    if (host !== req.get('host') && host !== req.host) return res.status(403).json({ error: 'Origen no permitido.' });
  }
  return next();
}

/** Dirección pública del sitio, para los enlaces de los correos y de Google. */
export const siteUrl = (req) => config.publicUrl || `${req.protocol}://${req.host}`;

export function createAuthRouter({ accounts, registerPerIp = config.accounts.registerPerIp, adminEmails }) {
  const router = Router();
  const isAdmin = makeIsAdmin(adminEmails);
  const backTo = (req) => `${siteUrl(req)}/personaliza`;

  const me = async (user) => {
    if (!user) return { user: null, ai: null };
    let ai = null;
    try { ai = await accounts.quota(user.id); } catch { /* la cuota no está disponible: se avisa en la página */ }
    // admin: true solo para ADMIN_EMAILS → el menú muestra «Mis cuentas» (/admin).
    return { user: { email: user.email, provider: user.provider, ...(isAdmin(user) ? { admin: true } : {}) }, ai };
  };

  const limiter = (windowMs, limit, message, code, extra = {}) => rateLimit({
    windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message, code }, ...extra,
  });
  // Fuerza bruta: 10 intentos fallidos cada 15 minutos por IP.
  const loginLimiter = limiter(15 * 60 * 1000, 10, 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.', 'demasiados_intentos', { skipSuccessfulRequests: true });
  // Pocas cuentas nuevas por IP al día: crear cuentas en serie no regala diseños.
  const registerLimiter = limiter(24 * 60 * 60 * 1000, registerPerIp, 'Desde esta conexión ya se crearon varias cuentas hoy. Entra con la tuya.', 'demasiadas_cuentas', { skipFailedRequests: true });
  // Correos (confirmación y recuperación): cuidan el cupo diario del servicio de correo.
  const mailLimiter = limiter(60 * 60 * 1000, 5, 'Ya pediste varios correos. Espera un rato y revisa tu bandeja (y el spam).', 'demasiados_correos');

  router.use(sameOrigin);

  // Sin Supabase configurado, las cuentas (y por tanto la IA) no están disponibles.
  router.use((_req, res, next) => {
    if (accounts.enabled) return next();
    return res.status(503).json({ error: 'Las cuentas no están disponibles en este momento.', code: 'auth_no_configurado' });
  });

  router.get('/me', loadUser(accounts), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await me(req.user));
  });

  router.post('/register', registerLimiter, async (req, res) => {
    const body = requireObject(req.body);
    const result = await accounts.register(body.email, body.password, backTo(req));
    if (result.session) {
      // Supabase sin confirmación de correo: entra de una vez.
      setSessionCookies(res, result.session);
      return res.status(201).json(await me(result.session.user));
    }
    return res.status(202).json({ pending: true, email: result.pending.email });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const body = requireObject(req.body);
    const session = await accounts.login(body.email, body.password);
    if (req.accessToken) await accounts.logout(req.accessToken);
    setSessionCookies(res, session);
    res.json(await me(session.user));
  });

  router.post('/resend', mailLimiter, async (req, res) => {
    const body = requireObject(req.body);
    await accounts.resendConfirmation(body.email, backTo(req));
    res.json({ sent: true });
  });

  router.post('/recover', mailLimiter, async (req, res) => {
    const body = requireObject(req.body);
    await accounts.recover(body.email, backTo(req));
    res.json({ sent: true });
  });

  // Enlace del correo o regreso de Google: la página trae los tokens en el
  // fragmento (#access_token=…) y los entrega aquí. Se validan con Supabase.
  router.post('/session', loginLimiter, async (req, res) => {
    const body = requireObject(req.body);
    const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
    const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : '';
    const { user, refreshed } = await accounts.fromTokens({ accessToken, refreshToken });
    if (!user) return res.status(401).json({ error: 'El enlace ya no sirve. Pide uno nuevo.', code: 'enlace_vencido' });
    setSessionCookies(res, refreshed ?? { accessToken, refreshToken, user });
    return res.json(await me(user));
  });

  router.post('/password', loadUser(accounts), async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'El enlace ya no sirve. Pide uno nuevo.', code: 'enlace_vencido' });
    const body = requireObject(req.body);
    await accounts.updatePassword(req.accessToken, body.password);
    res.json(await me(req.user));
  });

  // ?volver=admin: al terminar con Google, vuelve al panel en vez de a Personaliza.
  router.get('/google', (req, res) => {
    const to = req.query.volver === 'admin' ? `${siteUrl(req)}/admin` : backTo(req);
    res.redirect(302, accounts.oauthUrl('google', to));
  });

  router.post('/logout', async (req, res) => {
    await accounts.logout(readCookie(req, ACCESS_COOKIE));
    clearSessionCookies(res);
    res.json({ user: null, ai: null });
  });

  return router;
}
