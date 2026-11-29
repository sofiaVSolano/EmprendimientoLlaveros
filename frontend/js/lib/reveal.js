/**
 * Animaciones al aparecer con el scroll.
 *
 * Agrega .is-visible a los elementos .reveal, .reveal-pop y .reveal-draw
 * cuando entran en pantalla (o si ya quedaron atrás por un scroll rápido).
 * El CSS define cómo anima cada tipo (css/sections.css).
 */
let observer;

function getObserver() {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting || e.boundingClientRect.bottom < 0) {
          e.target.classList.add('is-visible');
          observer.unobserve(e.target);
        }
      }
    },
    { threshold: 0, rootMargin: '0px 0px -12% 0px' },
  );
  return observer;
}

export function observeReveal(el) {
  getObserver().observe(el);
}

export function initReveal(root = document) {
  for (const el of root.querySelectorAll('.reveal, .reveal-pop, .reveal-draw')) observeReveal(el);
}
