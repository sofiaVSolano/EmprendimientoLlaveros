/**
 * Catálogo de productos.
 *
 * La única fuente de verdad es `src/data/catalog.json`. Para añadir un
 * llavero basta con agregar una entrada allí (y sus fotos en /media/products):
 * la API y la web lo muestran sin tocar ningún componente.
 * Con `"collection": "exoticos"` sale en la sección «Llaveros exóticos».
 * Con `"options"` el cliente elige cómo lo quiere (p. ej. llavero o prendedor).
 */
import fs from 'node:fs';
import { config } from '../config/index.js';
import { describeImage } from './media.js';

const ID_PATTERN = /^[a-z0-9-]{1,60}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const COLLECTIONS = ['clasicos', 'exoticos'];

function assert(condition, message) {
  if (!condition) throw new Error(`catalog.json: ${message}`);
}

function validateProduct(p, index) {
  const where = `producto #${index + 1}`;
  assert(ID_PATTERN.test(p.id ?? ''), `${where}: "id" debe ser minúsculas, números y guiones`);
  assert(typeof p.name === 'string' && p.name.trim(), `${where}: falta "name"`);
  // Sin "price" propio, el producto usa el precio vigente de config/business.js.
  const price = p.price ?? config.defaultPrice;
  assert(Number.isInteger(price) && price > 0, `${where}: "price" debe ser un entero positivo en COP`);
  assert(Array.isArray(p.images) && p.images.length > 0, `${where}: necesita al menos una imagen`);
  for (const img of p.images) {
    assert(typeof img.src === 'string' && img.src.startsWith('/media/'), `${where}: cada imagen debe estar en /media/`);
    assert(typeof img.alt === 'string' && img.alt.trim(), `${where}: cada imagen necesita "alt"`);
  }
  const theme = p.theme ?? {};
  for (const key of ['main', 'accent']) {
    assert(HEX.test(theme[key] ?? ''), `${where}: theme.${key} debe ser un color #RRGGBB`);
  }
  // Colección: 'clasicos' (por defecto) o 'exoticos' (colores poco comunes, sección aparte).
  const collection = p.collection ?? 'clasicos';
  assert(COLLECTIONS.includes(collection), `${where}: "collection" debe ser ${COLLECTIONS.join(' o ')}`);
  // Medidas opcionales en cm: { height, width, heightFrom?, widthFrom? } (p. ej. «de ala a ala»).
  const size = p.size ?? null;
  if (size) {
    for (const key of ['height', 'width']) {
      assert(typeof size[key] === 'number' && size[key] > 0 && size[key] < 100, `${where}: size.${key} debe ser un número de cm entre 0 y 100`);
    }
    for (const key of ['heightFrom', 'widthFrom']) {
      assert(size[key] === undefined || (typeof size[key] === 'string' && size[key].trim()), `${where}: size.${key} debe ser un texto`);
    }
  }
  // Opciones de armado opcionales (p. ej. llavero con argolla o prendedor con gancho):
  // [{ id, label, detail? }]. La primera es la que viene marcada.
  const options = p.options ?? [];
  assert(Array.isArray(options), `${where}: "options" debe ser una lista`);
  for (const o of options) {
    assert(ID_PATTERN.test(o?.id ?? ''), `${where}: cada opción necesita un "id" en minúsculas`);
    assert(typeof o.label === 'string' && o.label.trim(), `${where}: cada opción necesita "label"`);
    assert(o.detail === undefined || typeof o.detail === 'string', `${where}: "detail" de la opción debe ser un texto`);
  }
  assert(new Set(options.map((o) => o.id)).size === options.length, `${where}: hay opciones repetidas`);
  return Object.freeze({
    id: p.id,
    collection,
    name: p.name.trim(),
    tagline: p.tagline ?? '',
    description: p.description ?? '',
    price,
    available: p.available !== false,
    theme: Object.freeze({ ...theme }),
    colors: Array.isArray(p.colors) ? [...p.colors] : [],
    size: size ? Object.freeze({ ...size }) : null,
    options: options.map((o) => Object.freeze({ id: o.id, label: o.label.trim(), detail: o.detail?.trim() ?? '' })),
    // Tamaño real + srcset: el navegador reserva el espacio y baja solo la variante necesaria.
    images: p.images.map((img) =>
      Object.freeze(describeImage({ src: img.src, view: img.view ?? '', alt: img.alt }, config.paths.media)),
    ),
  });
}

export function loadCatalog(file = config.paths.catalog) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert(Array.isArray(raw.products), '"products" debe ser una lista');
  const products = raw.products.map(validateProduct);
  const ids = new Set(products.map((p) => p.id));
  assert(ids.size === products.length, 'hay ids de producto repetidos');
  return createCatalog(products);
}

export function createCatalog(products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  return Object.freeze({
    list: () => products.filter((p) => p.available),
    /** Todos, también los que ya no se venden (para las cuentas del panel /admin). */
    all: () => products,
    has: (id) => byId.has(id),
    get: (id) => byId.get(id) ?? null,
    findAvailable: (id) => {
      const product = byId.get(id);
      return product && product.available ? product : null;
    },
  });
}
