/**
 * Aplicación Express: seguridad, API y archivos estáticos.
 * Separada de server.js para poder probarla sin abrir un puerto fijo.
 */
import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import express from 'express';
import helmet from 'helmet';
import { config } from './config/index.js';
import { loadCatalog } from './services/catalog.js';
import { createApiRouter } from './routes/api.js';
import { createAiPreviewService } from './services/ai-preview.js';
import { createAccounts } from './services/accounts.js';
import { createLedger } from './services/ledger.js';
import { createPhotoStore } from './services/photos.js';

/** Secciones de la página con dirección propia → vista que se muestra. */
export const ROUTES = Object.freeze({ '/productos': 'productos', '/personaliza': 'personaliza', '/contacto': 'contacto' });

const PUBLIC_PATH = /^\/(?:index\.html|404\.html|css\/[\w-]+\.css|js\/(?:[\w-]+\/)*[\w-]+\.js|assets\/(?:[\w-]+\/)*[\w-]+\.(?:svg|png|jpe?g|webp|ico))?$/;
const DESIGN_SYSTEM_PATH = /^\/(?:design-system(?:\.html)?|css\/styleguide\.css|js\/styleguide\.js)$/;

/** Origen de Supabase Storage (imágenes de IA y fotos de las fichas del panel). */
function storageOrigin() {
  if (!config.supabase.url) return [];
  try { return [new URL(config.supabase.url).origin]; } catch { return []; }
}

/** ¿Se puede publicar esta ruta del frontend? */
export function isPublicFrontendPath(urlPath, showDesignSystem = false) {
  if (urlPath.includes('..') || urlPath.includes('//') || urlPath.includes('\\')) return false;
  if (DESIGN_SYSTEM_PATH.test(urlPath)) return showDesignSystem;
  return PUBLIC_PATH.test(urlPath);
}

export function createApp({ catalog = loadCatalog(), aiPreview, accounts, ledger, photos, adminEmails, aiPerIpLimit, registerPerIp } = {}) {
  aiPreview ??= createAiPreviewService({ catalog });
  accounts ??= createAccounts({
    url: config.supabase.url,
    anonKey: config.supabase.anonKey,
    serviceKey: config.supabase.serviceKey,
    limit: config.ai.perAccountLimit,
    windowDays: config.ai.perAccountDays,
  });
  ledger ??= createLedger({ url: config.supabase.url, serviceKey: config.supabase.serviceKey });
  photos ??= createPhotoStore({ url: config.supabase.url, serviceKey: config.supabase.serviceKey });
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  // gzip/brotli-compatible: CSS, JS, SVG y JSON viajan comprimidos.
  app.use(compression());

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': ["'self'"],
          'style-src': ["'self'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          // Las imágenes de IA en producción vienen de Supabase Storage.
          'img-src': ["'self'", 'data:', ...storageOrigin()],
          'connect-src': ["'self'"],
          'form-action': ["'self'"],
          'frame-ancestors': ["'none'"],
          'upgrade-insecure-requests': config.isProduction ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use('/api', express.json({ limit: '10kb', strict: true }));
  app.use('/api', createApiRouter({ catalog, aiPreview, accounts, ledger, photos, adminEmails, aiPerIpLimit, registerPerIp }));

  // Imágenes de referencia generadas con IA (nombres aleatorios de 32 caracteres).
  app.use(
    '/generated',
    express.static(config.paths.generated, { dotfiles: 'ignore', index: false, maxAge: '7d', fallthrough: false }),
  );

  app.use(
    '/media',
    express.static(config.paths.media, {
      dotfiles: 'ignore',
      index: false,
      maxAge: config.isProduction ? '30d' : 0,
      fallthrough: false,
    }),
  );

  // Secciones con dirección propia: cada una se sirve con su vista ya activa
  // (data-route en <html>), así no hay parpadeo de otra sección al cargar.
  const indexFile = path.join(config.paths.frontend, 'index.html');
  let indexCache = null;
  const readIndex = () => (config.isProduction && indexCache) || (indexCache = fs.readFileSync(indexFile, 'utf8'));
  app.get(['/', '/index.html', ...Object.keys(ROUTES)], (req, res) => {
    const route = ROUTES[req.path] ?? 'inicio';
    res.set('Cache-Control', config.isProduction ? 'public, max-age=300' : 'no-cache');
    res.type('html').send(readIndex().replace('<html lang="es-CO">', `<html lang="es-CO" data-route="${route}">`));
  });

  // Panel de la administradora (la página es pública; los datos piden cuenta de admin).
  app.get(['/admin', '/admin/'], (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.set('X-Robots-Tag', 'noindex');
    res.sendFile('admin.html', { root: config.paths.frontend });
  });

  // Frontend: solo se publica lo que el sitio necesita (lista blanca).
  // package.json, tools/, documentación, etc. nunca salen del servidor.
  const serveFrontend = express.static(config.paths.frontend, {
    dotfiles: 'ignore',
    extensions: ['html'],
    maxAge: config.isProduction ? '1h' : 0,
    // JS y CSS no llevan versión en el nombre: si el navegador guardara uno viejo,
    // tras publicar se mezclaría con el HTML nuevo y la página se rompería.
    // «no-cache» = siempre pregunta (con ETag, casi siempre responde 304 sin bajar nada).
    setHeaders: (res, file) => {
      if (/\.(js|mjs|css)$/.test(file)) res.set('Cache-Control', 'no-cache');
    },
  });
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (isPublicFrontendPath(req.path, config.showDesignSystem)) return serveFrontend(req, res, next);
    return next();
  });

  app.use((_req, res) => {
    res.status(404).sendFile('404.html', { root: config.paths.frontend }, (err) => {
      if (err) res.status(404).type('text').send('No encontrado');
    });
  });

  // Manejador de errores: nunca expone detalles internos al cliente.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) console.error(err);
    const exposed = ['ValidationError', 'AiPreviewError', 'AccountError', 'LedgerError', 'PhotoError'].includes(err.name);
    const message =
      exposed
        ? err.message
        : err.type === 'entity.parse.failed'
          ? 'El cuerpo de la solicitud no es JSON válido.'
          : err.type === 'entity.too.large'
            ? 'La solicitud es demasiado grande.'
            : status < 500
              ? 'Solicitud inválida.'
              : 'Ocurrió un error inesperado.';
    if (req.path.startsWith('/api')) {
      res.status(status).json({
        error: message,
        ...(err.field ? { field: err.field } : {}),
        ...(exposed && err.code ? { code: err.code } : {}),
        ...(exposed && err.details ? err.details : {}),
      });
    } else {
      res.status(status).type('text').send(status === 404 ? 'No encontrado' : message);
    }
  });

  return app;
}
