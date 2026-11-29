# Logo de Pizpireta

Una **«P» de limpiapipas que cuelga de un aro**. La panza de la P es una carita con un ojo abierto y otro guiñando, con pestañas; eso es lo *pizpireta*. El palo termina en un rizo, como la punta de un limpiapipas enrollado. Se lee como letra, como llavero y como muñequito.

Está hecho solo con trazos gruesos de puntas redondas, así que funciona en **una sola tinta**: impreso en blanco y negro, en sello, en grabado o en tarjetas.

## Archivos

| Archivo | Uso |
|---|---|
| `pizpireta-color.svg` | Símbolo a color (vectorial: se agranda sin perder calidad) |
| `pizpireta-negro.svg` | Una tinta negra: impresión en blanco y negro, sellos, fotocopias |
| `pizpireta-blanco.svg` | Una tinta blanca: sobre fondos oscuros o fotos |
| `pizpireta-tinta.svg` | Una tinta en el ciruela de la marca (#2A0A1F) |
| `pizpireta-horizontal-*.png` | Símbolo + nombre en una línea: tarjetas, encabezados, etiquetas anchas |
| `pizpireta-vertical-*.png` | Símbolo arriba y nombre abajo: stickers, etiquetas cuadradas, perfil |
| `pizpireta-simbolo-*.png` | Solo el símbolo: foto de perfil, sellos pequeños, el colgante del empaque |

Los PNG tienen fondo transparente y unos 2000 px de ancho: alcanzan para imprimir una tarjeta (9 × 5 cm) con buena calidad.

## Reglas rápidas

- **Tamaño mínimo:** el símbolo con 1 cm de alto impreso (40 px en pantalla). Más pequeño, las pestañas se pierden. Para íconos diminutos usa `frontend/assets/favicon.svg`, que no lleva pestañas.
- **Aire alrededor:** deja libre al menos el ancho del aro por cada lado.
- **Colores:** fucsia #FF3D9A, aro amarillo #FFE14D, contorno ciruela #2A0A1F y cachete rosado #FF8FCB.
- **Tipografías:** el nombre va en *Bagel Fat One* y la línea «llaveros de limpiapipas» en *Gochi Hand*. Las dos son gratis en Google Fonts.
- **No:** estirarlo, girarlo, ponerle sombras o efectos, ni cambiarle los colores por otros fuera de la paleta.

`generar-logo.mjs` vuelve a crear los SVG si algún día hay que ajustar la geometría.
