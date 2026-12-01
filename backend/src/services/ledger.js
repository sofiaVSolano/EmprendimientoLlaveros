/**
 * Cuentas del negocio para el panel /admin: ventas y fichas de llaveros.
 *
 * Los datos viven en las tablas public.ventas y public.recetas de Supabase
 * (ver supabase/schema.sql). Solo el servidor, con la clave secreta, las lee
 * o escribe; el navegador pasa siempre por /api/admin (routes/admin.js).
 *
 * Sin dependencias: se habla con la API REST de Supabase usando fetch.
 */
import { ValidationError, cleanText, requireObject } from '../middleware/validate.js';

export class LedgerError extends Error {
  constructor(message, status = 503, code = 'cuentas_no_disponibles') {
    super(message);
    this.name = 'LedgerError';
    this.status = status;
    this.code = code;
  }
}

/** Producto «sin llavero»: ventas de personalizados. */
export const GENERAL = 'general';
const MAX_MONEY = 1_000_000_000; // mil millones de pesos: más que eso es un error de tecleo
const ROW_LIMIT = 5000;
const TABLES = { ventas: 'ventas', recetas: 'recetas', compras: 'compras' };
const ORDER = { ventas: 'fecha.desc,id.desc', recetas: 'nombre.asc,id.asc', compras: 'fecha.desc,id.desc' };
const MAX_MATERIALS = 30;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanDate(value, today) {
  if (value === undefined || value === null || value === '') return today;
  if (typeof value !== 'string' || !ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new ValidationError('La fecha no es válida.', 'fecha');
  }
  // Ni fechas del futuro lejano ni de hace un siglo.
  const year = Number(value.slice(0, 4));
  if (year < 2000 || value > addDays(today, 1)) throw new ValidationError('La fecha no puede ser del futuro.', 'fecha');
  return value;
}

const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function cleanNumber(value, { field, label, min, max, integer = false, decimals = 2 }) {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new ValidationError(`Escribe ${label}.`, field);
  if (integer && !Number.isInteger(n)) throw new ValidationError(`${capital(label)} debe ser un número entero.`, field);
  if (n < min || n > max) throw new ValidationError(`${capital(label)} debe estar entre ${min} y ${max.toLocaleString('es-CO')}.`, field);
  const f = 10 ** decimals;
  return integer ? n : Math.round(n * f) / f;
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Id con el que un llavero nuevo (su ficha, fuera del catálogo) entra en las cuentas. */
export const fichaId = (recipeId) => `ficha-${recipeId}`;
export const isFichaId = (id) => /^ficha-\d{1,15}$/.test(id ?? '');

/**
 * Llavero de una venta: uno del catálogo o, si se pasa `fichas`
 * (ids «ficha-N» existentes), uno nuevo que solo tiene su ficha.
 */
function cleanProduct(value, catalog, fichas = null) {
  const id = cleanText(value, { field: 'producto', max: 60 });
  if (!id || id === GENERAL) return null;
  if (fichas && isFichaId(id)) {
    if (!fichas.has(id)) throw new ValidationError('Ese llavero ya no existe.', 'producto');
    return id;
  }
  // Se aceptan también llaveros que ya no están a la venta: siguen teniendo historia.
  if (!catalog.has(id)) throw new ValidationError('Ese llavero no está en el catálogo.', 'producto');
  return id;
}

/** Limpia una venta que llega del formulario. */
export function cleanSale(raw, { catalog, today, fichas }) {
  const body = requireObject(raw);
  const sale = {
    fecha: cleanDate(body.fecha, today),
    producto_id: cleanProduct(body.producto, catalog, fichas),
    descripcion: cleanText(body.descripcion, { field: 'descripcion', max: 80 }),
    cantidad: cleanNumber(body.cantidad, { field: 'cantidad', label: 'la cantidad', min: 1, max: 10_000, integer: true }),
    total: Math.round(cleanNumber(body.total, { field: 'total', label: 'cuánto recibiste', min: 0, max: MAX_MONEY })),
    // Propina: aparte del precio, para no inflar lo que vale cada llavero.
    propina: body.propina === undefined || body.propina === null || body.propina === ''
      ? 0
      : Math.round(cleanNumber(body.propina, { field: 'propina', label: 'la propina', min: 0, max: MAX_MONEY })),
    cliente: cleanText(body.cliente, { field: 'cliente', max: 80 }),
    nota: cleanText(body.nota, { field: 'nota', max: 300 }),
  };
  if (!sale.producto_id && !sale.descripcion) {
    throw new ValidationError('Cuenta qué llavero personalizado vendiste.', 'descripcion');
  }
  return sale;
}

/**
 * Limpia la ficha de un llavero: los materiales que lleva UNO.
 * `costo` (precio por unidad del material) es opcional: sin él, no se suma.
 */
export function cleanRecipe(raw, { catalog, isPhotoUrl = () => false }) {
  const body = requireObject(raw);
  const foto = cleanText(body.foto, { field: 'foto', max: 300 });
  if (foto && !isPhotoUrl(foto)) throw new ValidationError('Esa foto no es válida. Súbela de nuevo.', 'foto');
  // Precio de venta: solo para llaveros nuevos (los del catálogo usan el suyo).
  const precio = body.precio === undefined || body.precio === null || body.precio === ''
    ? null
    : Math.round(cleanNumber(body.precio, { field: 'precio', label: 'el precio de venta', min: 0, max: MAX_MONEY }));
  const producto_id = cleanProduct(body.producto, catalog);
  const nombre = cleanText(body.nombre, { field: 'nombre', max: 60 }) || (producto_id ? catalog.get(producto_id)?.name ?? '' : '');
  if (!nombre) throw new ValidationError('Ponle nombre al llavero.', 'nombre');
  if (!Array.isArray(body.materiales) || body.materiales.length === 0) {
    throw new ValidationError('Agrega al menos un material.', 'materiales');
  }
  if (body.materiales.length > MAX_MATERIALS) {
    throw new ValidationError(`Máximo ${MAX_MATERIALS} materiales por llavero.`, 'materiales');
  }
  const materiales = body.materiales.map((m) => {
    const item = requireObject(m, 'materiales');
    const costo = item.costo === undefined || item.costo === null || item.costo === ''
      ? null
      : cleanNumber(item.costo, { field: 'materiales', label: 'el precio por unidad', min: 0, max: MAX_MONEY });
    return {
      material: cleanText(item.material, { field: 'materiales', max: 60, required: true }),
      color: cleanText(item.color, { field: 'materiales', max: 30 }),
      cantidad: cleanNumber(item.cantidad, { field: 'materiales', label: 'la cantidad de cada material', min: 0.01, max: 10_000 }),
      unidad: cleanText(item.unidad, { field: 'materiales', max: 20 }) || 'unidades',
      costo,
    };
  });
  return {
    nombre,
    producto_id,
    materiales,
    foto,
    precio: producto_id ? null : precio,
    nota: cleanText(body.nota, { field: 'nota', max: 300 }),
  };
}

/** Lo que cuesta hacer UN llavero según su ficha (solo los materiales con precio). */
export const recipeCost = (materiales) =>
  materiales.reduce((sum, m) => sum + (m.costo === null || m.costo === undefined ? 0 : m.cantidad * m.costo), 0);

/**
 * Totales por llavero y del negocio.
 * El costo sale de la ficha de cada llavero: lo que cuesta hacer uno
 * (materiales × precio) por cada llavero vendido. Ganancia = recibido − costo.
 * Los personalizados y los llaveros sin ficha no tienen costo calculado.
 * «Recibido» incluye las propinas; `propinas` las muestra aparte.
 */
export function summarize(recetas, ventas, products) {
  const names = new Map(products.map((p) => [p.id, p.name]));
  // Costo de UN llavero según su ficha (si hay varias, manda la primera).
  const unitCost = new Map();
  for (const r of recetas ?? []) {
    const id = r.producto_id ?? fichaId(r.id);
    if (!unitCost.has(id)) unitCost.set(id, Math.round(recipeCost(r.materiales ?? [])));
  }
  const rows = new Map();
  const row = (id) => {
    const key = id ?? GENERAL;
    if (!rows.has(key)) {
      rows.set(key, {
        producto: key,
        nombre: id ? names.get(id) ?? id : 'Personalizados',
        costoUnitario: id ? unitCost.get(id) ?? null : null,
        costo: 0,
        recibido: 0,
        propinas: 0,
        vendidos: 0,
      });
    }
    return rows.get(key);
  };
  // Primero todos los del catálogo, en su orden, aunque no tengan movimientos.
  for (const p of products) row(p.id);
  for (const v of ventas) {
    const r = row(v.producto_id);
    const propina = Number(v.propina ?? 0);
    r.recibido += Number(v.total) + propina;
    r.propinas += propina;
    r.vendidos += Number(v.cantidad);
    r.costo += (r.costoUnitario ?? 0) * Number(v.cantidad);
  }
  const porProducto = [...rows.values()].map((r) => ({ ...r, ganancia: r.recibido - r.costo }));
  const costo = porProducto.reduce((s, r) => s + r.costo, 0);
  const recibido = porProducto.reduce((s, r) => s + r.recibido, 0);
  const vendidos = porProducto.reduce((s, r) => s + r.vendidos, 0);
  const propinas = porProducto.reduce((s, r) => s + r.propinas, 0);
  // Vendidos sin ficha con precios: su ganancia está inflada; el panel lo avisa.
  const sinCosto = porProducto.filter((r) => r.producto !== GENERAL && r.vendidos > 0 && !r.costoUnitario).map((r) => r.nombre);
  return { costo, recibido, propinas, ganancia: recibido - costo, vendidos, sinCosto, porProducto };
}

/** Limpia una compra de material al por mayor (ej: 100 limpiapipas por $20.000). */
export function cleanPurchase(raw, { today }) {
  const body = requireObject(raw);
  return {
    fecha: cleanDate(body.fecha, today),
    producto_id: null,
    elemento: cleanText(body.elemento, { field: 'elemento', max: 60, required: true }),
    color: cleanText(body.color, { field: 'color', max: 30 }),
    cantidad: cleanNumber(body.cantidad, { field: 'cantidad', label: 'la cantidad que compraste', min: 0.01, max: 1_000_000 }),
    unidad: cleanText(body.unidad, { field: 'unidad', max: 20 }) || 'unidades',
    total: Math.round(cleanNumber(body.total, { field: 'total', label: 'cuánto pagaste', min: 0, max: MAX_MONEY })),
    proveedor: cleanText(body.proveedor, { field: 'proveedor', max: 80 }),
    nota: cleanText(body.nota, { field: 'nota', max: 300 }),
  };
}

const MAX_PURCHASE_ITEMS = 40;

/**
 * Varias compras de una vez (la misma fecha, tienda y nota):
 * { fecha, proveedor, nota, items: [{ elemento, color, cantidad, unidad, total }] }.
 * Los errores dicen en qué material está el problema.
 */
export function cleanPurchases(raw, { today }) {
  const body = requireObject(raw);
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new ValidationError('Agrega al menos un material.', 'items');
  }
  if (body.items.length > MAX_PURCHASE_ITEMS) {
    throw new ValidationError(`Máximo ${MAX_PURCHASE_ITEMS} materiales por compra.`, 'items');
  }
  return body.items.map((item, i) => {
    try {
      return cleanPurchase({ ...requireObject(item, 'items'), fecha: body.fecha, proveedor: body.proveedor, nota: body.nota }, { today });
    } catch (err) {
      if (err instanceof ValidationError && body.items.length > 1) {
        const name = typeof item?.elemento === 'string' && item.elemento.trim() ? `«${item.elemento.trim()}»` : `el material ${i + 1}`;
        err.message = `En ${name}: ${err.message.charAt(0).toLowerCase()}${err.message.slice(1)}`;
        err.index = i;
      }
      throw err;
    }
  });
}

/** Colores que sirven para cualquier color: vacío, «Variado», «Variado pastel», «Surtido»… */
export const isMixedColor = (color) => {
  const c = normText(color);
  return !c || c.startsWith('variad') || c.startsWith('surtid') || c.startsWith('mixt');
};

/** «Ojitos» = «ojitos » = «Ojítos»: para juntar el mismo material escrito distinto. */
const normText = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** «unidad» = «unidades» = «u»; «metro» = «metros»; «paquete» = «paquetes». */
const normUnit = (s) => {
  const u = normText(s).replace(/\.$/, '');
  if (!u || u === 'u' || u === 'und' || u === 'un') return 'unidad';
  return u.replace(/s$/, '').replace(/e$/, '');
};
const groupKey = (material, color, unidad) => `${normText(material)}|${normText(color)}|${normUnit(unidad)}`;

/**
 * Inventario de material y cuánto falta para recuperar lo invertido.
 *
 * - Las compras se juntan por material + color + unidad. Una compra sin color
 *   o de color variado («Variado», «Variado pastel»…) sirve para ese material
 *   de cualquier color, si no hay una de su color exacto. Lo usado se descuenta
 *   primero de la que se compró antes.
 * - Lo usado sale de las ventas desde la primera compra de ese material:
 *   cada llavero vendido gasta lo que dice su ficha.
 * - «Alcanza para» = con lo que queda, cuántos llaveros completos salen
 *   (manda el material que se acaba primero).
 * - Recuperar: lo invertido en compras contra lo recibido (con propinas)
 *   desde la primera compra.
 */
export function inventory(compras, recetas, ventas, products) {
  const groups = new Map();
  for (const c of compras ?? []) {
    const key = groupKey(c.elemento, c.color, c.unidad);
    if (!groups.has(key)) {
      groups.set(key, { key, material: c.elemento, color: c.color ?? '', unidad: c.unidad, comprado: 0, invertido: 0, desde: c.fecha, usado: 0 });
    }
    const g = groups.get(key);
    g.comprado += Number(c.cantidad);
    g.invertido += Number(c.total);
    if (c.fecha < g.desde) g.desde = c.fecha;
  }
  /**
   * Compras que surten a este material de la ficha: la de su color exacto o,
   * si no hay, todas las sin color / de color variado (de la más vieja a la más nueva).
   */
  const sources = (m) => {
    const exact = groups.get(groupKey(m.material, m.color, m.unidad));
    if (exact) return [exact];
    const mat = normText(m.material);
    const unit = normUnit(m.unidad);
    return [...groups.values()]
      .filter((g) => normText(g.material) === mat && normUnit(g.unidad) === unit && isMixedColor(g.color))
      .sort((a, b) => a.desde.localeCompare(b.desde));
  };

  // Ficha de cada llavero (si hay varias, manda la primera, como en summarize).
  const fichas = new Map();
  for (const r of recetas ?? []) {
    const id = r.producto_id ?? fichaId(r.id);
    if (!fichas.has(id)) fichas.set(id, r.materiales ?? []);
  }

  for (const v of ventas ?? []) {
    for (const m of fichas.get(v.producto_id) ?? []) {
      const from = sources(m).filter((g) => v.fecha >= g.desde);
      let need = Number(v.cantidad) * Number(m.cantidad);
      // Se gasta de la primera hasta que se acabe; lo que sobre, de la siguiente.
      from.forEach((g, i) => {
        const take = i === from.length - 1 ? need : Math.min(need, Math.max(0, g.comprado - g.usado));
        g.usado += take;
        need -= take;
      });
    }
  }
  const round = (n) => Math.round(n * 100) / 100;
  for (const g of groups.values()) g.quedan = round(Math.max(0, g.comprado - g.usado));
  const materiales = [...groups.values()].map((g) => ({
    material: g.material,
    color: g.color,
    unidad: g.unidad,
    comprado: round(g.comprado),
    usado: round(g.usado),
    quedan: g.quedan,
    invertido: g.invertido,
    precioUnidad: g.comprado > 0 ? round(g.invertido / g.comprado) : null,
    desde: g.desde,
  }));

  const names = new Map(products.map((p) => [p.id, p]));
  const llaveros = [];
  for (const [id, mats] of fichas) {
    const p = names.get(id);
    if (!p || !mats.length) continue;
    let alcanza = Infinity;
    let limita = null;
    const faltan = [];
    for (const m of mats) {
      const from = sources(m);
      const label = [m.material, m.color].filter(Boolean).join(' ');
      if (!from.length) { faltan.push(label); continue; }
      const left = from.reduce((s, g) => s + g.quedan, 0);
      const n = Math.floor((left + 1e-9) / Number(m.cantidad));
      if (n < alcanza) { alcanza = n; limita = label; }
    }
    llaveros.push({
      producto: id,
      nombre: p.name,
      precio: p.price ?? null,
      // Si falta comprar algún material, aún no sale ninguno completo.
      alcanza: faltan.length || alcanza === Infinity ? 0 : alcanza,
      limita: faltan.length ? null : limita,
      faltan,
    });
  }

  const invertido = materiales.reduce((s, m) => s + m.invertido, 0);
  const desde = materiales.reduce((d, m) => (!d || m.desde < d ? m.desde : d), null);
  const recibido = desde
    ? (ventas ?? []).filter((v) => v.fecha >= desde).reduce((s, v) => s + Number(v.total) + Number(v.propina ?? 0), 0)
    : 0;
  return {
    invertido,
    recibido,
    desde,
    falta: Math.max(0, invertido - recibido),
    materiales,
    llaveros,
  };
}

/** Fecha de hoy en Colombia (YYYY-MM-DD). */
export const todayIn = (timeZone = 'America/Bogota') =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export function createLedger({ url, serviceKey, fetchImpl = fetch } = {}) {
  const enabled = Boolean(url && serviceKey);
  const base = enabled ? new URL(url).origin : '';

  async function call(path, { method = 'GET', body, query = {} } = {}) {
    const target = new URL(`${base}/rest/v1/${path}`);
    for (const [k, v] of Object.entries(query)) target.searchParams.set(k, v);
    const headers = { apikey: serviceKey, Accept: 'application/json', Prefer: 'return=representation' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await fetchImpl(target, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      console.error('[admin] sin respuesta de Supabase:', err.name);
      throw new LedgerError('No pudimos conectarnos con la base de datos. Intenta de nuevo en un momento.');
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* respuesta vacía */ }
    if (!response.ok) {
      console.error(`[admin] ${method} ${path} falló`, response.status, data?.code, data?.message);
      if (data?.code === 'PGRST205' || data?.code === '42P01') {
        console.error('[admin] ⚠ Falta correr backend/supabase/schema.sql en el SQL Editor de Supabase.');
      }
      throw new LedgerError('La base de datos no respondió bien. Intenta de nuevo en un momento.');
    }
    return data;
  }

  const tableOf = (kind) => {
    const table = TABLES[kind];
    if (!table) throw new LedgerError('Ese registro no existe.', 404, 'no_existe');
    return table;
  };
  const idOf = (raw) => {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 1) throw new LedgerError('Ese registro no existe.', 404, 'no_existe');
    return id;
  };

  return {
    enabled,

    async list(kind) {
      return call(tableOf(kind), { query: { select: '*', order: ORDER[kind], limit: String(ROW_LIMIT) } });
    },

    async add(kind, row) {
      const [created] = await call(tableOf(kind), { method: 'POST', body: row });
      return created;
    },

    /** Varias filas en una sola llamada (se guardan todas o ninguna). */
    async addMany(kind, rows) {
      return call(tableOf(kind), { method: 'POST', body: rows });
    },

    async update(kind, rawId, row) {
      const rows = await call(tableOf(kind), { method: 'PATCH', body: row, query: { id: `eq.${idOf(rawId)}` } });
      if (!rows?.length) throw new LedgerError('Ese registro ya no existe.', 404, 'no_existe');
      return rows[0];
    },

    async remove(kind, rawId) {
      const rows = await call(tableOf(kind), { method: 'DELETE', query: { id: `eq.${idOf(rawId)}` } });
      if (!rows?.length) throw new LedgerError('Ese registro ya no existe.', 404, 'no_existe');
    },
  };
}
