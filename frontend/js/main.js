/**
 * Punto de entrada: carga configuración y catálogo desde la API y monta
 * cada vista (Inicio, Productos, Personaliza, Contacto).
 */
import { $, $$ } from './lib/dom.js';
import { api } from './lib/api.js';
import { configureMoney, formatPrice } from './lib/format.js';
import { bagKey, createBagStore, parseBagKey } from './lib/bag-store.js';
import { createSwingSystem } from './lib/swing.js';
import { setWhatsappHref } from './lib/open-whatsapp.js';
import { loadSprite } from './lib/sprite.js';
import { enhancePipes } from './lib/pipe.js';
import { initReveal } from './lib/reveal.js';
import { initRouter } from './lib/router.js';
import { flyToBag } from './lib/fly.js';
import { initNav } from './components/nav.js';
import { renderHero } from './components/hero.js';
import { renderCatalog } from './components/catalog.js';
import { renderGarland } from './components/garland.js';
import { renderWordmark } from './components/wordmark.js';
import { initBag } from './components/bag.js';
import { initCustomOrder } from './components/custom-order.js';
import { initAccount, readAuthReturn } from './components/account.js';
import { initAccountNav } from './components/account-nav.js';
import { toast } from './components/toast.js';
import { initBirth } from './components/birth.js';
import { initPlayful } from './components/playful.js';

async function start() {
  // Antes que nada: si se vuelve del correo o de Google, tomar la sesión y
  // borrarla de la barra de direcciones (que no quede en el historial).
  const authReturn = readAuthReturn();
  $$('[data-year]').forEach((el) => (el.textContent = String(new Date().getFullYear())));
  enhancePipes();
  initPlayful();
  loadSprite();
  initNav();
  const router = initRouter();
  initReveal();
  initBirth();
  renderWordmark($('[data-wordmark]'), 'Pizpireta');

  const [configResult, productsResult] = await Promise.allSettled([api.getConfig(), api.getProducts()]);
  const config = configResult.status === 'fulfilled' ? configResult.value : {};
  if (configResult.status === 'fulfilled') applyConfig(config);

  const products = productsResult.status === 'fulfilled' ? productsResult.value.products : [];
  // Cuenta (con Pompi): solo hace falta para diseñar con IA.
  const account = initAccount({ limit: config.aiPreviewLimit, days: config.aiPreviewDays, google: config.googleLogin });
  const custom = initCustomOrder({
    products,
    aiPreview: config.aiPreview,
    previewLinked: config.aiPreviewLinked,
    aiLimit: config.aiPreviewLimit,
    aiDays: config.aiPreviewDays,
    aiOutOfCredits: config.aiOutOfCredits,
    aiNotifyUrl: config.aiNotifyUrl,
    account,
  });
  // Botón «Entrar» / «Mi cuenta» en la barra (solo si hay cuentas).
  initAccountNav(account, { enabled: config.aiPreview });
  if (authReturn) account.handleReturn(authReturn);
  else if (config.aiPreview) account.refresh();
  // Por si el enlace se abre en esta misma pestaña sin recargar la página.
  window.addEventListener('hashchange', () => account.handleReturn(readAuthReturn()));

  // /personaliza?base=pinguino → preselecciona el diseño.
  const applyBaseFromUrl = (route) => {
    if (route === 'personaliza') custom.selectBase(new URLSearchParams(location.search).get('base') ?? '');
  };
  router.onChange(applyBaseFromUrl);
  applyBaseFromUrl(router.current());

  if (productsResult.status === 'rejected') {
    const status = $('[data-catalog-status]');
    if (status) status.textContent = 'No pudimos cargar el catálogo. Recarga la página en un momento.';
    return;
  }

  const productsById = new Map(products.map((p) => [p.id, p]));
  const swing = createSwingSystem();
  const store = createBagStore((key) => {
    const { productId, option } = parseBagKey(key);
    const product = productsById.get(productId);
    return Boolean(product) && (!option || product.options?.some((o) => o.id === option));
  });
  const bagButton = $('[data-open-bag]');

  updateReferencePrice(products);
  renderHero(products, swing);
  renderGarland(products, swing);
  initBag(store, productsById);
  async function onAdd(product, quantity, img, option = null) {
    // El llavero vuela a la bolsita; al llegar, se suma y la bolsita salta.
    await flyToBag(img, bagButton);
    store.add(bagKey(product.id, option?.id), quantity);
    const as = option ? ` (${option.label.toLowerCase()})` : '';
    toast(`${quantity} × ${product.name}${as} a la bolsita ✿`);
  }
  const classics = products.filter((p) => p.collection !== 'exoticos');
  const exotics = products.filter((p) => p.collection === 'exoticos');
  renderCatalog(classics, { swing, onAdd });
  // Sección «Llaveros exóticos»: solo aparece si hay alguno.
  const exoticSection = $('[data-exotic-section]');
  if (exoticSection && exotics.length) {
    exoticSection.hidden = false;
    renderCatalog(exotics, {
      swing,
      onAdd,
      list: $('[data-exotic]'),
      badges: ['color\nexótico', 'edición\nneón', 'único\nen su tipo'],
    });
  }

  // Si se llegó con /productos#p-abeja, ahora que existen las fichas, ir a esa.
  if (location.hash && router.current() === 'productos') {
    requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'center' }));
  }
}

/** Enlaces de WhatsApp y datos visibles (todo viene del backend). */
function applyConfig(config) {
  configureMoney(config);
  $$('[data-contact-link]').forEach((a) => setWhatsappHref(a, config.contactUrl));
  $$('[data-quote-link]').forEach((a) => setWhatsappHref(a, config.quoteUrl));
  $$('[data-wa-display]').forEach((el) => (el.textContent = config.whatsappDisplay));
}

function updateReferencePrice(products) {
  if (!products.length) return;
  const prices = products.map((p) => p.price);
  const min = Math.min(...prices);
  const allSame = prices.every((p) => p === min);
  const price = formatPrice(min);
  const priceEl = $('[data-ref-price]');
  if (priceEl) priceEl.textContent = price;
  const labelEl = $('[data-ref-label]');
  if (labelEl) labelEl.textContent = allSame ? 'cada uno' : 'desde';
  $('[data-price-sticker]')?.setAttribute('aria-label', allSame ? `Precio: ${price} cada uno` : `Precio: desde ${price}`);
}

start();
