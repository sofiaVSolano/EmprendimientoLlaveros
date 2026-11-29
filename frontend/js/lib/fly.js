/**
 * Animación "a la bolsita": una copia de la foto del llavero vuela en arco
 * hasta el botón de la bolsita, se encoge y desaparece dentro.
 * Con «reducir movimiento» no hay vuelo (la bolsita igual se actualiza).
 */
import { prefersReducedMotion } from './dom.js';

export function flyToBag(fromImg, target) {
  if (prefersReducedMotion() || !fromImg || !target) return Promise.resolve();
  const a = fromImg.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  if (!a.width || !b.width) return Promise.resolve();

  const clone = fromImg.cloneNode();
  clone.removeAttribute('loading');
  clone.removeAttribute('id');
  clone.className = 'fly-to-bag';
  clone.alt = '';
  clone.setAttribute('aria-hidden', 'true');
  Object.assign(clone.style, {
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
  });
  document.body.append(clone);

  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);

  // Salta un poquito, se encoge y vuela en curva (primero de lado, luego sube)
  // hasta caer dentro de la bolsita, siempre por encima de la barra de navegación.
  const flight = clone.animate(
    [
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      { transform: 'translate(0, -24px) scale(1.06) rotate(-6deg)', offset: 0.14 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.35}px) scale(.42) rotate(-22deg)`, offset: 0.6 },
      { transform: `translate(${dx * 0.96}px, ${dy - 26}px) scale(.2) rotate(8deg)`, offset: 0.86 },
      { transform: `translate(${dx}px, ${dy}px) scale(.06) rotate(16deg)`, opacity: 0.6 },
    ],
    { duration: 850, easing: 'cubic-bezier(.4, 0, .2, 1)' },
  );
  return flight.finished.catch(() => {}).then(() => clone.remove());
}
