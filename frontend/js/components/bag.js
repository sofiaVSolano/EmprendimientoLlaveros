/**
 * Bolsita: panel lateral con los llaveros elegidos y el envío del pedido.
 */
import { productImg } from '../lib/images.js';
import { $, $$, h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { formatPrice } from '../lib/format.js';
import { openWhatsapp } from '../lib/open-whatsapp.js';
import { toast } from './toast.js';

export function initBag(store, productsById) {
  const dialog = $('[data-bag]');
  const form = $('[data-bag-form]');
  const list = $('[data-bag-items]');
  const empty = $('[data-bag-empty]');
  const checkout = $('[data-bag-checkout]');
  const totalEl = $('[data-bag-total]');
  const errorEl = $('[data-bag-error]');
  const counters = $$('[data-bag-count]');
  const openers = $$('[data-open-bag]');
  const submit = form.querySelector('[type="submit"]');

  openers.forEach((b) => b.addEventListener('click', () => dialog.showModal()));
  $('[data-close-bag]').addEventListener('click', () => dialog.close());
  // Cerrar al tocar el fondo oscuro.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  let previousCount = store.count();
  store.subscribe((s) => {
    const count = s.count();
    counters.forEach((c) => (c.textContent = String(count)));
    if (count > previousCount) {
      openers.forEach((b) => {
        b.classList.remove('is-bumping');
        void b.offsetWidth;
        b.classList.add('is-bumping');
      });
    }
    previousCount = count;
    render(s);
  });

  function render(s) {
    const entries = s.entries().filter(([id]) => productsById.has(id));
    empty.hidden = entries.length > 0;
    checkout.hidden = entries.length === 0;
    errorEl.hidden = true;

    list.replaceChildren(
      ...entries.map(([id, qty]) => {
        const p = productsById.get(id);
        const qtyOut = h('output', {}, String(qty));
        return h(
          'li',
          { class: 'bag-line', style: { '--line-bg': p.theme.main } },
          productImg(p.images[0], { sizes: '68px', alt: '', lazy: false }),
          h(
            'div',
            {},
            h('p', { class: 'bag-line__name' }, p.name),
            h('p', { class: 'bag-line__price' }, `${formatPrice(p.price)} c/u`),
          ),
          h(
            'div',
            { class: 'bag-line__side' },
            h(
              'div',
              { class: 'stepper stepper--sm', role: 'group', 'aria-label': `Cantidad de ${p.name}` },
              h('button', { type: 'button', 'aria-label': 'Quitar uno', onclick: () => store.set(id, qty - 1) }, '−'),
              qtyOut,
              h('button', { type: 'button', 'aria-label': 'Agregar uno', onclick: () => store.set(id, qty + 1) }, '+'),
            ),
            h('button', { class: 'bag-line__remove', type: 'button', onclick: () => store.remove(id) }, 'quitar'),
          ),
        );
      }),
    );

    // Total estimado en pantalla; el servidor recalcula el definitivo.
    const total = entries.reduce((sum, [id, qty]) => sum + productsById.get(id).price * qty, 0);
    totalEl.textContent = formatPrice(total);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (store.isEmpty()) return;
    errorEl.hidden = true;
    submit.disabled = true;
    const data = new FormData(form);
    try {
      await openWhatsapp(async () => {
        const { url } = await api.createOrder({
          items: store.entries().map(([productId, quantity]) => ({ productId, quantity })),
          customer: {
            name: data.get('name')?.toString() ?? '',
            city: data.get('city')?.toString() ?? '',
            notes: data.get('notes')?.toString() ?? '',
          },
        });
        return url;
      });
      toast('¡Listo! Termina tu pedido en WhatsApp 💬');
    } catch (error) {
      errorEl.textContent = error.message;
      errorEl.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  return { open: () => dialog.showModal() };
}
