/**
 * Palabras gigantes del pie: cada letra en un color de la paleta, con su
 * propio giro, como letras armadas con limpiapipas de distintos colores.
 * (Mientras no haya nombre de marca, dice «hecho a mano».)
 */
import { h } from '../lib/dom.js';

const COLORS = ['tx-fucsia', 'tx-pollito', 'tx-rana', 'tx-hielo', 'tx-mandarina', 'tx-uva'];
const TURNS = [-6, 4, -3, 7, -5, 3];

export function renderWordmark(el, text) {
  if (!el || !text) return;
  el.setAttribute('aria-label', text);
  let n = 0;
  el.replaceChildren(
    ...text.split(' ').map((word) =>
      h('span', { class: 'wordmark__word', 'aria-hidden': 'true' },
        ...[...word].map((letter) => {
          const i = n++;
          return h('span', {
            class: `wordmark__letter ${COLORS[i % COLORS.length]}`,
            style: { '--turn': `${TURNS[i % TURNS.length]}deg` },
          }, letter);
        })),
    ),
  );
}
