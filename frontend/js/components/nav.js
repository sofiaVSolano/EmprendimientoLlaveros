/**
 * Navegación: menú móvil y estado compacto al hacer scroll.
 * La sección activa la marca el router (aria-current="page").
 */
import { $, $$ } from '../lib/dom.js';

export function initNav() {
  const nav = $('[data-nav]');
  const menu = $('[data-menu]');
  const openBtn = $('[data-open-menu]');
  if (!nav) return;

  // ── Menú móvil (dialog: atrapa el foco y cierra con Escape) ───────────
  if (menu && openBtn) {
    openBtn.addEventListener('click', () => {
      menu.showModal();
      openBtn.setAttribute('aria-expanded', 'true');
    });
    menu.addEventListener('close', () => openBtn.setAttribute('aria-expanded', 'false'));
    $('[data-close-menu]', menu)?.addEventListener('click', () => menu.close());
    // Al elegir una sección, el router cambia de vista y el menú se cierra.
    for (const link of $$('.menu__links a', menu)) link.addEventListener('click', () => menu.close());
    window.matchMedia('(min-width: 901px)').addEventListener('change', (e) => {
      if (e.matches && menu.open) menu.close();
    });
  }

  // ── Barra compacta al bajar ───────────────────────────────────────────
  const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}
