/**
 * Inserta assets/sprite.svg (ilustraciones de limpiapipas) en el documento
 * para que <use href="#pc-flower"> funcione en todas las páginas.
 * Los filtros que usa el sprite (#pc-fuzz, #pc-fringe) viven en el HTML.
 */
export async function loadSprite(url = '/assets/sprite.svg') {
  try {
    const res = await fetch(url);
    if (!res.ok) return;
    const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg.nodeName !== 'svg') return;
    svg.setAttribute('class', 'defs');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    document.body.prepend(document.importNode(svg, true));
  } catch {
    // Sin sprite solo se pierden las decoraciones.
  }
}
