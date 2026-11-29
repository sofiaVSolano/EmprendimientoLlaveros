/**
 * Hero: los llaveros cuelgan "del techo", cada uno de su propio limpiapipas,
 * a distintas alturas y profundidades. Caen al cargar, se columpian con el
 * cursor y el fondo se mueve en parallax.
 *
 * Además, para que la portada se sienta viva:
 * - Giro: cada pocos segundos un llavero da una vuelta sobre su cuerda
 *   mostrando sus fotos reales (frente → lado → espalda → lado → frente).
 *   Al pasar el cursor (o tocarlo) gira en el momento.
 * - Etiqueta: al pasar el cursor aparece el nombre del llavero.
 * - Scroll: al bajar, los llaveros "se recogen" hacia el techo y el título
 *   se queda atrás un poco más lento (variable --hs de 0 a 1).
 * - Luz: un brillo suave sigue al cursor por el fondo.
 *
 * Las posiciones, largos y capas (delante/detrás del título) se definen en
 * CSS con :nth-child, así el diseño se ajusta por tamaño de pantalla.
 */
import { productImg, swapImg } from '../lib/images.js';
import { $, h, prefersReducedMotion } from '../lib/dom.js';
import { enhancePipes } from '../lib/pipe.js';

const MAX_DROPS = 3;
const STRING_COLORS = ['tx-rana', 'tx-pollito', 'tx-algodon'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const TWIRL_EVERY_MS = 3200;   // cada cuánto gira un llavero (por turnos)
const TWIRL_STEP_MS = 230;     // duración de cada cuarto de vuelta

export function renderHero(products, swing) {
  const hero = $('[data-hero]');
  const layer = $('[data-hero-drops]');
  if (!hero || !layer) return;
  const reduced = prefersReducedMotion();

  const picks = products.slice(0, MAX_DROPS);
  const drops = picks.map((product, i) => {
    const front = product.images[0];
    const string = document.createElementNS(SVG_NS, 'svg');
    string.setAttribute('class', `drop__string pipe-svg ${STRING_COLORS[i % STRING_COLORS.length]}`);
    string.setAttribute('aria-hidden', 'true');

    const img = productImg(front, { sizes: '(max-width: 900px) 46vw, 25vw', priority: true });
    const turn = h('span', { class: 'drop__turn' }, img);
    const el = h(
      'a',
      { class: 'drop', href: `/productos#p-${product.id}`, 'data-link': '', 'aria-label': `Ver ${product.name}`, style: { '--i': String(i) } },
      h('span', { class: 'drop__inner' },
        string,
        turn,
        h('span', { class: 'drop__tag', 'aria-hidden': 'true' }, product.name, h('b', {}, 'ver →')),
      ),
    );
    layer.append(el);
    swing.add(el, { idle: 1.6 + i * 0.8, speed: 0.8 + i * 0.2 });
    return { el, string, img, turn, frames: turnFrames(product), spinning: false };
  });

  // Dibuja cada cuerda con la medida real (sin deformar el limpiapipas).
  function drawStrings() {
    for (const { string } of drops) {
      const hgt = Math.max(20, Math.round(string.getBoundingClientRect().height));
      string.setAttribute('viewBox', `0 0 30 ${hgt}`);
      string.replaceChildren();
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('data-pipe', '9');
      path.setAttribute('d', `M15 -20 C 21 ${hgt * 0.3}, 9 ${hgt * 0.65}, 15 ${hgt + 6}`);
      string.append(path);
      enhancePipes(string);
    }
  }
  drawStrings();
  new ResizeObserver(drawStrings).observe(layer);

  initParallax(hero);
  if (reduced) return;
  initTwirls(hero, drops);
  initScroll(hero);
}

/** Vistas para una vuelta completa; el lado se repite en espejo para la vuelta de regreso. */
function turnFrames(product) {
  const find = (name) => product.images.find((img) => img.view?.toLowerCase() === name);
  const front = find('frente') ?? product.images[0];
  const side = find('lado');
  const back = find('espalda');
  const frames = [{ img: front }];
  if (side) frames.push({ img: side });
  if (back) frames.push({ img: back });
  if (side) frames.push({ img: side, flip: true });
  return frames;
}

/** Hace girar un llavero sobre su cuerda: cuartos de vuelta, cambiando la foto a mitad de cada uno. */
async function twirl(drop) {
  if (drop.spinning || drop.frames.length < 2) return;
  drop.spinning = true;
  const { turn, img, frames } = drop;
  const steps = [...frames.slice(1), frames[0]];
  try {
    for (const [i, frame] of steps.entries()) {
      const last = i === steps.length - 1;
      await turn.animate(
        [{ transform: 'perspective(600px) rotateY(0deg)' }, { transform: 'perspective(600px) rotateY(90deg)' }],
        { duration: TWIRL_STEP_MS, easing: i === 0 ? 'cubic-bezier(.5,0,1,1)' : 'linear' },
      ).finished;
      swapImg(img, frame.img);
      img.style.transform = frame.flip ? 'scaleX(-1)' : '';
      await turn.animate(
        [{ transform: 'perspective(600px) rotateY(-90deg)' }, { transform: 'perspective(600px) rotateY(0deg)' }],
        { duration: last ? TWIRL_STEP_MS * 2.2 : TWIRL_STEP_MS, easing: last ? 'cubic-bezier(.34,1.56,.64,1)' : 'linear' },
      ).finished;
    }
  } catch { /* animación cancelada */ }
  drop.spinning = false;
}

function initTwirls(hero, drops) {
  // Precarga las otras vistas para que el giro no muestre huecos.
  const preload = () => drops.forEach(({ frames }) => frames.forEach(({ img }) => {
    const pre = new Image();
    if (img.srcset) { pre.srcset = img.srcset; pre.sizes = '(max-width: 900px) 46vw, 25vw'; }
    pre.src = img.src;
  }));
  setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(preload) : preload()), 1500);

  for (const drop of drops) {
    drop.el.addEventListener('pointerenter', () => twirl(drop));
    drop.el.addEventListener('focus', () => twirl(drop));
  }

  // Por turnos, solo mientras la portada está a la vista y la pestaña abierta.
  let next = 0;
  let timer = 0;
  const loop = () => {
    const drop = drops[next++ % drops.length];
    if (drop) twirl(drop);
  };
  const start = () => { if (!timer) timer = setInterval(loop, TWIRL_EVERY_MS); };
  const stop = () => { clearInterval(timer); timer = 0; };
  let visible = false;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !document.hidden) start(); else stop();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => (document.hidden || !visible ? stop() : start()));
  // La primera vuelta, justo después de que terminan de caer.
  setTimeout(() => drops[1] && twirl(drops[1]), 2200);
}

/** --hs: cuánto se ha bajado por la portada (0 arriba, 1 cuando ya salió). */
function initScroll(hero) {
  let frame = 0;
  const update = () => {
    frame = 0;
    const r = hero.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
    hero.style.setProperty('--hs', progress.toFixed(4));
  };
  window.addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
  update();
}

/** Mueve las capas .depth-* según el cursor (variables --px / --py de -1 a 1). */
function initParallax(hero) {
  if (prefersReducedMotion() || !window.matchMedia('(pointer: fine)').matches) return;
  let frame = 0;
  let target = { x: 0, y: 0 };
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    target = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        hero.style.setProperty('--px', target.x.toFixed(3));
        hero.style.setProperty('--py', target.y.toFixed(3));
      });
    }
  });
  hero.addEventListener('pointerleave', () => {
    hero.style.setProperty('--px', '0');
    hero.style.setProperty('--py', '0');
  });
}
