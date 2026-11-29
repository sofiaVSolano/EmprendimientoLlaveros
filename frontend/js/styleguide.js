/**
 * Guía viva del sistema de diseño (/design-system).
 * Lee los tokens desde el CSS en tiempo real, así la guía nunca queda
 * desactualizada respecto a css/tokens.css.
 */
import { $, $$, h } from './lib/dom.js';
import { api } from './lib/api.js';
import { contrast, level } from './lib/contrast.js';
import { enhancePipes, pipeLayers } from './lib/pipe.js';
import { loadSprite } from './lib/sprite.js';
import { createSwingSystem } from './lib/swing.js';
import { renderCatalog } from './components/catalog.js';
import { toast } from './components/toast.js';

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().toUpperCase();

const PALETTE = [
  {
    group: 'Principal',
    colors: [
      ['fucsia-500', 'Fucsia', 'Color de marca: hero, pie, logotipo'],
      ['fucsia-300', 'Fucsia suave', 'Notas, fondos de etiquetas'],
      ['fucsia-700', 'Fucsia profundo', '--link: texto pequeño de color'],
    ],
  },
  {
    group: 'Secundarios',
    colors: [
      ['uva-500', 'Uva', 'Superficie de pasos, foco, sombra doble'],
      ['uva-300', 'Uva suave', 'Brillo de texturas uva'],
      ['pollito-500', 'Pollito', 'Acción principal, cinta, stickers'],
      ['pollito-600', 'Oro', 'Vueltas y acentos cálidos'],
    ],
  },
  {
    group: 'Acentos',
    colors: [
      ['rana-500', 'Rana neón', 'Bolsita, cuerdas, subrayados'],
      ['rana-300', 'Rana suave', 'Notas'],
      ['mandarina-500', 'Mandarina', 'Brillos de fondo, decoraciones'],
      ['hielo-500', 'Hielo', 'Decoraciones, fichas frías'],
    ],
  },
  {
    group: 'Fondos y texto',
    colors: [
      ['algodon-100', 'Algodón', 'Fondo de página'],
      ['algodon-50', 'Papel', 'Tarjetas, campos, texto sobre oscuros'],
      ['ciruela-900', 'Ciruela', 'Tinta: texto, bordes y sombras'],
      ['ciruela-600', 'Ciruela suave', 'Texto secundario sobre claros'],
      ['whatsapp-500', 'WhatsApp', 'Solo botones de WhatsApp'],
    ],
  },
];

function renderPalette() {
  const paper = token('algodon-50');
  const root = $('[data-palette]');
  for (const { group, colors } of PALETTE) {
    root.append(
      h('div', { class: 'sg-group' },
        h('h3', { class: 't-title' }, group),
        h('div', { class: 'sg-swatches' }, colors.map(([name, label, role]) => {
          const hex = token(name);
          const rInk = contrast(hex, token('ciruela-900'));
          const rPaper = contrast(hex, paper);
          const chip = h('div', { class: 'sg-swatch__chip tex-chenille tex-felt', style: { '--tex': hex } });
          return h('article', { class: 'sg-swatch', style: { '--sw': hex } },
            chip,
            h('div', { class: 'sg-swatch__body' },
              h('span', { class: 'sg-swatch__name' }, label),
              h('code', {}, `--${name}`),
              h('span', {}, `${hex} · ${role}`),
              h('div', { class: 'sg-swatch__ratios' },
                ratioBadge('Tinta', rInk, 'ink'),
                ratioBadge('Crema', rPaper, 'paper'),
              ),
            ),
          );
        })),
      ),
    );
  }
}

/** Muestra "Aa" con la combinación real + la cifra en una insignia legible. */
function ratioBadge(label, ratio, kind) {
  const ok = ratio >= 4.5;
  return h('span', {
    class: 'sg-ratio',
    'data-fail': ok ? undefined : '',
    title: ok ? 'Apto para texto normal' : 'No apto para texto normal',
  },
  h('span', { class: `sg-aa sg-aa--${kind}`, 'aria-hidden': 'true' }, 'Aa'),
  `${label} ${ratio.toFixed(1)} · ${level(ratio)}`);
}

function renderSurfaces() {
  const names = { algodon: 'Algodón', fucsia: 'Fucsia', pollito: 'Pollito', uva: 'Uva', ciruela: 'Ciruela' };
  for (const el of $$('[data-surface-demo]')) {
    const name = el.dataset.surfaceDemo;
    el.append(
      h('p', { class: 'kicker' }, h('span', { class: 'tag tag--solid' }, name)),
      h('p', { class: 't-title' }, names[name]),
      h('p', { class: 't-small' }, 'Texto de párrafo que se lee cómodo en esta superficie.'),
      h('div', {}, h('button', { class: 'btn btn--sm', type: 'button' }, 'Botón')),
    );
  }
}

function renderAnatomy() {
  const d = 'M10 50 C 60 5, 110 95, 160 50 S 260 5, 290 50';
  // Construcción acumulativa: cada paso agrega una capa a la anterior.
  const steps = [
    ['1 · Pelusa', 'Trazo ancho deshilachado (#pc-fringe) al 50%: las fibras sueltas.', [0]],
    ['2 · + Núcleo', 'El color sólido encima, con el borde peludo (#pc-fuzz).', [0, 1]],
    ['3 · + Vueltas', 'Rayas de tinta perpendiculares al trazo: el alambre retorcido.', [0, 1, 2]],
    ['4 · + Brillo = limpiapipas', 'Rayas claras desplazadas arriba: la luz sobre la fibra.', [0, 1, 2, 3]],
  ];
  const root = $('[data-anatomy]');
  for (const [title, text, keep] of steps) {
    const g = pipeLayers(d, 16);
    [...g.children].forEach((layer, i) => { if (!keep.includes(i)) layer.remove(); });
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('viewBox', '0 0 300 100');
    svgEl.setAttribute('aria-hidden', 'true');
    svgEl.classList.add('pipe-svg');
    svgEl.append(g);
    root.append(h('figure', {}, svgEl, h('figcaption', {}, h('b', {}, title), h('br'), text)));
  }
}

function renderIllustrations() {
  const items = [
    ['flower', 'tx-pollito', 'Flor · rosa polar'],
    ['spiral', 'tx-fucsia', 'Espiral'],
    ['heart', 'tx-rana', 'Corazón'],
    ['star', 'tx-hielo', 'Estrella'],
    ['curl', 'tx-mandarina', 'Resorte'],
    ['wave', 'tx-uva', 'Onda'],
    ['burst', 'tx-pollito', 'Sticker de precio'],
  ];
  const root = $('[data-illus]');
  for (const [id, tx, label] of items) {
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.setAttribute('class', `pc ${tx}`);
    svgEl.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#pc-${id}`);
    svgEl.append(use);
    root.append(h('figure', {}, svgEl, h('figcaption', {}, h('code', {}, `#pc-${id}`), ' ', label)));
  }
}

async function renderSpecimen() {
  try {
    const { products } = await api.getProducts();
    if (!products.length) return;
    renderCatalog(products.slice(0, 1), {
      swing: createSwingSystem(),
      onAdd: () => toast('Demo: en la tienda esto agrega a la bolsita.'),
    });
  } catch {
    $('[data-catalog]').append(h('p', {}, 'No se pudo cargar el catálogo.'));
  }
}

async function start() {
  await loadSprite();
  renderPalette();
  renderSurfaces();
  renderAnatomy();
  renderIllustrations();
  enhancePipes();
  for (const label of $$('[data-swatch]')) label.style.setProperty('--c', label.dataset.swatch);
  $('[data-toast-demo]')?.addEventListener('click', () => toast('¡Así se ve un aviso! ✿'));
  renderSpecimen();
}

start();
