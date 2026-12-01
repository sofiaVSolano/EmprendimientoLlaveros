/**
 * Panel de la administradora: ventas, compras de material y fichas de llaveros.
 *
 *   GET    /api/admin/me             ¿la sesión actual es de una administradora?
 *   GET    /api/admin/cuentas        ventas, fichas, llaveros y el resumen
 *   POST   /api/admin/ventas         registra una venta
 *   PUT    /api/admin/ventas/:id     la corrige
 *   DELETE /api/admin/ventas/:id     la borra
 *   (lo mismo para /api/admin/recetas: la ficha de materiales de cada
 *   llavero, de donde sale el costo de cada uno; y /api/admin/compras:
 *   material comprado al por mayor, para el inventario y la inversión;
 *   POST /api/admin/compras con { items: [...] } guarda varios materiales de una vez)
 *   POST   /api/admin/fotos          sube la foto de una ficha (bytes de la imagen) → { url }
 *
 * Una ficha de un llavero nuevo (fuera del catálogo) entra a las cuentas
 * como «ficha-N»: se le pueden anotar ventas como a cualquier otro.
 *
 * Solo entran las cuentas cuyo correo está en ADMIN_EMAILS (y confirmado).
 * Se usa la misma sesión del sitio (cookies HttpOnly, ver routes/auth.js).
 */
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config/index.js';
import { LedgerError, cleanPurchase, cleanPurchases, cleanRecipe, cleanSale, fichaId, inventory, isFichaId, summarize, todayIn } from '../services/ledger.js';
import { PHOTO_MAX_BYTES } from '../services/photos.js';
import { loadUser, sameOrigin } from './auth.js';

/** ¿Esta cuenta (confirmada) está en ADMIN_EMAILS? */
export function makeIsAdmin(adminEmails = config.adminEmails) {
  const admins = new Set(adminEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const isAdmin = (user) => Boolean(user?.confirmed && admins.has(String(user.email ?? '').toLowerCase()));
  isAdmin.configured = admins.size > 0;
  return isAdmin;
}

export function createAdminRouter({ accounts, ledger, catalog, photos, adminEmails = config.adminEmails }) {
  const router = Router();
  const isAdmin = makeIsAdmin(adminEmails);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    next();
  });
  router.use(sameOrigin);

  router.use((_req, res, next) => {
    if (accounts.enabled && ledger.enabled && isAdmin.configured) return next();
    return res.status(503).json({
      error: 'El panel no está configurado: faltan Supabase o ADMIN_EMAILS en el servidor.',
      code: 'admin_no_configurado',
    });
  });

  router.use(loadUser(accounts));

  router.get('/me', (req, res) => {
    res.json({ user: req.user ? { email: req.user.email } : null, admin: isAdmin(req.user) });
  });

  router.use((req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Entra con tu cuenta.', code: 'requiere_cuenta' });
    if (!isAdmin(req.user)) return res.status(403).json({ error: 'Esta cuenta no es administradora.', code: 'no_admin' });
    return next();
  });

  // Respaldo contra un script desbocado; una persona nunca llega a esto.
  router.use(rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

  /** Llaveros para las cuentas: los del catálogo y los nuevos que solo tienen ficha. */
  const products = (recetas) => [
    ...catalog.all().map((p) => ({ id: p.id, nombre: p.name, precio: p.price, disponible: p.available, foto: p.images[0]?.src ?? '' })),
    ...(recetas ?? []).filter((r) => !r.producto_id).map((r) => ({ id: fichaId(r.id), nombre: r.nombre, precio: r.precio ?? null, disponible: true, foto: r.foto ?? '', ficha: true })),
  ];

  /** Ids «ficha-N» que existen ahora (para validar ventas de llaveros nuevos). */
  const currentFichas = async () => new Set(products(await ledger.list('recetas')).filter((p) => p.ficha).map((p) => p.id));

  router.get('/cuentas', async (_req, res) => {
    // Las fichas son lo más nuevo: si falta su tabla (schema.sql sin correr), el resto sigue andando.
    const [ventas, recetas, compras] = await Promise.all([
      ledger.list('ventas'),
      ledger.list('recetas').catch(() => null),
      ledger.list('compras').catch(() => null),
    ]);
    const productos = products(recetas);
    const names = productos.map((p) => ({ id: p.id, name: p.nombre, price: p.precio }));
    res.json({
      productos,
      ventas,
      recetas,
      compras,
      resumen: summarize(recetas, ventas, names),
      inventario: inventory(compras, recetas, ventas, names),
      hoy: todayIn(),
      fotos: Boolean(photos?.enabled),
    });
  });

  router.post('/fotos', express.raw({ type: () => true, limit: PHOTO_MAX_BYTES }), async (req, res) => {
    if (!photos?.enabled) return res.status(503).json({ error: 'Las fotos no están disponibles.', code: 'fotos_no_disponibles' });
    res.status(201).json({ url: await photos.save(req.body) });
  });

  const cleaners = { ventas: cleanSale, recetas: cleanRecipe, compras: cleanPurchase };
  const clean = async (kind, body) => ({
    ...cleaners[kind](body, {
      catalog,
      today: todayIn(),
      isPhotoUrl: (u) => Boolean(photos?.isPhotoUrl(u)),
      fichas: kind === 'ventas' && isFichaId(body?.producto) ? await currentFichas() : null,
    }),
  });

  // Una compra con varios materiales: { fecha, proveedor, nota, items: [...] }.
  router.post('/compras', async (req, res, next) => {
    if (!Array.isArray(req.body?.items)) return next();
    const rows = cleanPurchases(req.body, { today: todayIn() });
    res.status(201).json(await ledger.addMany('compras', rows));
  });

  for (const kind of Object.keys(cleaners)) {
    router.post(`/${kind}`, async (req, res) => {
      res.status(201).json(await ledger.add(kind, await clean(kind, req.body)));
    });
    router.put(`/${kind}/:id`, async (req, res) => {
      res.json(await ledger.update(kind, req.params.id, await clean(kind, req.body)));
    });
    router.delete(`/${kind}/:id`, async (req, res) => {
      if (kind === 'recetas') {
        // Un llavero nuevo con ventas no se borra: se perderían sus cuentas.
        const id = fichaId(Number(req.params.id));
        const used = (await ledger.list('ventas')).filter((r) => r.producto_id === id).length;
        if (used) {
          throw new LedgerError(`Este llavero tiene ${used} venta(s). Cámbialas de llavero o bórralas primero.`, 409, 'ficha_en_uso');
        }
      }
      await ledger.remove(kind, req.params.id);
      res.status(204).end();
    });
  }

  return router;
}
