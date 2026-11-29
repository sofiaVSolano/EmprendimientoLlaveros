/**
 * Física de péndulo para los llaveros colgantes.
 *
 * - El vaivén suave de reposo es una animación CSS (`sway`, en la GPU):
 *   no cuesta trabajo al hilo principal.
 * - Este módulo solo calcula el empujón cuando el cursor (o el dedo)
 *   atraviesa un llavero, o cuando se le da un toque. En cuanto todos
 *   vuelven al reposo, el ciclo de animación se detiene: con la página
 *   quieta no se recalcula nada.
 */
import { prefersReducedMotion } from './dom.js';

const STIFFNESS = 0.012;
const DAMPING = 0.045;
const PUSH = 0.18;
const MAX_ANGLE = 38;
const REST = 0.02;

export function createSwingSystem() {
  const swingers = new Map(); // elemento → estado
  const reduced = prefersReducedMotion();
  let rafId = 0;
  let lastPointer = null;

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const s = swingers.get(entry.target);
      if (s) s.visible = entry.isIntersecting;
    }
  });

  function ensureLoop() {
    if (!reduced && !rafId) rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    let moving = false;
    for (const s of swingers.values()) {
      if (!s.active) continue;
      s.velocity += -STIFFNESS * s.angle - DAMPING * s.velocity;
      s.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, s.angle + s.velocity));
      if (Math.abs(s.angle) < REST && Math.abs(s.velocity) < REST) {
        s.angle = 0;
        s.velocity = 0;
        s.active = false;
        s.el.style.removeProperty('transform');
      } else {
        s.el.style.transform = `rotate(${s.angle.toFixed(2)}deg)`;
        moving = true;
      }
    }
    if (moving) rafId = requestAnimationFrame(tick);
  }

  function push(s, amount) {
    s.velocity += amount;
    s.active = true;
    ensureLoop();
  }

  function onPointerMove(event) {
    if (lastPointer) {
      const vx = event.clientX - lastPointer.x;
      if (vx !== 0) {
        for (const s of swingers.values()) {
          if (!s.visible) continue;
          const r = s.el.getBoundingClientRect();
          if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
            // Empuja más fuerte cuanto más lejos del punto de amarre pase el cursor.
            const lever = (event.clientY - r.top) / r.height;
            push(s, Math.max(-4, Math.min(4, vx * PUSH * lever)));
          }
        }
      }
    }
    lastPointer = { x: event.clientX, y: event.clientY };
  }

  if (!reduced) {
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', () => { lastPointer = null; });
  }

  function kick(s, force = 5) {
    if (!reduced) push(s, (Math.random() > 0.5 ? 1 : -1) * force);
  }

  return {
    /** Registra un llavero. Las opciones de reposo se pasan a CSS (--sway, --sway-dur). */
    add(el, { idle = 3, speed = 1.2 } = {}) {
      const s = { el, angle: 0, velocity: 0, visible: false, active: false };
      swingers.set(el, s);
      el.style.setProperty('--sway', `${idle}deg`);
      el.style.setProperty('--sway-dur', `${(4.6 / speed).toFixed(2)}s`);
      observer.observe(el);
      el.addEventListener('click', () => kick(s));
      return s;
    },
    /** Pequeño empujón programático (p. ej. al cambiar de vista o agregar a la bolsita). */
    nudge(el, force = 4) {
      const s = swingers.get(el);
      if (s) kick(s, force);
    },
  };
}
