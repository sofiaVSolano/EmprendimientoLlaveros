# Sistema visual — Pizpireta

Guía viva: **http://localhost:3000/design-system**. Todo lo que muestra sale de los mismos archivos que usa la tienda, así que nunca queda desactualizada.

## Logo

Una **«P» de limpiapipas que cuelga de un aro**: la panza de la P es una carita que guiña el ojo (lo *pizpireta*) y el palo termina en un rizo, como la punta de un limpiapipas enrollado. Se lee como letra, como llavero y como muñequito.

- Archivos y reglas de uso: [`../marca/`](../marca/README.md).
- En el sitio: `<symbol id="logo-mark">` en `index.html`; favicon en `assets/favicon.svg` (más grueso y sin pestañas, porque a 16 px no se ven).

## Idea central

Que la página se sienta **hecha de limpiapipas**: líneas peludas, alambre retorcido, figuras dobladas a mano y colores de juguete. Los colores salen de los propios llaveros: el amarillo del pollito, el verde neón del gorro de rana, el negro y el blanco del pingüino. El fucsia es el de la marca y amarra todo.

## Las cuatro reglas de la casa

1. **Lo brillante lleva tinta.** Sobre amarillo, verde, celeste, naranja o fucsia, el texto siempre va en ciruela (`--ink`). El crema (`--paper`) solo va sobre ciruela o uva.
2. **Nada es plano.** Toda superficie de color lleva felpa, vueltas de alambre o un borde peludo.
3. **Sombras de sticker.** Las sombras son duras y desplazadas, sin difuminar. Solo las fotos de producto llevan sombra suave.
4. **Nada está derecho.** Etiquetas, notas y stickers giran entre −4° y 4°. Los párrafos y los campos de formulario se quedan rectos.

## Archivos

| Archivo | Qué contiene |
|---|---|
| `css/tokens.css` | **Única fuente de valores**: colores, tipografía, espaciado, formas, sombras, movimiento y superficies |
| `css/base.css` | Reset, estilos de texto (`.t-*`) y grano de papel |
| `css/textures.css` | Texturas de limpiapipas y clases de color `.tx-*` |
| `css/components.css` | Componentes reutilizables |
| `css/sections.css` | Composición de la página de inicio (solo combina componentes) |
| `css/main.css` | Importa todo en capas `@layer`, de menor a mayor prioridad |
| `js/lib/pipe.js` | Convierte un `<path data-pipe>` en limpiapipas |
| `js/lib/sprite.js` | Carga las ilustraciones (`assets/sprite.svg`) |
| `tools/build-assets.mjs` | Genera las ilustraciones y la textura de felpa |
| `tools/check-contrast.mjs` | Verifica las reglas de contraste |

```bash
cd frontend
npm run build:assets     # regenera sprite.svg y felt.svg
npm run check:contrast   # falla si alguna combinación permitida no cumple
```

## Paleta

| Rol | Token | Hex | Uso |
|---|---|---|---|
| **Principal** | `--fucsia-500` | #FF3D9A | Marca: hero, pie, logotipo |
| | `--fucsia-300` | #FF8FCB | Notas, etiquetas |
| | `--fucsia-700` | #C8006E | `--link`: único color apto para texto pequeño sobre claros |
| **Secundarios** | `--uva-500` | #7B3DFF | Superficie de pasos, foco, sombra doble |
| | `--pollito-500` | #FFE14D | Acción principal, cinta, stickers |
| | `--pollito-600` | #FFC21A | Oro: acentos cálidos |
| **Acentos** | `--rana-500` | #5BEA2B | Bolsita, cuerdas, subrayados |
| | `--mandarina-500` | #FF7A1A | Brillos de fondo, decoración |
| | `--hielo-500` | #8FD8FF | Decoración, fichas frías |
| **Fondos** | `--algodon-100` | #FFF4E0 | Fondo de página |
| | `--algodon-50` | #FFFBF2 | Tarjetas, campos y texto sobre oscuros (`--paper`) |
| **Texto** | `--ciruela-900` | #2A0A1F | Tinta (`--ink`): texto, bordes y sombras |
| | `--ciruela-600` | #6B4A5C | Texto secundario (`--ink-soft`) |
| Externo | `--whatsapp-500` | #1FC15E | Solo botones de WhatsApp |

Los componentes usan **roles semánticos** (`--ink`, `--paper`, `--link`, `--surface`, `--on-surface`…), nunca los colores base directamente.

### Contraste (WCAG 2.2)

- **Texto normal:** mínimo 4.5:1. **Títulos grandes** (≥ 24px, o ≥ 18.7px en negrita), bordes e íconos: mínimo 3:1.
- La tinta ciruela pasa AA sobre **todos** los colores de la paleta: es el texto por defecto.
- **Prohibido para texto normal:**
  - crema sobre fucsia (3.2:1)
  - blanco sobre verde WhatsApp (2.3:1)
  - fucsia sobre algodón (3.0:1)
  - cualquier texto claro sobre amarillo o verde
- Un **título de color sobre una superficie de color** siempre lleva contorno de tinta (`.t-outline`). El contraste se mide contra el contorno.

`npm run check:contrast` verifica 25 combinaciones. Hoy todas cumplen.

## Superficies

Cada sección declara `data-surface` y los componentes se adaptan solos (texto, acentos, sombras):

| `data-surface` | Fondo | Texto | Sombra |
|---|---|---|---|
| `algodon` | crema | tinta | tinta |
| `fucsia` | fucsia | tinta | tinta |
| `pollito` | amarillo | tinta | tinta |
| `uva` | uva | crema | tinta |
| `ciruela` | ciruela | crema | fucsia |

```html
<section class="section tex-felt" data-surface="uva">…</section>
```

## Tipografía

| Rol | Fuente | Por qué | Uso |
|---|---|---|---|
| Display | **Bagel Fat One** | Letras gordas y redondas, como figuras dobladas con limpiapipas | Títulos de 1.7rem en adelante (`.t-display`, `-l`, `-m`, `.t-title`) |
| Texto | **Bricolage Grotesque** | Grotesca con carácter y lectura cómoda; variable de 400 a 800 | Párrafos, botones, formularios |
| Mano | **Gochi Hand** | La voz de quien los hace | Notas, etiquetas y numeración (`.t-hand`, `.t-hand-l`); máximo dos líneas |

Descartadas: *Rubik Bubbles* y *Chewy* (se leen mal en tamaños medios), *Fredoka* y *Nunito* (demasiado neutras).

Modificadores: `.t-outline` (contorno de tinta), `.t-3d` y `.t-3d-double` (sombra de bloque).

## Texturas de limpiapipas

Un limpiapipas real tiene cuatro capas visuales, y así se dibuja:

1. **Pelusa:** trazo ancho deshilachado con `#pc-fringe` al 50%.
2. **Núcleo:** el color, con el borde peludo de `#pc-fuzz`.
3. **Vueltas:** rayas de tinta perpendiculares al trazo (`stroke-dasharray`). Son el alambre retorcido.
4. **Brillo:** rayas claras desplazadas hacia arriba.

| Clase | Qué hace |
|---|---|
| `.tex-chenille` | Relleno con vueltas de alambre. Color: `--tex` |
| `.tex-felt` | Capa de fibras (`assets/textures/felt.svg`) sobre cualquier superficie |
| `.tex-fuzz-edge` | Deshilacha el contorno |
| `.pipe-line` | Divisor recto de limpiapipas. Grosor: `--pipe-w` |
| `.pipe-frame` | Borde de limpiapipas alrededor de una forma; vueltas en `conic-gradient`. Color: `--frame` o `--tex` |
| `path[data-pipe="16"]` | Cualquier trazo SVG se vuelve limpiapipas (`js/lib/pipe.js`) |
| `.tx-fucsia`, `.tx-uva`, `.tx-pollito`, `.tx-oro`, `.tx-rana`, `.tx-mandarina`, `.tx-hielo`, `.tx-algodon` | Dan color a texturas e ilustraciones |

Los filtros SVG (`#pc-fuzz`, `#pc-fringe`, `#pc-fuzz-css`) se declaran al inicio de cada página HTML.

## Ilustraciones originales

Están en `assets/sprite.svg` y se generan con matemática en `tools/build-assets.mjs`. Cada una es un solo limpiapipas doblado:

`#pc-flower` (rosa polar de 5 pétalos) · `#pc-spiral` · `#pc-heart` · `#pc-star` · `#pc-curl` (resorte) · `#pc-wave` · `#pc-burst` (sticker de precio)

```html
<svg class="pc tx-rana" aria-hidden="true"><use href="#pc-heart"/></svg>
```

El tamaño se controla con `--pc-size`.

## Componentes

| Componente | Clases | Variantes |
|---|---|---|
| Sección | `.section`, `.section__head`, `.section__deco` | `data-surface` |
| Botón | `.btn` | `--ink`, `--paper`, `--whatsapp`, `--ghost`, `--sm`, `--block`; `.icon-btn` |
| Etiqueta | `.tag`, `.tag-list`, `.kicker` | `--solid`, `--hand` (color con `--tag-bg`) |
| Sticker | `.sticker` | `--burst` (precio). Giro: `--sticker-rotate` |
| Tarjeta | `.card` | acento con `--card-accent` |
| Nota | `.note`, `.note__num` | color con `--note-bg` |
| Ficha de producto | `.specimen`, `__stage`, `__blob`, `__hook`, `__name`; `.buy`, `.views` | colores `--main` y `--accent` desde el catálogo |
| Llavero colgante | `.hanger` | se columpia con `js/lib/swing.js` |
| Llavero del techo | `.drop`, `__inner`, `__string` | posición/tamaño/capa con `--x`, `--len`, `--w`, `--z` (hero) |
| Parallax | `.depth-1/2/3` | se mueve con el cursor (`--px`, `--py`) |
| Aparición al scroll | `.reveal` (fichas), `.reveal-pop`, `.reveal-draw` | `js/lib/reveal.js` |
| Menú móvil | `.menu`, `.menu__links` | `<dialog>` a pantalla completa, `.nav__burger` |
| Logotipo por letras | `.wordmark__letter` | `js/components/wordmark.js` |
| Navegación | `.nav`, `__logo`, `__links`, `__link`, `__bag`, `__count` | |
| Flotantes | `<span class="float float--spin"><svg class="pc tx-…">…</svg></span>` | `--spin`, `--spin-rev`, `--bob`, `--twinkle`, `--sway`. Se anima el `<span>`, no el `<svg>`: así corre en la GPU |
| Cinta | `.ribbon`, `.ribbon__track` | |
| Formularios | `.field`, `.field-row`, `.swatches`, `.swatch`, `.stepper`, `.form-error` | `.stepper--sm` |
| Avisos | `.toast` | |
| Panel lateral | `.drawer` | |

## Tokens de forma, sombra y movimiento

- **Bordes:** `--border` (3px de tinta). **Radios:** `--radius-pill`, `--radius-card` (la esquina "mordida"), `--radius-note`, `--radius-blob-1/2/3`.
- **Sombras:** `--shadow-sm/md/lg` usan `--shadow-color`, que cambia según la superficie. `--shadow-photo` es solo para fotos.
- **Movimiento:** `--ease-spring` (rebote, para interacciones) y `--ease-out` (entradas). `--dur-fast`, `--dur`, `--dur-slow`.
- Con `prefers-reduced-motion` se desactivan todas las animaciones.
- **Rendimiento:** solo se animan `transform`, `rotate`, `scale`, `translate` y `opacity`, siempre sobre elementos HTML. Así todo corre en la GPU y la página en reposo no hace trabajo en el hilo principal. El vaivén de los llaveros es CSS (`sway`); la física en JS solo actúa al empujarlos.
