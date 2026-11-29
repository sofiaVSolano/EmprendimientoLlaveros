/**
 * «Así nace un muñequito»: la escena fija va creciendo paso a paso
 * (limpiapipas → espiral → bolita → ojitos → aro) según la tarjeta que
 * va pasando por la pantalla. Tocar la escena pasa al siguiente paso.
 */
import { $, $$ } from '../lib/dom.js';

export function initBirth() {
  const scene = $('[data-birth-scene]');
  if (!scene) return;
  const num = $('[data-birth-num]', scene);
  const steps = $$('[data-birth-step]');
  const total = steps.length;

  function show(n) {
    scene.dataset.step = String(n);
    num.textContent = String(n);
    scene.style.setProperty('--p', String(n / total));
    steps.forEach((s) => s.classList.toggle('is-active', s.dataset.birthStep === String(n)));
  }

  // Paso activo: el último cuyo borde superior ya pasó la línea de activación
  // (un poco por debajo del centro). Así ningún paso se salta al bajar rápido.
  let current = 0;
  let ticking = false;
  function update() {
    ticking = false;
    const line = window.innerHeight * 0.62;
    let n = 1;
    steps.forEach((s, i) => { if (s.getBoundingClientRect().top < line) n = i + 1; });
    if (n !== current) { current = n; show(n); }
  }
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  scene.addEventListener('click', () => show((Number(scene.dataset.step) % total) + 1));
  update();
}
