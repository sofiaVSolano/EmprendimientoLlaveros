import { $ } from '../lib/dom.js';

let timer;

export function toast(message, ms = 2600) {
  const el = $('[data-toast]');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-on');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('is-on'), ms);
}
