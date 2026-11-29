/**
 * Secciones con espacio propio.
 *
 * Cada sección (Inicio, Productos, Personaliza, Contacto) es una "vista" con
 * su propia dirección (/productos, /personaliza…). Solo se muestra una a la vez.
 * El servidor entrega la página con la vista correcta ya activa
 * (<html data-route="…">); aquí se cambia de vista sin recargar, con el botón
 * Atrás del navegador funcionando y una transición suave.
 *
 * Enlaces: <a href="/productos" data-link>. Se puede apuntar a un elemento
 * de otra vista: /productos#p-pinguino.
 */
import { $, $$, prefersReducedMotion } from './dom.js';

export const ROUTES = Object.freeze({
  '/': 'inicio',
  '/productos': 'productos',
  '/personaliza': 'personaliza',
  '/contacto': 'contacto',
});

const routeOf = (pathname) => ROUTES[pathname] ?? 'inicio';

export function initRouter({ onChange } = {}) {
  const html = document.documentElement;
  const listeners = new Set(onChange ? [onChange] : []);

  function show(route, { hash = '', focus = true, instant = false } = {}) {
    const previous = html.dataset.route;
    html.dataset.route = route;
    const view = $(`[data-view="${route}"]`);
    if (!view) return;
    if (view.dataset.title) document.title = view.dataset.title;

    for (const a of $$('[data-route-link]')) {
      if (a.dataset.routeLink === route) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }

    const changed = previous !== route;
    if (changed && !instant && !prefersReducedMotion()) {
      view.animate(
        [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }],
        { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
    }

    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) {
      // Espera a que la vista se pinte para calcular bien la posición.
      requestAnimationFrame(() => target.scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'center' }));
    } else if (changed) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    if (focus && changed && !target) {
      view.querySelector('h1, h2')?.focus({ preventScroll: true });
    }
    for (const fn of listeners) fn(route, { previous, changed });
  }

  function go(href, { replace = false } = {}) {
    const url = new URL(href, location.origin);
    if (url.origin !== location.origin) return;
    const same = url.pathname === location.pathname && url.search === location.search;
    history[replace || (same && !url.hash) ? 'replaceState' : 'pushState']({}, '', url);
    show(routeOf(url.pathname), { hash: url.hash });
  }

  document.addEventListener('click', (event) => {
    const a = event.target.closest('a[data-link]');
    if (!a || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (a.target && a.target !== '_self') return;
    event.preventDefault();
    go(a.href);
  });

  window.addEventListener('popstate', () => show(routeOf(location.pathname), { hash: location.hash, focus: false }));

  show(routeOf(location.pathname), { hash: location.hash, focus: false, instant: true });

  return {
    go,
    current: () => html.dataset.route,
    onChange: (fn) => listeners.add(fn),
  };
}
