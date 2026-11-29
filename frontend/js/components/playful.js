/**
 * Detalles juguetones del inicio:
 *
 * - Peluche [data-plush]: cada letra se infla y se pone peluda (filtro #plush)
 *   al pasar el cursor o al tocarla, y rebota como un muñeco de felpa.
 * - Pompones [data-trail]: al mover el mouse van cayendo pompones de colores.
 * - Inclinación [data-tilt]: la tarjeta se inclina hacia el cursor, en 3D.
 *
 * Con «reducir movimiento» activado solo queda la textura, sin rebotes.
 */
import { $$, prefersReducedMotion } from '../lib/dom.js';

const POM_COLORS = ['#FF3D9A', '#FFE14D', '#5BEA2B', '#8FD8FF', '#7B3DFF', '#FF7A1A', '#FF8FCB'];

/** Parte el texto en letras (respeta los elementos internos, como las palabras animadas). */
function splitLetters(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.nodeValue.trim()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    for (const ch of node.nodeValue) {
      if (/\s/.test(ch)) { frag.append(ch); continue; }
      const span = document.createElement('span');
      span.className = 'pl';
      span.textContent = ch;
      frag.append(span);
    }
    node.replaceWith(frag);
  }
}

function initPlush() {
  const reduced = prefersReducedMotion();
  for (const el of $$('[data-plush]')) {
    // Los lectores de pantalla leen la palabra entera, no letra por letra.
    if (!el.hasAttribute('aria-label') && el.tagName !== 'H1') el.setAttribute('aria-label', el.textContent.trim());
    splitLetters(el);
  }
  const puff = (letter) => {
    if (reduced) return;
    letter.style.setProperty('--rr', `${(Math.random() * 16 - 8).toFixed(1)}deg`);
    letter.classList.remove('is-puff');
    void letter.offsetWidth; // reinicia la animación
    letter.classList.add('is-puff');
  };
  document.addEventListener('pointerover', (e) => {
    const letter = e.target instanceof Element && e.target.closest('.pl');
    if (letter) puff(letter);
  });
  document.addEventListener('animationend', (e) => {
    if (e.animationName === 'plush-puff') e.target.classList.remove('is-puff');
  });
}

function initTrail() {
  if (prefersReducedMotion() || !matchMedia('(pointer: fine)').matches) return;
  for (const area of $$('[data-trail]')) {
    let last = 0;
    let alive = 0;
    area.addEventListener('pointermove', (e) => {
      const now = performance.now();
      if (now - last < 45 || alive > 28) return;
      last = now;
      const box = area.getBoundingClientRect();
      const pom = document.createElement('i');
      pom.className = 'pom-trail';
      const size = 8 + Math.random() * 14;
      pom.style.setProperty('--x', `${e.clientX - box.left}px`);
      pom.style.setProperty('--y', `${e.clientY - box.top}px`);
      pom.style.setProperty('--s', `${size.toFixed(0)}px`);
      pom.style.setProperty('--c', POM_COLORS[Math.floor(Math.random() * POM_COLORS.length)]);
      pom.style.setProperty('--dx', `${(Math.random() * 60 - 30).toFixed(0)}px`);
      area.append(pom);
      alive += 1;
      pom.addEventListener('animationend', () => { pom.remove(); alive -= 1; }, { once: true });
    });
  }
}

function initTilt() {
  if (prefersReducedMotion() || !matchMedia('(pointer: fine)').matches) return;
  for (const card of $$('[data-tilt]')) {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--ty', `${(x * 18).toFixed(1)}deg`);
      card.style.setProperty('--tx', `${(-y * 18).toFixed(1)}deg`);
      card.style.setProperty('--gx', `${((x + 0.5) * 100).toFixed(0)}%`);
      card.style.setProperty('--gy', `${((y + 0.5) * 100).toFixed(0)}%`);
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--tx', '0deg');
      card.style.setProperty('--ty', '0deg');
    });
  }
}

export function initPlayful() {
  initPlush();
  initTrail();
  initTilt();
}
