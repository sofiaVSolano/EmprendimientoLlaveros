/**
 * Genera los recursos gráficos originales de la marca:
 *
 *   assets/sprite.svg          ilustraciones de limpiapipas doblados (flor, espiral,
 *                              corazón, estrella, resorte, onda) + sticker de precio
 *   assets/textures/felt.svg   mosaico de fibras para la textura de felpa
 *
 * Cada forma se define UNA vez como trazo y se renderiza en capas
 * (pelusa → núcleo → vueltas del alambre → brillo), la misma receta que usa
 * js/lib/pipe.js para las cuerdas dinámicas.
 *
 * Uso:  node tools/build-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const r = (n) => Math.round(n * 10) / 10;
const poly = (pts, close = false) =>
  'M' + pts.map(([x, y]) => `${r(x)} ${r(y)}`).join(' L') + (close ? 'Z' : '');
const range = (from, to, step) => {
  const out = [];
  for (let t = from; t <= to + 1e-9; t += step) out.push(t);
  return out;
};

// ── Formas (viewBox 0 0 100 100) ───────────────────────────────────────────
const shapes = {
  // Rosa polar de 5 pétalos: un solo limpiapipas doblado en bucles.
  flower: poly(range(0, Math.PI, 0.03).map((t) => {
    const rad = 40 * Math.cos(5 * t);
    return [50 + rad * Math.cos(t - Math.PI / 2), 50 + rad * Math.sin(t - Math.PI / 2)];
  }), true),
  // Espiral de Arquímedes.
  spiral: poly(range(0.6, 5.2 * Math.PI, 0.12).map((t) => {
    const rad = (40 / (5.2 * Math.PI)) * t;
    return [50 + rad * Math.cos(t), 50 + rad * Math.sin(t)];
  })),
  // Corazón paramétrico.
  heart: poly(range(0, 2 * Math.PI, 0.06).map((t) => [
    50 + 2.45 * 16 * Math.sin(t) ** 3,
    47 - 2.45 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
  ]), true),
  // Estrella de 5 puntas (las uniones redondeadas la hacen "doblada").
  star: poly(range(0, 9, 1).map((i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? 19 : 44;
    return [50 + rad * Math.cos(a), 53 + rad * Math.sin(a)];
  }), true),
  // Resorte / cable de teléfono (trocoide con bucles).
  curl: poly(range(0, 23.5, 0.08).map((t) => [7 + 3.6 * t - 8 * Math.sin(t), 50 - 15 * Math.cos(t)])),
  // Onda para subrayados.
  wave: poly(range(6, 94, 1).map((x) => [x, 50 + 13 * Math.sin(((x - 6) / 88) * 4 * Math.PI)])),
};

// ── Capas de limpiapipas ───────────────────────────────────────────────────
// w = grosor del núcleo en unidades del viewBox.
function pipeLayers(id, w = 8) {
  const use = (attrs) => `<use href="#pcp-${id}" ${attrs}/>`;
  return [
    use(`stroke="currentColor" stroke-width="${w * 1.45}" opacity=".5" filter="url(#pc-fringe)"`),
    use(`stroke="currentColor" stroke-width="${w}" filter="url(#pc-fuzz)"`),
    use(`stroke="#2A0A1F" stroke-opacity=".2" stroke-width="${w}" stroke-dasharray="${r(w * 0.2)} ${r(w * 0.32)}" filter="url(#pc-fuzz)"`),
    use(`stroke="#fff" stroke-opacity=".5" stroke-width="${r(w * 0.3)}" stroke-dasharray="${r(w * 0.2)} ${r(w * 0.32)}" transform="translate(-${r(w * 0.1)} -${r(w * 0.14)})"`),
  ].join('\n      ');
}

const symbols = Object.keys(shapes).map((id) => {
  const extra =
    id === 'flower'
      ? `\n      <circle cx="50" cy="50" r="9" fill="#FFE14D" filter="url(#pc-fringe)"/>\n      <circle cx="50" cy="50" r="7" fill="#FFC21A" filter="url(#pc-fuzz)"/>`
      : '';
  return `  <symbol id="pc-${id}" viewBox="-6 -6 112 112">
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      ${pipeLayers(id, id === 'wave' ? 12 : 10.5)}${extra}
    </g>
  </symbol>`;
});

// Sticker de precio: estallido relleno con borde peludo.
const burst = poly(range(0, 35, 1).map((i) => {
  const a = (Math.PI * 2 * i) / 36 - Math.PI / 2;
  const rad = i % 2 ? 40 : 48;
  return [50 + rad * Math.cos(a), 50 + rad * Math.sin(a)];
}), true);

const sprite = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<!-- Generado por tools/build-assets.mjs — no editar a mano. -->
<defs>
${Object.entries(shapes).map(([id, d]) => `  <path id="pcp-${id}" d="${d}"/>`).join('\n')}
</defs>
${symbols.join('\n')}
  <symbol id="pc-burst" viewBox="0 0 100 100">
    <path d="${burst}" fill="currentColor" filter="url(#pc-fuzz)"/>
  </symbol>
</svg>
`;

// ── Mosaico de fibras (felpa) ──────────────────────────────────────────────
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261128);
const SIZE = 200;
const fibers = [];
for (let i = 0; i < 520; i++) {
  const x = rand() * SIZE, y = rand() * SIZE;
  const a = rand() * Math.PI * 2, len = 4 + rand() * 8, bend = (rand() - 0.5) * 6;
  const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
  const cx = (x + x2) / 2 - Math.sin(a) * bend, cy = (y + y2) / 2 + Math.cos(a) * bend;
  const light = rand() > 0.42;
  const d = `M${r(x)} ${r(y)}Q${r(cx)} ${r(cy)} ${r(x2)} ${r(y2)}`;
  // Repite en los bordes para que el mosaico no tenga costuras.
  for (const [ox, oy] of [[0, 0], [-SIZE, 0], [SIZE, 0], [0, -SIZE], [0, SIZE]]) {
    if (ox === 0 && oy === 0 || x + ox > -12 && x + ox < SIZE + 12 && y + oy > -12 && y + oy < SIZE + 12) {
      fibers.push(`<path d="${d}" transform="translate(${ox} ${oy})" class="${light ? 'l' : 'd'}" stroke-width="${r(0.5 + rand() * 0.7)}"/>`);
    }
  }
}
const felt = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
<style>path{fill:none;stroke-linecap:round}.l{stroke:#fff;stroke-opacity:.55}.d{stroke:#2A0A1F;stroke-opacity:.28}</style>
${fibers.join('\n')}
</svg>
`;

fs.mkdirSync(path.join(root, 'assets/textures'), { recursive: true });
fs.writeFileSync(path.join(root, 'assets/sprite.svg'), sprite);
fs.writeFileSync(path.join(root, 'assets/textures/felt.svg'), felt);
console.log('OK assets/sprite.svg', (sprite.length / 1024).toFixed(1) + 'KB');
console.log('OK assets/textures/felt.svg', (felt.length / 1024).toFixed(1) + 'KB');
