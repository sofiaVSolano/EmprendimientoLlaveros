/**
 * Rutas de la API pública.
 *
 *   GET  /api/health          estado del servicio
 *   GET  /api/config          marca, precio vigente y enlaces de WhatsApp generales
 *   GET  /api/products        catálogo disponible, cada producto con su enlace de pedido
 *   POST /api/orders          arma el mensaje de pedido y devuelve el enlace de WhatsApp
 *   POST /api/custom-orders   arma el mensaje de pedido personalizado
 *   POST /api/custom-previews imagen de referencia con IA (requiere cuenta)
 *   /api/auth/*               cuentas para la IA (ver routes/auth.js)
 *   /api/admin/*              ventas y fichas de la administradora (ver routes/admin.js)
 *
 * Los pedidos no guardan datos personales: la API solo construye el mensaje
 * y el cliente continúa la conversación directamente en WhatsApp. Las cuentas
 * guardan solo el correo y la contraseña cifrada, para contar los diseños con IA.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import {
  buildCustomMessage,
  buildGreetingMessage,
  buildOrderMessage,
  buildProductMessage,
  buildQuoteMessage,
  buildWhatsappLink,
  formatWhatsappNumber,
} from '../services/whatsapp.js';
import {
  ValidationError,
  cleanInt,
  cleanList,
  cleanText,
  requireObject,
} from '../middleware/validate.js';
import { createAuthRouter, loadUser, sameOrigin } from './auth.js';
import { createAdminRouter } from './admin.js';

export function createApiRouter({ catalog, aiPreview, accounts, ledger, photos, adminEmails, aiPerIpLimit = config.ai.perIpLimit, registerPerIp }) {
  const router = Router();

  router.use('/auth', createAuthRouter({ accounts, registerPerIp, adminEmails }));
  router.use('/admin', createAdminRouter({ accounts, ledger, catalog, photos, adminEmails }));

  // La IA cuesta dinero. El límite real es por cuenta (accounts.reserve);
  // este es un respaldo por IP contra quien crea varias cuentas.
  const aiIpLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    limit: aiPerIpLimit,
    // Solo cuentan las imágenes generadas: un error (validación, IA sin saldo…) no gasta intentos.
    skipFailedRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Desde esta conexión ya se crearon muchos diseños hoy. Cuéntanos tu idea por WhatsApp y la hacemos realidad.',
      code: 'limite_ip',
    },
  });

  // Sin cuenta no se llega a la IA (ni se gasta el límite por IP).
  const requireUser = (req, res, next) => {
    if (req.user) return next();
    return res.status(401).json({ error: 'Entra con tu cuenta para crear diseños con IA.', code: 'requiere_cuenta' });
  };

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes. Intenta de nuevo en un minuto.' },
  });

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/config', async (_req, res) => {
    // Sin caché en el navegador: si Google o la IA se activan, la página lo sabe de inmediato.
    res.set('Cache-Control', 'no-cache');
    res.json({
      brandName: config.brandName,
      country: config.country,
      currency: config.currency,
      locale: config.locale,
      contactUrl: buildWhatsappLink(buildGreetingMessage()),
      quoteUrl: buildWhatsappLink(buildQuoteMessage()),
      whatsappDisplay: formatWhatsappNumber(),
      defaultPrice: config.defaultPrice,
      // La IA necesita cuentas: sin Supabase configurado, el botón no aparece.
      aiPreview: Boolean(aiPreview?.enabled && accounts.enabled),
      googleLogin: await accounts.googleEnabled(),
      // Diseños por cuenta y días que tarda cada uno en recargarse.
      aiPreviewLimit: config.ai.perAccountLimit,
      aiPreviewDays: config.ai.perAccountDays,
      // La IA se quedó sin saldo hace poco: el navegador muestra de una vez el aviso al dueño.
      aiOutOfCredits: Boolean(aiPreview?.outOfCredits?.()),
      aiNotifyUrl: buildWhatsappLink(config.messages.aiOutOfCredits()),
      // Con PUBLIC_URL, el mensaje de WhatsApp lleva el enlace a la imagen; sin ella, se adjunta a mano.
      aiPreviewLinked: Boolean(config.publicUrl),
    });
  });

  router.get('/products', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=60');
    const products = catalog.list().map((p) => ({
      ...p,
      // Enlace directo: «¡Hola! Me interesa pedir el llavero X. ¿Está disponible?»
      orderUrl: buildWhatsappLink(buildProductMessage(p, p.options[0])),
      // Cada opción (llavero / prendedor…) con su propio enlace directo.
      options: p.options.map((o) => ({ ...o, orderUrl: buildWhatsappLink(buildProductMessage(p, o)) })),
      // «Me gustó el llavero X y me gustaría personalizarlo…»
      customizeUrl: buildWhatsappLink(config.messages.productCustom(p.name)),
    }));
    res.json({ currency: config.currency, products });
  });

  router.post('/orders', writeLimiter, (req, res) => {
    const body = requireObject(req.body);
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new ValidationError('Tu bolsita está vacía.', 'items');
    }
    if (body.items.length > config.limits.maxItemsPerOrder) {
      throw new ValidationError('El pedido tiene demasiados productos distintos.', 'items');
    }

    // Agrupa por producto (y opción) para evitar líneas duplicadas.
    const lineMap = new Map();
    for (const raw of body.items) {
      const item = requireObject(raw, 'items');
      const productId = cleanText(item.productId, { field: 'productId', max: 60, required: true });
      const product = catalog.findAvailable(productId);
      if (!product) throw new ValidationError(`El producto "${productId}" no está disponible.`, 'productId');
      const quantity = cleanInt(item.quantity, { field: 'quantity', min: 1, max: config.limits.maxQuantityPerItem });
      // Si el producto tiene opciones (llavero / prendedor), sin elegir se usa la primera.
      const optionId = cleanText(item.option, { field: 'opción', max: 60 });
      const option = product.options.length
        ? (optionId ? product.options.find((o) => o.id === optionId) : product.options[0])
        : null;
      if (optionId && !option) throw new ValidationError(`«${product.name}» no tiene la opción "${optionId}".`, 'option');
      const key = `${product.id}|${option?.id ?? ''}`;
      const line = lineMap.get(key) ?? { product, option, quantity: 0 };
      line.quantity = Math.min(line.quantity + quantity, config.limits.maxQuantityPerItem);
      lineMap.set(key, line);
    }
    const lines = [...lineMap.values()];

    const customer = requireObject(body.customer ?? {}, 'customer');
    const { message, total, units } = buildOrderMessage(lines, {
      name: cleanText(customer.name, { field: 'nombre', max: 60 }),
      city: cleanText(customer.city, { field: 'ciudad', max: 60 }),
      notes: cleanText(customer.notes, { field: 'nota', max: 400, multiline: true }),
    });

    res.json({ url: buildWhatsappLink(message), message, total, units });
  });

  router.post('/custom-orders', writeLimiter, async (req, res) => {
    const body = requireObject(req.body);
    const data = {
      idea: cleanText(body.idea, { field: 'idea', max: 800, required: true, multiline: true }),
      colors: cleanList(body.colors, { field: 'colores', maxItems: 12, maxLength: 30 }),
      quantity: cleanInt(body.quantity, { field: 'cantidad', min: 1, max: 200, fallback: 1 }),
      deadline: cleanText(body.deadline, { field: 'fecha', max: 60 }),
      name: cleanText(body.name, { field: 'nombre', max: 60 }),
      city: cleanText(body.city, { field: 'ciudad', max: 60 }),
      baseProduct: null,
      previewUrl: '',
    };
    if (data.idea.length < 8) {
      throw new ValidationError('Cuéntanos un poquito más de tu idea (mínimo 8 caracteres).', 'idea');
    }
    const baseId = cleanText(body.baseProductId, { field: 'diseño base', max: 60 });
    if (baseId) {
      data.baseProduct = catalog.findAvailable(baseId);
      if (!data.baseProduct) throw new ValidationError('Ese diseño no está disponible.', 'baseProductId');
    }
    const previewId = cleanText(body.previewId, { field: 'imagen', max: 40 });
    const previewPath = previewId ? await aiPreview?.findPreview(previewId) : null;
    if (previewId && !previewPath) throw new ValidationError('La imagen de referencia ya no está disponible.', 'previewId');
    // Storage ya da un enlace completo; en disco se arma con PUBLIC_URL.
    if (/^https:\/\//.test(previewPath ?? '')) data.previewUrl = previewPath;
    else if (previewPath) data.previewUrl = config.publicUrl ? `${config.publicUrl}${previewPath}` : 'adjunta';
    const { message } = buildCustomMessage(data);
    res.json({ url: buildWhatsappLink(message), message });
  });

  router.post('/custom-previews', sameOrigin, loadUser(accounts), requireUser, aiIpLimiter, async (req, res) => {
    const body = requireObject(req.body);
    const input = {
      idea: cleanText(body.idea, { field: 'idea', max: 800, required: true, multiline: true }),
      colors: cleanList(body.colors, { field: 'colores', maxItems: 12, maxLength: 30 }),
      baseProductId: cleanText(body.baseProductId, { field: 'diseño base', max: 60 }),
    };
    if (input.idea.length < 8) {
      throw new ValidationError('Cuéntanos un poquito más de tu idea (mínimo 8 caracteres).', 'idea');
    }
    // Aparta el diseño antes de llamar a la IA; si algo falla, se devuelve.
    const useId = await accounts.reserve(req.user.id);
    let preview;
    try {
      preview = await aiPreview.generate(input);
    } catch (error) {
      await accounts.release(useId);
      throw error;
    }
    // Cuántos diseños le quedan a la cuenta (para mostrarlo en el botón).
    res.json({ ...preview, ai: await accounts.quota(req.user.id).catch(() => null) });
  });

  router.use((_req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada.' });
  });

  return router;
}
