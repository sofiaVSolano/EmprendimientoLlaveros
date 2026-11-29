// Construye los SVG finales del logo de Pizpireta.
// node marca/generar-logo.mjs marca   (vuelve a crear los SVG; los PNG se exportan aparte)
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
const f = (n) => +n.toFixed(2);
function smooth(pts) {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

// Geometría (viewBox 0 0 80 100)
const stem = 20, top = 30, r = 21, tailLen = 13, sr = 9.5, turns = 0.6;
const bottom = top + 2 * r;            // 70
const cx = stem + r * 0.85;             // inicio del arco
const y0 = bottom + tailLen;           // centro del rizo
const ccx = stem + sr;
const pts = [];
const N = 9, T = turns * 2 * Math.PI;
for (let i = 0; i <= N; i++) {
  const t = (i / N) * T;
  const rad = sr * (1 - 0.22 * t / T);
  const a = Math.PI - t;
  pts.push([ccx + rad * Math.cos(a), y0 + rad * Math.sin(a)]);
}
const body = `M${f(cx)} ${bottom}H${stem}M${stem} ${y0}V${top}H${f(cx)}A${r} ${r} 0 0 1 ${f(cx)} ${bottom}M${stem} ${y0}${smooth(pts)}`;
const ring = { cx: stem, cy: top - 13, r: 9 };
// Cara: un ojo abierto y otro guiñando con pestañas (lo pizpireta).
const ey = top + r - 2;
const e1 = stem + 11, e2 = stem + 25;
const eyeOpen = `<circle cx="${e1}" cy="${ey}" r="4.3"/>`;
const wink = `M${e2 - 5.5} ${ey + 1.5}q5.5 -6.5 11 0`;
const lashes = `M${e2 - 4.6} ${ey - 2.4}l-2.4 -3M${e2} ${ey - 4.4}v-3.6M${e2 + 4.6} ${ey - 2.4}l2.4 -3`;
const blush = (fill) => `<ellipse cx="${e2 + 1}" cy="${ey + 9}" rx="4.6" ry="2.6" fill="${fill}"/>`;

const SW = 6.6;
const VB = '0 0 76 100';
const INK = '#2A0A1F', PINK = '#FF3D9A', YELLOW = '#FFE14D', BLUSH = '#FF8FCB';

function mono(color, title = 'Pizpireta') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" role="img" aria-label="${title}">
  <g fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke-width="4.6"/>
    <path d="${body}" stroke-width="${SW}"/>
    <path d="${wink}" stroke-width="3.4"/>
    <path d="${lashes}" stroke-width="2.3"/>
  </g>
  <g fill="${color}">${eyeOpen}</g>
</svg>
`;
}
function color() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" role="img" aria-label="Pizpireta">
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke="${INK}" stroke-width="8.4"/>
    <circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke="${YELLOW}" stroke-width="3.8"/>
    <path d="${body}" stroke="${INK}" stroke-width="${SW + 4.4}"/>
    <path d="${body}" stroke="${PINK}" stroke-width="${SW}"/>
  </g>
  ${blush(BLUSH)}
  <g fill="none" stroke="${INK}" stroke-linecap="round">
    <path d="${wink}" stroke-width="3.4"/>
    <path d="${lashes}" stroke-width="2.3"/>
  </g>
  <g fill="${INK}">${eyeOpen}</g>
</svg>
`;
}
// Favicon: más grueso, sin pestañas (a 16 px no se ven) y con fondo blanco
// para que no se pierda en pestañas oscuras.
function favicon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-15 -4 108 108">
  <rect x="-15" y="-4" width="108" height="108" rx="26" fill="#FFFFFF"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke="${INK}" stroke-width="9"/>
    <circle cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke="${YELLOW}" stroke-width="4"/>
    <path d="${body}" stroke="${INK}" stroke-width="13"/>
    <path d="${body}" stroke="${PINK}" stroke-width="7.6"/>
    <path d="${wink}" stroke="${INK}" stroke-width="4.2"/>
  </g>
  <circle cx="${e1}" cy="${ey}" r="5" fill="${INK}"/>
</svg>
`;
}

writeFileSync(join(OUT, 'pizpireta-color.svg'), color());
writeFileSync(join(OUT, 'pizpireta-negro.svg'), mono('#000000'));
writeFileSync(join(OUT, 'pizpireta-blanco.svg'), mono('#FFFFFF'));
writeFileSync(join(OUT, 'pizpireta-tinta.svg'), mono(INK));
writeFileSync(join(OUT, 'favicon.svg'), favicon());
console.log('listo', OUT);
