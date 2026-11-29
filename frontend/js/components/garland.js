/**
 * Guirnalda: llaveros colgando de una cuerda de limpiapipas horizontal.
 * Se usa en el cierre. Toma los productos del catálogo, así que se
 * actualiza sola al agregar nuevos.
 */
import { productImg } from '../lib/images.js';
import { $, h } from '../lib/dom.js';

export function renderGarland(products, swing, { root = $('[data-garland]'), max = 5 } = {}) {
  const layer = root?.querySelector('[data-garland-hangers]');
  const rope = root?.querySelector('.rope path[data-pipe-source], .rope path');
  if (!root || !layer || !rope) return;

  const picks = products.slice(0, max);
  const hangers = picks.map((product, i) => {
    const front = product.images[0];
    const el = h(
      'a',
      { class: 'hanger', href: `/productos#p-${product.id}`, 'data-link': '', 'aria-label': `Ver ${product.name}` },
      productImg(front, { sizes: '(max-width: 900px) 34vw, 15vw' }),
    );
    layer.append(el);
    swing.add(el, { idle: 2 + (i % 3), speed: 0.9 + (i % 3) * 0.25 });
    return el;
  });

  // Reparte los llaveros a lo largo de la curva real de la cuerda.
  const n = picks.length;
  const fractions = picks.map((_, i) => (n === 1 ? 0.5 : 0.14 + (0.72 * i) / (n - 1)));
  const viewBox = { w: 600, h: 120 };
  const total = rope.getTotalLength();
  const samples = Array.from({ length: 120 }, (_, i) => rope.getPointAtLength((i / 119) * total));
  const yAt = (x) => samples.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best)).y;

  function layout() {
    const svgBox = rope.ownerSVGElement.getBoundingClientRect();
    const box = root.getBoundingClientRect();
    const sx = svgBox.width / viewBox.w;
    const sy = svgBox.height / viewBox.h;
    hangers.forEach((el, i) => {
      const x = fractions[i] * viewBox.w;
      el.style.left = `${svgBox.left - box.left + x * sx}px`;
      el.style.top = `${svgBox.top - box.top + yAt(x) * sy - 12}px`;
    });
  }
  layout();
  new ResizeObserver(layout).observe(root);
}
