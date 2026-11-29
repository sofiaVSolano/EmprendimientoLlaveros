# Auditoría integral — Fase 6

Fecha: 28 de noviembre de 2026 · Alcance: frontend, backend, diseño, responsive, rendimiento, seguridad y funcionalidad.

Todo lo que aquí figura como corregido se volvió a medir o a probar después del cambio.

---

## 1. Problemas encontrados

| # | Área | Problema | Gravedad |
|---|---|---|---|
| 1 | Seguridad | El servidor publicaba archivos internos: `/package.json`, `/tools/*.mjs`, `/DESIGN-SYSTEM.md` y la guía `/design-system` | Media |
| 2 | Rendimiento | Sin compresión: CSS, JS, SVG y JSON viajaban sin gzip | Media |
| 3 | Rendimiento | Fotos de ~900 px mostradas a 40–390 px (las miniaturas de 40 px usaban la foto completa): 556 KB de imágenes | Media |
| 4 | Rendimiento | Con la página quieta, el navegador recalculaba estilos 60 veces por segundo (300 en 5 s), por la física JS de los llaveros y por las decoraciones animadas directamente sobre `<svg>`, que Chrome no puede llevar a la GPU | Media |
| 5 | Rendimiento | El grano de papel usaba `mix-blend-mode` en una capa fija de pantalla completa, lo que obliga a recomponer toda la página en cada scroll | Baja |
| 6 | Rendimiento | Precarga de una foto en tamaño completo que competía con el `srcset`; fuente de texto con un eje (`opsz`) que no se usaba: 165 KB de fuentes | Baja |
| 7 | Responsive | A 320 px las fichas de producto se desbordaban 3 px (el botón «Pedir por WhatsApp» no podía partirse) | Media |
| 8 | Responsive | A 320 px la abeja del hero quedaba cortada en el borde; en tablet los llaveros del hero se veían pequeños | Baja |
| 9 | Responsive | En tablet, la estrella y el «?» gigante de Personalizados tapaban el título | Baja |
| 10 | Diseño | «Así de fácil» era la sección más genérica: tres tarjetas en fila, sin relación con los limpiapipas | Baja |
| 11 | Diseño | En móvil, el logotipo del pie se veía borroso (doble sombra + filtro peludo a tamaño pequeño) | Baja |
| 12 | Accesibilidad | Áreas táctiles pequeñas: enlaces del pie (30 px) y logo (35 px) | Baja |
| 13 | Accesibilidad | Con «reducir movimiento» la cinta seguía teniendo animación (la regla explícita se perdió en la refactorización de la fase 3) | Baja |
| 14 | Funcionalidad | La imagen al compartir el enlace era `.webp` y relativa: WhatsApp y otras redes pueden no mostrar la vista previa | Media |

**Lo que se revisó y estaba bien:**
- No hay errores de consola ni peticiones fallidas en ningún tamaño.
- No hay anclas rotas ni IDs duplicados, y el orden de títulos es correcto (h1 → h2 → h3).
- Los saltos de contenido (CLS) están entre 0 y 0.004, muy por debajo del umbral «bueno» de 0.1.
- Las dependencias no tienen vulnerabilidades (`npm audit`).
- Las cabeceras de seguridad están completas: CSP, HSTS, nosniff, `frame-ancestors`.
- Se bloquea el recorrido de directorios.
- La validación de entradas resistió todos los intentos: cantidades inválidas, objetos en vez de texto, `__proto__`, JSON mal formado, cuerpos de más de 10 KB y `<script>`.
- No hay CORS: otro sitio no puede usar la API.
- Los errores no exponen detalles internos.
- Todas las fotos originales se usan: las 8 vistas aparecen en el catálogo.

---

## 2. Correcciones realizadas

| # | Corrección |
|---|---|
| 1 | **Lista blanca de archivos públicos** (`isPublicFrontendPath` en `backend/src/app.js`): solo se sirven `index.html`, `404.html`, `css/`, `js/` y `assets/`. La guía `/design-system` es visible en desarrollo y queda oculta en producción (`SHOW_DESIGN_SYSTEM`) |
| 2 | **Compresión** con `compression`. Ejemplos: `components.css` pasa de 27 KB a 6.6 KB, `felt.svg` de 67 KB a 10 KB y `/api/products` de 3.8 KB a 0.9 KB |
| 3 | **Imágenes responsivas**: variantes de 160 y 480 px generadas por `scripts/prepare_images.py`. El backend lee el tamaño real de cada WebP y arma `srcset` y `width`/`height`. Las miniaturas pasan de ~60 KB a ~6 KB. Imágenes de la página: **556 KB → 195 KB** (pantallas 1x) o 393 KB (pantallas 2x, que piden la variante nítida) |
| 4 | **Cero trabajo en reposo**: el vaivén de los llaveros pasó a CSS (en la GPU); la física JS solo corre mientras alguien empuja un llavero y se detiene sola. Las decoraciones se envolvieron en `<span>` para que Chrome las anime en la GPU. Resultado: **300 recálculos de estilo en 5 s → 0**, y 10 ms de script → 0 |
| 5 | Grano de papel sin modo de fusión |
| 6 | Sin precarga conflictiva; la fuente pide solo el eje de grosor: **165 KB → 130 KB** |
| 7 | `min-width: 0` en las fichas y texto del botón que puede partirse bajo 380 px |
| 8 | Tamaño y largo de los llaveros del hero proporcionales al ancho de pantalla |
| 9 | Decoraciones de Personalizados recolocadas en tablet y móvil |
| 10 | **«Así de fácil» rediseñado**: las notas son etiquetas de cartón con ojal, que cuelgan de la cuerda de limpiapipas amarilla con su propio hilo |
| 11 | Sombras del logotipo reducidas en móvil |
| 12 | Enlaces del pie y logo con área táctil de 44 px |
| 13 | Regla explícita de «reducir movimiento» para la cinta, las decoraciones, los llaveros y la flecha |
| 14 | `og-image.jpg` de 1200×630 hecha con las fotos reales (52 KB), con `og:type`, `og:locale`, dimensiones, texto alternativo y tarjeta grande para redes |

---

## 3. Pruebas ejecutadas

**Backend: 18 pruebas automáticas, 18 correctas** (`npm test` en `/backend`)
- Catálogo, precios centrales, enlaces de WhatsApp con mensaje exacto y codificación de caracteres especiales.
- Cálculo del total en el servidor y rechazo de entradas inválidas.
- Cabeceras de seguridad, lista blanca de archivos, trucos de recorrido de directorios, compresión, ausencia de CORS.
- Variantes de imagen existentes y límite de solicitudes (respuesta 429 a partir del pedido 31 en un minuto).

**Auditoría automática en 8 tamaños** (320, 375, 390 y 430 px en móvil; 768 y 1024 px en tablet; 1280 px en portátil; 1920 px en escritorio). Resultado final:
- 0 desbordes horizontales, 0 errores de consola, 0 peticiones fallidas.
- 0 imágenes sobredimensionadas y 0 áreas táctiles menores a 40 px.
- CLS ≤ 0.004.

**Prueba funcional en el navegador: 66 comprobaciones, 66 correctas**
- **Los 3 productos:** nombre, precio de $5.000, descripción y foto cargada. Cada vista (frente, lado, espalda) cambia la foto. El mensaje de WhatsApp es exacto y el clic abre `wa.me` en una pestaña nueva.
- **Contador:** no baja de 1, sube y vuelve a 1 tras agregar.
- **Bolsita:**
  - agrega, muestra el aviso y lista los productos;
  - recalcula el total y quita líneas;
  - sobrevive a recargar la página;
  - envía a WhatsApp con el total calculado en el servidor;
  - se cierra con Escape.
- **Navegación:**
  - los 4 enlaces del menú llegan a su sección y quedan marcados;
  - los 7 enlaces internos llegan a su destino (botones del hero, llaveros del hero y de la guirnalda, «O descríbela aquí», pie, «Volver arriba»);
  - el enlace para saltar a los productos está presente.
- **WhatsApp general:** el botón de cotizar tiene el mensaje exacto y los 2 botones de contacto abren en pestaña nueva.
- **Hoja de idea:** muestra error si está vacía y envía a WhatsApp con la idea y los colores.
- **Botones:** se revisaron los 26 con las herramientas del navegador y todos tienen una acción. Ningún enlace queda en «#».
- **Menú móvil (Android simulado):** abre, lleva a las 4 secciones, se cierra solo y se cierra con Escape.
- **Reducir movimiento:** los llaveros, las fichas y la cinta se ven sin depender de animaciones.

**Rendimiento en reposo** (5 s sin tocar la página, hero y catálogo): 0 recálculos de estilo, 0 layouts, 0 ms de script.

**Física de los llaveros:** el cursor los empuja, un toque también, y vuelven al reposo deteniendo el ciclo de JS.

**Modo producción** (servidor temporal con `NODE_ENV=production`):
- `/design-system` responde 404.
- Las fotos se guardan en caché 30 días y el CSS 1 hora.
- `upgrade-insecure-requests` está activo y las páginas inexistentes muestran el 404 con estilo de marca.

**Contraste:** `npm run check:contrast` en `/frontend`; las 25 combinaciones permitidas cumplen WCAG AA.

**Guía viva (desarrollo):** 16 colores y 1 ficha de producto real, sin errores.

---

## 4. Pendientes

Estas son decisiones o tareas que no se pueden cerrar desde el código:

1. **Probar en un celular físico.** Todo se probó en un navegador real (Edge) y con Android y iPhone simulados, pero conviene tocar los botones de WhatsApp desde un teléfono de verdad antes de publicar.
2. **Al publicar en un dominio:**
   - cambiar `og:image` en `index.html` por la URL absoluta (`https://tu-dominio.com/assets/og-image.jpg`);
   - usar HTTPS;
   - definir `NODE_ENV=production`;
   - definir `TRUST_PROXY=1` si hay un proxy delante (Render, Nginx…), para que el límite de solicitudes cuente bien por IP.
3. **Nombre de la marca.** Por ahora el sitio no usa nombre (textos neutros). Cuando haya uno: `BRAND_NAME` y los `<title>` y metadatos de `index.html`.
4. **Fuentes de Google.** Se cargan desde Google Fonts. Alojarlas en el propio servidor ahorraría una conexión externa y evitaría enviar la IP de los visitantes a Google.
5. **Caché de fotos de 30 días.** Si se reemplaza una foto conservando el mismo nombre de archivo, algunos visitantes verán la anterior hasta un mes. Al cambiar una foto, conviene darle otro nombre.
6. **Mensaje del aro metálico.** La nota «Limpiapipas de colores, ojitos y aro metálico» del cierre se basa en las fotos. Conviene confirmar que la descripción de materiales es exacta.

---

## 5. Estado general

**Listo para publicar**, una vez resueltos los pendientes 1 y 2.

| Área | Estado |
|---|---|
| Funcionalidad | Completa y verificada: 3 productos, precios, las 8 entradas a WhatsApp (3 productos, cotizar, 2 de contacto, bolsita y hoja de idea), bolsita, formulario, navegación y menú móvil |
| Diseño | Coherente con el sistema visual en todas las secciones; la única sección genérica se rediseñó |
| Responsive | Sin desbordes ni elementos cortados de 320 a 1920 px |
| Rendimiento | Imágenes −65 % (pantallas 1x), texto comprimido, cero trabajo en reposo, CLS ≤ 0.004 |
| Seguridad | Sin vulnerabilidades conocidas; solo se publican los archivos necesarios; entradas validadas; sin CORS |
| Accesibilidad | Contraste AA verificado, áreas táctiles de 44 px, navegación por teclado, «reducir movimiento» respetado |
