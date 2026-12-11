/**
 * Catálogo: cada producto es una "ficha" con composición propia (lado,
 * forma del blob, colores del tema), generada a partir de los datos.
 * Agregar un producto al catálogo del backend no requiere tocar este archivo.
 */
import { productImg, swapImg } from '../lib/images.js';
import { $, h, svg } from '../lib/dom.js';
import { enhancePipes } from '../lib/pipe.js';
import { formatPrice } from '../lib/format.js';
import { observeReveal } from '../lib/reveal.js';
import { isWhatsappUrl } from '../lib/open-whatsapp.js';

const ROPES = ['tx-fucsia', 'tx-uva', 'tx-rana', 'tx-oro'];
const BADGES = ['hecho\na mano', 'vuelta\npor vuelta', 'con\nojitos'];

/**
 * Pinta las fichas en `list` (por defecto, el catálogo principal).
 * `badges` cambia las etiquetas de sticker (p. ej. «color exótico»).
 */
export function renderCatalog(products, { swing, onAdd, list = $('[data-catalog]'), badges = BADGES }) {
  list.replaceChildren();

  if (!products.length) {
    list.append(h('p', { class: 'catalog__status' }, 'Pronto colgaremos nuevos llaveros aquí.'));
    return;
  }

  products.forEach((product, index) => {
    const article = specimen(product, index, { swing, onAdd, badges });
    list.append(article);
    enhancePipes(article);
    observeReveal(article);
  });
}

function specimen(product, index, { swing, onAdd, badges }) {
  const { theme } = product;
  const number = String(index + 1).padStart(2, '0');
  const titleId = `name-${product.id}`;
  let quantity = 1;

  // Llavero colgante con su vista actual.
  const img = productImg(product.images[0], { sizes: '(max-width: 900px) 62vw, 330px' });
  const hanger = h('div', { class: 'hanger' }, img);
  swing.add(hanger, { idle: 2 + (index % 3), speed: 1 + (index % 2) * 0.3 });

  // Botones de vista (frente / lado / espalda) a partir de las fotos disponibles.
  const viewButtons = product.images.map((image, i) =>
    h(
      'button',
      {
        class: 'view-btn',
        type: 'button',
        'aria-pressed': String(i === 0),
        'aria-label': `Ver ${image.view || `foto ${i + 1}`}`,
        onclick: (event) => showView(i, event.currentTarget),
      },
      productImg(image, { sizes: '64px', alt: '' }),
      h('span', { 'aria-hidden': 'true' }, image.view || `Foto ${i + 1}`),
    ),
  );

  function showView(i, button) {
    if (button.getAttribute('aria-pressed') === 'true') return;
    viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    hanger.classList.remove('is-flipping');
    void hanger.offsetWidth; // reinicia la animación
    hanger.classList.add('is-flipping');
    setTimeout(() => {
      swapImg(img, product.images[i]);
    }, 220);
    swing.nudge(hanger, 3);
  }

  const qtyOut = h('output', { 'aria-live': 'polite' }, '1');
  const setQty = (q) => {
    quantity = Math.max(1, Math.min(50, q));
    qtyOut.textContent = String(quantity);
  };
  const stepper = h(
    'div',
    { class: 'stepper', role: 'group', 'aria-label': `Cantidad de ${product.name}` },
    h('button', { type: 'button', 'aria-label': 'Quitar uno', onclick: () => setQty(quantity - 1) }, '−'),
    qtyOut,
    h('button', { type: 'button', 'aria-label': 'Agregar uno', onclick: () => setQty(quantity + 1) }, '+'),
  );

  // Opciones de armado (p. ej. llavero con argolla o prendedor con gancho).
  const options = product.options ?? [];
  let selected = options[0] ?? null;
  const optionPicker = options.length > 1
    ? h(
      'fieldset',
      { class: 'buy__options' },
      h('legend', {}, '¿Cómo lo quieres?'),
      options.map((o, i) =>
        h('label', { class: 'buy__option' },
          h('input', {
            type: 'radio',
            name: `opt-${product.id}`,
            value: o.id,
            checked: i === 0,
            onchange: () => {
              selected = o;
              if (orderLink && isWhatsappUrl(o.orderUrl)) orderLink.href = o.orderUrl;
            },
          }),
          h('span', {}, h('b', {}, o.label), o.detail ? h('small', {}, o.detail) : null))),
    )
    : null;

  // Pedido directo: enlace real a WhatsApp construido por el backend
  // («¡Hola! Me interesa pedir el llavero X. ¿Está disponible?»).
  const orderLink = isWhatsappUrl(product.orderUrl)
    ? h(
      'a',
      {
        class: 'btn btn--whatsapp buy__order',
        href: product.orderUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        'aria-label': `Pedir ${product.name} por WhatsApp (se abre en una pestaña nueva)`,
      },
      waIcon(),
      'Pedir por WhatsApp',
    )
    : null;

  const rope = ROPES[index % ROPES.length];

  return h(
    'article',
    {
      class: 'specimen reveal',
      id: `p-${product.id}`,
      'aria-labelledby': titleId,
      style: { '--main': theme.main, '--accent': theme.accent },
    },
    h('span', { class: 'specimen__bignum t-display', 'aria-hidden': 'true' }, number),
    h(
      'div',
      { class: 'specimen__stage' },
      h('div', { class: 'specimen__blob tex-chenille tex-felt pipe-frame', 'aria-hidden': 'true' }),
      svg(
        'svg',
        { class: `specimen__hook pipe-svg ${rope}`, viewBox: '0 0 200 60', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
        svg('path', { 'data-pipe': 14, d: 'M-6 44 C 50 -6, 150 70, 206 16' }),
      ),
      hanger,
      h('p', { class: 'sticker', 'aria-hidden': 'true' }, ...lines(badges[index % badges.length])),
      viewButtons.length > 1
        ? h('div', { class: 'views', role: 'group', 'aria-label': `Vistas de ${product.name}` }, viewButtons)
        : null,
    ),
    h(
      'div',
      { class: 'specimen__info' },
      h('p', { class: 'specimen__num t-hand-l' }, `Nº ${number}`),
      h('h3', { class: 'specimen__name t-display-l t-outline', id: titleId }, product.name),
      product.tagline ? h('p', {}, h('span', { class: 'tag tag--hand' }, product.tagline)) : null,
      product.description ? h('p', { class: 'specimen__desc' }, product.description) : null,
      product.size ? sizeBlock(product.size) : null,
      product.colors.length
        ? h('ul', { class: 'tag-list', 'aria-label': 'Colores' }, product.colors.map((c) => h('li', { class: 'tag' }, c)))
        : null,
      h(
        'div',
        { class: 'card buy' },
        optionPicker,
        h('p', { class: 'buy__price' }, h('b', {}, formatPrice(product.price)), h('small', {}, 'c/u')),
        orderLink,
        h(
          'div',
          { class: 'buy__bag' },
          stepper,
          h(
            'button',
            {
              class: 'btn btn--paper',
              type: 'button',
              onclick: () => {
                onAdd(product, quantity, img, selected);
                setQty(1);
                swing.nudge(hanger, 6);
              },
            },
            '+ A la bolsita',
          ),
        ),
      ),
      // Todo diseño se puede adaptar: otros colores o un detalle.
      h('p', { class: 'specimen__custom' },
        h('span', { class: 'specimen__custom-icon', 'aria-hidden': 'true' }, '✎'),
        h('span', {}, '¿Lo quieres en otros colores o con algún detalle? ',
          h('a', { href: `/personaliza?base=${encodeURIComponent(product.id)}`, 'data-link': '' }, 'Personalízalo'),
          isWhatsappUrl(product.customizeUrl)
            ? [' o ', h('a', { href: product.customizeUrl, target: '_blank', rel: 'noopener noreferrer' }, 'escríbenos')]
            : null,
          '.')),
    ),
  );
}

function waIcon() {
  return svg('svg', { viewBox: '0 0 32 32', 'aria-hidden': 'true' }, svg('use', { href: '#wa-icon' }));
}

function lines(text) {
  return text.split('\n').flatMap((part, i) => (i ? [h('br'), part] : [part]));
}

/** Medidas reales del llavero: alto y ancho en cm, con desde dónde se mide. */
const cm = (n) => `${n.toLocaleString('es-CO', { maximumFractionDigits: 1 })} cm`;

function sizeArrow(vertical) {
  // Flecha con dos puntas, como la de una regla
  const d = vertical ? 'M12 3v18M7 8l5-5 5 5M7 16l5 5 5-5' : 'M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5';
  return svg('svg', { viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true' },
    svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

function sizeBlock(size) {
  const item = (label, value, from, vertical) =>
    h('div', { class: 'specimen__size-item' },
      h('span', { class: 'specimen__size-icon' }, sizeArrow(vertical)),
      h('dt', {}, label),
      h('dd', {}, h('b', {}, cm(value)), from ? h('small', {}, from) : null));
  return h('dl', { class: 'specimen__size', 'aria-label': 'Medidas' },
    item('Alto', size.height, size.heightFrom, true),
    item('Ancho', size.width, size.widthFrom, false));
}
