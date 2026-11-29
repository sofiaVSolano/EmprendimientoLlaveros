/**
 * Verifica las reglas de contraste del sistema de diseño (WCAG 2.2).
 *
 * Lee los colores directamente de css/tokens.css (resolviendo var()) y
 * comprueba cada combinación permitida. Si alguna no cumple, termina con
 * código 1, así sirve en CI.
 *
 * Uso:  node tools/check-contrast.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { contrast, level as levelOf } from '../js/lib/contrast.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(root, 'css/tokens.css'), 'utf8');

// Solo el primer bloque :root (los valores base), no las superficies.
const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('}', css.indexOf(':root {')));
const raw = Object.fromEntries([...rootBlock.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

function resolve(name, seen = new Set()) {
  if (seen.has(name)) throw new Error(`Ciclo en --${name}`);
  seen.add(name);
  const v = raw[name];
  if (!v) throw new Error(`Token --${name} no existe`);
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  return ref ? resolve(ref[1], seen) : v;
}
const hex = (token) => (token.startsWith('#') ? token : resolve(token));


// [texto, fondo, mínimo, uso]
//   4.5 = texto normal (AA) · 3 = texto grande ≥ 24px o ≥ 18.7px negrita, y bordes/íconos
const RULES = [
  ['ink', 'algodon-100', 4.5, 'Texto principal sobre fondo de página'],
  ['ink', 'algodon-50', 4.5, 'Texto sobre tarjetas y campos'],
  ['ink-soft', 'algodon-100', 4.5, 'Texto secundario'],
  ['ink-soft', '#FFFFFF', 4.5, 'Ayudas y placeholders en campos'],
  ['link', 'algodon-100', 4.5, 'Texto pequeño de color (Nº, asteriscos)'],
  ['link', 'algodon-50', 4.5, 'Texto pequeño de color sobre papel'],
  ['ink', 'fucsia-500', 4.5, 'Texto sobre superficie fucsia'],
  ['ink', 'rosa-100', 4.5, 'Texto sobre el inicio (rosa suave)'],
  ['ink-soft', 'rosa-100', 4.5, 'Texto secundario sobre rosa suave'],
  ['link', 'rosa-100', 4.5, 'Texto pequeño de color sobre rosa suave'],
  ['ink', 'fucsia-300', 4.5, 'Texto sobre notas rosadas'],
  ['ink', 'pollito-500', 4.5, 'Texto sobre botón principal / notas'],
  ['ink', 'pollito-600', 4.5, 'Texto sobre amarillo oro'],
  ['ink', 'rana-500', 4.5, 'Texto sobre verde (bolsita, etiquetas)'],
  ['ink', 'rana-300', 4.5, 'Texto sobre notas verdes'],
  ['ink', 'hielo-500', 4.5, 'Texto sobre azul hielo'],
  ['ink', 'mandarina-500', 4.5, 'Texto sobre naranja'],
  ['ink', 'whatsapp-500', 4.5, 'Texto de botones de WhatsApp'],
  ['paper', 'ciruela-900', 4.5, 'Texto sobre superficie ciruela'],
  ['#F3D9E6', 'ciruela-900', 4.5, 'Texto secundario sobre ciruela'],
  ['paper', 'uva-500', 4.5, 'Texto sobre superficie uva'],
  ['pollito-500', 'ciruela-900', 4.5, 'Botón tinta y etiqueta sólida'],
  ['fucsia-300', 'ciruela-900', 4.5, 'Acento pequeño sobre ciruela'],
  ['danger-ink', 'danger-bg', 4.5, 'Mensajes de error'],
  ['paper', 'fucsia-500', 3, 'SOLO títulos grandes con contorno de tinta'],
  ['fucsia-500', 'algodon-100', 3, 'SOLO títulos grandes con contorno de tinta'],
  ['uva-500', 'algodon-100', 3, 'Anillo de foco sobre claros'],
  ['pollito-500', 'uva-500', 3, 'Anillo de foco sobre uva'],
];

// Combinaciones PROHIBIDAS (se listan para documentarlas).
const FORBIDDEN = [
  ['paper', 'fucsia-500', 'Texto de párrafo crema sobre fucsia'],
  ['paper', 'whatsapp-500', 'Texto blanco sobre verde WhatsApp'],
  ['fucsia-500', 'algodon-100', 'Texto pequeño fucsia sobre algodón'],
  ['paper', 'pollito-500', 'Cualquier texto claro sobre amarillo'],
  ['paper', 'rana-500', 'Cualquier texto claro sobre verde'],
];

let failed = 0;
const pad = (s, n) => String(s).padEnd(n);
console.log('\nCombinaciones permitidas\n');
for (const [fg, bg, min, use] of RULES) {
  const ratio = contrast(hex(fg), hex(bg));
  const ok = ratio >= min;
  if (!ok) failed++;
  const level = levelOf(ratio);
  console.log(`${ok ? '✔' : '✖'} ${pad(fg, 13)} sobre ${pad(bg, 13)} ${ratio.toFixed(2).padStart(5)}:1  ${pad(level, 9)} ${use}`);
}
console.log('\nCombinaciones prohibidas (no usar para texto normal)\n');
for (const [fg, bg, use] of FORBIDDEN) {
  console.log(`  ${pad(fg, 13)} sobre ${pad(bg, 13)} ${contrast(hex(fg), hex(bg)).toFixed(2).padStart(5)}:1  ${use}`);
}
console.log(failed ? `\n✖ ${failed} combinación(es) no cumplen.\n` : '\n✔ Todas las combinaciones permitidas cumplen.\n');
process.exitCode = failed ? 1 : 0;
