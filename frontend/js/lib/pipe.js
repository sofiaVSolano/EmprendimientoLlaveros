/**
 * Limpiapipas dinámicos.
 *
 * Convierte cualquier <path data-pipe="12"> (12 = grosor) en un limpiapipas
 * de cuatro capas: pelusa, núcleo, vueltas del alambre y brillo. Es la misma
 * receta que usan las ilustraciones de assets/sprite.svg.
 *
 *   <svg class="pipe-svg tx-rana" viewBox="0 0 600 120">
 *     <path data-pipe="18" d="M0 40 C 120 110 ..."/>
 *   </svg>
 *
 * El color se toma de `color` (clases .tx-*).
 */
const SVG_NS = 'http://www.w3.org/2000/svg';

export function pipeLayers(d, width) {
  const w = Number(width) || 12;
  const dash = `${(w * 0.2).toFixed(1)} ${(w * 0.32).toFixed(1)}`;
  const layers = [
    { stroke: 'currentColor', 'stroke-width': w * 1.45, opacity: 0.5, filter: 'url(#pc-fringe)' },
    { stroke: 'currentColor', 'stroke-width': w, filter: 'url(#pc-fuzz)' },
    { stroke: '#2A0A1F', 'stroke-opacity': 0.2, 'stroke-width': w, 'stroke-dasharray': dash, filter: 'url(#pc-fuzz)' },
    {
      stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': w * 0.3, 'stroke-dasharray': dash,
      transform: `translate(${-(w * 0.1).toFixed(1)} ${-(w * 0.14).toFixed(1)})`,
    },
  ];
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('fill', 'none');
  g.setAttribute('stroke-linecap', 'round');
  g.setAttribute('stroke-linejoin', 'round');
  g.dataset.pipeGroup = '';
  for (const attrs of layers) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
    g.append(p);
  }
  return g;
}

/** Reemplaza cada path[data-pipe] dentro de `root` por su versión de limpiapipas. */
export function enhancePipes(root = document) {
  for (const path of root.querySelectorAll('path[data-pipe]')) {
    const group = pipeLayers(path.getAttribute('d'), path.dataset.pipe);
    // Conserva el path original (invisible) para medir longitudes desde JS.
    path.removeAttribute('data-pipe');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'none');
    path.dataset.pipeSource = '';
    path.after(group);
  }
}
