/**
 * «Así nace un muñequito»: la escena va creciendo paso a paso
 * (limpiapipas → espiral → bolita → ojitos → aro).
 *
 * - Computador: la escena queda fija mientras las tarjetas pasan al bajar;
 *   manda la tarjeta que cruza la línea de activación.
 * - Celular: la escena va arriba (sin flotar sobre el texto) y los pasos son
 *   tarjetas que se deslizan de lado; manda la tarjeta centrada.
 *
 * Tocar la escena pasa al siguiente paso (en celular, también desliza la tarjeta).
 */
import { $, $$, prefersReducedMotion } from '../lib/dom.js';

export function initBirth() {
  const scene = $('[data-birth-scene]');
  if (!scene) return;
  const num = $('[data-birth-num]', scene);
  const list = $('.birth__steps');
  const steps = $$('[data-birth-step]');
  const total = steps.length;
  const mobile = window.matchMedia('(max-width: 900px)');

  let current = 0;
  function show(n) {
    if (n === current) return;
    current = n;
    scene.dataset.step = String(n);
    num.textContent = String(n);
    scene.style.setProperty('--p', String(n / total));
    steps.forEach((s) => s.classList.toggle('is-active', s.dataset.birthStep === String(n)));
  }

  // ── Computador: el último paso cuyo borde superior pasó la línea de activación ──
  function fromPageScroll() {
    const line = window.innerHeight * 0.62;
    let n = 1;
    steps.forEach((s, i) => { if (s.getBoundingClientRect().top < line) n = i + 1; });
    show(n);
  }

  // ── Celular: la tarjeta más cerca del centro del carrusel ──
  function fromCarousel() {
    const box = list.getBoundingClientRect();
    const center = box.left + box.width / 2;
    let n = 1;
    let best = Infinity;
    steps.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const d = Math.abs(r.left + r.width / 2 - center);
      if (d < best) { best = d; n = i + 1; }
    });
    show(n);
  }

  const update = () => (mobile.matches ? fromCarousel() : fromPageScroll());
  let ticking = false;
  const schedule = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; update(); });
  };

  window.addEventListener('scroll', () => { if (!mobile.matches) schedule(); }, { passive: true });
  list.addEventListener('scroll', () => { if (mobile.matches) schedule(); }, { passive: true });
  window.addEventListener('resize', schedule);
  mobile.addEventListener('change', schedule);

  /** Centra la tarjeta del paso n en el carrusel. */
  function centerCard(n) {
    const card = steps[n - 1];
    list.scrollTo({
      left: card.offsetLeft - (list.clientWidth - card.clientWidth) / 2,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  scene.addEventListener('click', () => {
    const next = (current % total) + 1;
    show(next);
    if (mobile.matches) centerCard(next);
  });

  // Tocar una tarjeta a medio asomar la trae al centro.
  steps.forEach((s, i) => s.addEventListener('click', (e) => {
    if (mobile.matches && !e.target.closest('a') && current !== i + 1) centerCard(i + 1);
  }));

  update();
}
