/**
 * Estado de la bolsita (carrito). Solo guarda claves (id + opción) y cantidades; los precios
 * siempre vienen del catálogo y el total definitivo lo calcula el servidor.
 */
const STORAGE_KEY = 'pompi:bag:v1';
const MAX_QTY = 50;

/**
 * Cada línea se guarda con una clave: el id del producto y, si la tiene, la
 * opción elegida («papa-noel:prendedor»). Así el mismo llavero puede ir en
 * dos líneas distintas (uno de llavero y otro de prendedor).
 */
export const bagKey = (productId, option = '') => (option ? `${productId}:${option}` : productId);
export function parseBagKey(key) {
  const [productId, option = ''] = key.split(':');
  return { productId, option };
}

/** `isValid(key)` dice si una clave guardada sigue existiendo en el catálogo. */
export function createBagStore(isValid) {
  const listeners = new Set();
  /** @type {Map<string, number>} */
  const items = new Map();

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    for (const [id, qty] of saved) {
      if (typeof id === 'string' && isValid(id) && Number.isInteger(qty) && qty > 0) items.set(id, Math.min(qty, MAX_QTY));
    }
  } catch {
    // Almacenamiento corrupto o bloqueado: se empieza vacío.
  }

  function commit() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...items]));
    } catch {
      // Modo privado sin almacenamiento: la bolsita funciona igual en memoria.
    }
    for (const fn of listeners) fn(api);
  }

  const api = {
    entries: () => [...items],
    count: () => [...items.values()].reduce((a, b) => a + b, 0),
    isEmpty: () => items.size === 0,
    add(id, qty = 1) {
      items.set(id, Math.min((items.get(id) ?? 0) + qty, MAX_QTY));
      commit();
    },
    set(id, qty) {
      if (qty <= 0) items.delete(id);
      else items.set(id, Math.min(qty, MAX_QTY));
      commit();
    },
    remove(id) {
      items.delete(id);
      commit();
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(api);
      return () => listeners.delete(fn);
    },
  };
  return api;
}
