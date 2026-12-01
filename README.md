# Pizpireta · llaveros de limpiapipas

Sitio web de **Pizpireta**, llaveros artesanales hechos con limpiapipas.
Catálogo, bolsita de pedido y pedidos personalizados, todo enviado por WhatsApp.

El logo y sus versiones para imprimir están en [`marca/`](marca/README.md).

## Estructura

```
/backend                 API + servidor web (Node.js, Express)
  src/config/index.js    configuración central (WhatsApp, marca, puerto…)
  src/data/catalog.json  catálogo: ÚNICA fuente de verdad de productos y precios
  src/services/          catálogo y construcción de mensajes/enlaces de WhatsApp
  src/middleware/        validación y limpieza de la entrada
  src/routes/api.js      rutas /api
  media/products/        fotos de producto ya recortadas (.webp)
  scripts/prepare_images.py  recorta el fondo blanco de una foto nueva
  test/                  pruebas de la API
/frontend                sitio estático (HTML + CSS + JS modules, sin compilación)
  css/                   tokens → base → texturas → componentes → secciones (@layer)
  js/lib/                utilidades (API, bolsita, columpio, WhatsApp, limpiapipas)
  js/components/         hero, catálogo, bolsita, pedido personalizado
  assets/                ilustraciones (sprite.svg) y textura de felpa, generadas
  tools/                 generador de ilustraciones y verificador de contraste
  design-system.html     guía viva del sistema visual → /design-system
  DESIGN-SYSTEM.md       documentación del sistema visual
/ImagenesProductos       fotos originales
```

## Auditoría

El informe de la última revisión completa está en [docs/AUDITORIA.md](docs/AUDITORIA.md).

## Sistema visual

Ver [frontend/DESIGN-SYSTEM.md](frontend/DESIGN-SYSTEM.md) y la guía viva en
`http://localhost:3000/design-system`.

```bash
cd frontend
npm run build:assets     # regenera ilustraciones y textura de felpa
npm run check:contrast   # verifica las reglas de contraste (WCAG AA)
```

## Poner a andar

Requisitos: Node.js 20 o superior.

```bash
cd backend
npm install
cp .env.example .env     # opcional: ajustar número, marca, puerto
npm start                # http://localhost:3000
npm test                 # pruebas de la API
```

## Pedidos por WhatsApp

Todos los datos comerciales viven en **un solo archivo**:
[backend/src/config/business.js](backend/src/config/business.js).

| Dato | Valor | Cómo cambiarlo |
|---|---|---|
| Número | `573128186817` (formato internacional, solo dígitos) | `WHATSAPP_NUMBER` en `.env` o en `business.js` |
| Marca | Pizpireta | `BRAND_NAME` en `.env` o en `business.js` |
| Precio vigente | $5.000 COP por llavero | `defaultPrice` en `business.js` |
| Textos de los mensajes | ver abajo | `messages` en `business.js` |

Un producto puede tener su propio `"price"` en `catalog.json`. Si no lo tiene, usa el precio vigente.

**Los mensajes que se abren en WhatsApp:**

| Botón | Mensaje |
|---|---|
| «Pedir por WhatsApp» en cada producto | ¡Hola! Me interesa pedir el llavero *[nombre]*. ¿Está disponible? |
| «Cotizar por WhatsApp» (personalizados) | ¡Hola! Me gustaría cotizar un llavero personalizado. Tengo una idea que quisiera compartirles. |
| Bolsita (varios llaveros) | Lista de llaveros, cantidades y total calculado en el servidor, más nombre, ciudad y nota opcionales |
| Hoja de idea (formulario) | La idea, los colores, la cantidad y la fecha que escribió el cliente |
| «Escríbenos» / Contacto | ¡Hola! Vi sus llaveros y me gustaría más información. |

**Cómo funciona:**

- El backend construye todos los enlaces `https://wa.me/<número>?text=<mensaje>`. El mensaje se codifica con `encodeURIComponent`, así que tildes, ñ, emojis, saltos de línea, `&`, `#` y `+` viajan bien. El frontend nunca escribe el número.
- Los botones de producto, cotización y contacto son enlaces reales (`<a target="_blank" rel="noopener noreferrer">`). En computador abren WhatsApp Web en una pestaña nueva; en el celular abren la app.
- La bolsita y la hoja de idea dependen de lo que escribe el cliente, así que primero piden el enlace a la API:
  - En computador lo abren en una pestaña nueva.
  - En el celular lo abren en la misma pestaña, para no dejar pestañas en blanco. La bolsita se guarda en el navegador y sigue ahí al volver.
- El navegador solo acepta enlaces que empiecen por `https://wa.me/`.
- No hay pagos ni confirmaciones automáticas. El sitio solo abre la conversación, y el pedido se concreta por el chat. La API no guarda datos de los clientes.

## Secciones

Cada sección tiene su propia dirección y se muestra sola: `/` (inicio), `/productos`,
`/personaliza` y `/contacto`. El botón Atrás del navegador funciona entre ellas.
`/personaliza?base=pinguino` abre el formulario partiendo de ese diseño.

## Panel de la administradora (`/admin`)

Página privada para llevar las cuentas del negocio, con dos secciones:

- **Cuentas y registro:** el resumen, el inventario de material y tres pestañas para registrar: **Ventas**, **Compras de material** y **Registrar llavero** (sus materiales).
- **Catálogo de llaveros** (`/admin#catalogo`): todos los llaveros, cada uno con sus materiales, costo y la calculadora de material. Los del catálogo que aún no tienen materiales muestran «+ Anotar sus materiales».

- **Ventas:** qué llavero (o un personalizado), cantidad, cuánto recibiste, propina (aparte), cliente y nota. El precio del catálogo se llena solo.
- **Compras de material:** lo que compras al por mayor; en una misma compra van todos los materiales que quieras (material, color, cantidad, unidad, cuánto pagaste por cada uno). Al escribirla dice a cómo sale cada unidad, para cuántos llaveros alcanza y el total. El color puede ser «Variado», «Variado pastel» o «Variado neón»: sirve para ese material en cualquier color (si no compraste de su color exacto).
- **Material e inversión:** cuánto invertiste en compras y cuánto falta recibir para recuperarlo (y cuántos llaveros de cada uno son), lo que queda de cada material y para cuántos llaveros completos alcanza. Lo usado sale de las ventas desde la primera compra de cada material × lo que dice su ficha. Para que cuadre, escribe el material igual que en las fichas (mayúsculas y tildes no importan; una compra sin color o de color variado sirve para cualquier color).
- **Resumen:** costo, recibido y ganancia, en total y por llavero. El costo sale de la ficha de cada llavero (lo que cuesta hacer uno × los vendidos); si vendiste uno sin ficha con precios, el panel lo avisa. «Ver» filtra todo por un llavero.
- **Llaveros:** la ficha de cada llavero (del catálogo o uno nuevo) con lo que lleva uno solo: material, color, cantidad, unidad y precio por unidad, es decir, a cómo lo compraste (se llena solo si otra ficha ya tiene ese material y color). Muestra el costo por llavero, la ganancia por cada uno y calcula cuánto material necesitas para hacer varios.
  - Cada ficha puede llevar una **foto** de cómo queda (se achica en el navegador y se guarda en Supabase Storage, balde público «fichas», que se crea solo). Las del catálogo muestran su foto del catálogo si no subes otra.
  - Un llavero **nuevo** (fuera del catálogo) entra solo a las cuentas: aparece en ventas y «Por llavero», con el precio de venta que le pongas. Si ya tiene ventas, no se deja borrar.
- Cada registro se puede corregir o borrar.
- Desde la página normal, el menú de tu cuenta muestra **«Mis cuentas»** (solo a las administradoras).

**Cómo activarlo:**

1. Correr de nuevo [`backend/supabase/schema.sql`](backend/supabase/schema.sql) en el SQL Editor de Supabase (crea las tablas `ventas`, `compras` y `recetas`; no borra nada).
2. Poner tu correo en `ADMIN_EMAILS` (en `backend/.env` y en el panel de Render). Pueden ser varios, separados por coma.
3. Entrar a `/admin` con esa misma cuenta del sitio (correo y contraseña, o Google).
   Para que Google vuelva al panel, agrega `https://tu-sitio/admin` en Supabase → Authentication → URL Configuration → Redirect URLs.

Las tablas solo se pueden leer con la clave secreta del servidor. Una cuenta que no está en `ADMIN_EMAILS` ve «Esta cuenta no es administradora».

## Imagen de referencia con IA (Personaliza)

En «Personaliza», el botón **«Ver cómo podría quedar»** crea una imagen del llavero con la API
de imágenes de OpenAI. Le envía como referencia las fotos reales del catálogo, para que se
parezca a lo que de verdad se hace a mano.

- **Clave:** `GPT_API_KEY` en `backend/.env`. Nunca sale del servidor. Sin clave, el botón no aparece.
- **Cuenta obligatoria:** para generar hay que entrar con Google o con correo y contraseña (ver [Cuentas](#cuentas-supabase)). Si la persona no ha entrado, al tocar el botón se abre el formulario con **Pompi**, un llavero de pompón que reacciona a lo que escribe:
  - sigue el correo con la mirada;
  - se tapa los ojos con la contraseña;
  - celebra al entrar.
  Después la imagen se genera sola, sin volver a tocar el botón. Si la persona sale a confirmar su correo o a Google, su idea se guarda y se retoma al volver.
  El código está en `frontend/js/components/account.js` y `frontend/css/auth.css`.
- **Modelo:** `gpt-image-2` con calidad `medium` (`OPENAI_IMAGE_MODEL`, `OPENAI_IMAGE_QUALITY`). Cada imagen tarda unos 30 s y tiene costo.
- **Límites para cuidar el presupuesto:**
  - **2 diseños por cuenta** (`AI_PER_ACCOUNT_LIMIT`). Cada uno se recarga **7 días después de usarlo** (`AI_PER_ACCOUNT_DAYS`). La página muestra cuántos quedan y la fecha de la próxima recarga;
  - respaldo por conexión: 6 diseños por IP al día (`AI_PER_IP_LIMIT`) y 5 cuentas nuevas por IP al día (`REGISTER_PER_IP`), contra quien crea muchas cuentas;
  - un tope de 60 al día para todo el sitio (`AI_DAILY_LIMIT`);
  - los errores (validación, IA sin saldo, IA caída) no gastan diseños.
- **Almacenamiento:** las imágenes se guardan en `backend/generated/` (excluida de git) y se borran solas a los 14 días (`AI_KEEP_DAYS`).
- **Envío por WhatsApp:**
  - sin `PUBLIC_URL`, el mensaje avisa que el cliente adjunta la imagen; en el celular hay un botón **Compartir**, y en el computador, **Descargar**;
  - con `PUBLIC_URL=https://tu-dominio.com`, el mensaje incluye el enlace directo a la imagen.

## Cuentas (Supabase)

Las cuentas solo sirven para la IA y viven en **Supabase**:

- Supabase Auth guarda las cuentas, ya sea con correo y contraseña o con Google.
- Supabase envía el correo de confirmación y el de «olvidé mi contraseña».
- La tabla `ai_uses` guarda la fecha de cada diseño, para la cuota.

Todo pasa por el backend: la clave secreta nunca llega al navegador, y la sesión viaja en cookies `HttpOnly` limitadas a `/api`.

### Configurar el proyecto (una sola vez)

1. **Claves** en `backend/.env`: `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_KEY` (ver `.env.example`).
2. **Tabla de diseños:** en Supabase → *SQL Editor*, pega [backend/supabase/schema.sql](backend/supabase/schema.sql) y dale *Run*.
3. **Direcciones permitidas:** en *Authentication → URL Configuration*:
   - *Site URL:* `http://localhost:3000` (al publicar, tu dominio).
   - *Redirect URLs:* `http://localhost:3000/**` y, al publicar, `https://tu-sitio.vercel.app/**`.
4. **Correos en español:** en *Authentication → Emails*, pega:
   - [confirmar.html](backend/supabase/correos/confirmar.html) en *Confirm signup*;
   - [recuperar.html](backend/supabase/correos/recuperar.html) en *Reset password*.
5. **Google:**
   1. En [Google Cloud Console](https://console.cloud.google.com/), crea un cliente OAuth de tipo *Aplicación web*.
   2. En *URI de redireccionamiento autorizados*, pon `https://TU-PROYECTO.supabase.co/auth/v1/callback`. Supabase la muestra en *Authentication → Sign In / Providers → Google*.
   3. Pega el *Client ID* y el *Client Secret* en Supabase y activa Google.
   4. El botón «Continuar con Google» aparece solo, en máximo 10 minutos.
6. **Servicio de correo (SMTP):** el remitente que trae Supabase solo envía a los miembros de tu equipo, y muy pocos correos por hora. Para el público hace falta uno propio (ver abajo).

### Correo gratuito

| Situación | Servicio | Gratis | Por qué |
|---|---|---|---|
| **Ahora** (sin dominio propio, en `vercel.app`) | **Gmail SMTP** con una cuenta de Gmail de la marca | ~500 correos al día | No necesita dominio y llega bien a la bandeja. Brevo o Resend con una dirección `@gmail.com` terminan en spam o rechazados. |
| **Cuando compres un dominio** (p. ej. `llaveros.co`) | **Resend** (o Brevo) | 3.000 al mes (Brevo: 300 al día) | Remitente con tu marca (`hola@llaveros.co`) y mejor reputación. |

**Gmail SMTP, paso a paso:**

1. Crea un Gmail para la marca, sin usar tu correo personal.
2. Activa la verificación en dos pasos.
3. Genera una **contraseña de aplicación** en <https://myaccount.google.com/apppasswords>.
4. En Supabase → *Authentication → Emails → SMTP Settings*, pon:
   - Host: `smtp.gmail.com`
   - Puerto: `465`
   - Usuario: el Gmail
   - Contraseña: la contraseña de aplicación
   - Remitente: el mismo Gmail
   - Nombre: «Pizpireta»
5. En *Authentication → Rate Limits*, ajusta los correos por hora (con SMTP propio empieza en 30).

Con «Continuar con Google» mucha gente ni siquiera necesitará correos.

### Publicar en Vercel (página) + Render (API)

Ya están listos `render.yaml` (raíz) y `frontend/vercel.json`.

- **Vercel reenvía `/api/*`, `/generated/*` y `/media/*` a Render.** Así el navegador ve un solo sitio y las cookies de sesión funcionan. Si la página llamara directo a `onrender.com`, el navegador bloquearía la sesión por ser una cookie de otro sitio.
- **Render** (*New → Blueprint* con este repo; lee `render.yaml`): crea el servicio `pizpireta-api`. En el panel llena `PUBLIC_URL` y `ALLOWED_ORIGINS` (la dirección de Vercel), las claves de Supabase y `GPT_API_KEY`. Si Render le pone otra dirección que no sea `https://pizpireta-api.onrender.com`, cámbiala en `frontend/vercel.json`.
- **Vercel** (*Add New → Project* con este repo): *Root Directory* = `frontend`, *Framework Preset* = *Other*. No hay nada que compilar.
- **Imágenes de IA:** en producción se guardan en Supabase Storage (balde público `disenos`, se crea solo) y se borran tras `AI_KEEP_DAYS`. El disco gratis de Render se borra en cada reinicio, por eso no se usa.
- **Que Render no se duerma:** el plan gratis se apaga tras 15 min sin visitas y tarda ~1 min en despertar. Un monitor gratis (cron-job.org o UptimeRobot) que visite `https://pizpireta-api.onrender.com/api/health` cada 10 min lo mantiene despierto.
- **Supabase → Authentication → URL Configuration:** *Site URL* = la dirección de Vercel, y en *Redirect URLs* agrega `https://tu-sitio.vercel.app/**`.

## Agregar un producto nuevo

1. Recorta las fotos (fondo blanco → transparente):
   ```bash
   cd backend
   python scripts/prepare_images.py "../ImagenesProductos/foto.jpeg" media/products/gato-frente.webp
   ```
   (requiere Python con `pillow`, `numpy` y `scipy`)
   El script crea además las variantes `-160.webp` y `-480.webp`. El backend las
   detecta solo y arma el `srcset`, así el navegador descarga solo el tamaño necesario.
2. Agrega una entrada en `backend/src/data/catalog.json`:
   ```json
   {
     "id": "gato",
     "name": "Gato",
     "tagline": "…",
     "description": "…",
     "available": true,
     "theme": { "main": "#FFB86B", "accent": "#7B3DFF" },
     "colors": ["Naranja", "Blanco"],
     "images": [
       { "src": "/media/products/gato-frente.webp", "view": "Frente", "alt": "Llavero Gato visto de frente" }
     ]
   }
   ```
   El precio es opcional: sin `"price"` usa el vigente ($5.000).
3. Reinicia el servidor. El producto aparece en el catálogo, en el hero (si
   está entre los tres primeros) y en los pedidos — sin tocar el frontend.

Para ocultar un producto sin borrarlo: `"available": false`.

## API

| Método | Ruta                 | Descripción |
|--------|----------------------|-------------|
| GET    | `/api/health`        | Estado |
| GET    | `/api/config`        | Marca, precio vigente, número para mostrar y enlaces de contacto y cotización |
| GET    | `/api/products`      | Productos disponibles, cada uno con su `orderUrl` de WhatsApp |
| POST   | `/api/orders`        | `{ items:[{productId, quantity}], customer?:{name, city, notes} }` → `{ url, message, total }` |
| POST   | `/api/custom-orders` | `{ idea, colors?, quantity?, deadline?, name?, city?, previewId? }` → `{ url, message }` |
| POST   | `/api/custom-previews` | Imagen con IA. Requiere sesión → `{ id, url, ai }`. Sin sesión: 401 `requiere_cuenta`; sin diseños: 429 `limite_cuenta` con `quota.nextAt` |
| GET    | `/api/auth/me`       | `{ user, ai: { limit, used, remaining, windowDays, nextAt } }` |
| POST   | `/api/auth/register` | `{ email, password }` (mínimo 8 caracteres) → 202 `{ pending, email }`: envía el correo de confirmación |
| POST   | `/api/auth/login`    | `{ email, password }`. Sin confirmar: 403 `correo_sin_confirmar` |
| POST   | `/api/auth/resend`   | `{ email }`: reenvía la confirmación |
| POST   | `/api/auth/recover`  | `{ email }`: correo para crear una contraseña nueva |
| POST   | `/api/auth/session`  | `{ access_token, refresh_token }` que trae el enlace del correo o Google |
| POST   | `/api/auth/password` | `{ password }`: contraseña nueva (tras el enlace de recuperación) |
| GET    | `/api/auth/google`   | Lleva a entrar con Google |
| POST   | `/api/auth/logout`   | Cierra la sesión |

## Seguridad

- Precios y totales calculados en el servidor a partir del catálogo.
- Validación y limpieza de toda la entrada (longitudes, enteros, caracteres de control).
- Cabeceras seguras con Helmet y CSP estricta (sin scripts ni estilos en línea).
- Límite de 30 solicitudes por minuto por IP en las rutas de pedido; cuerpos JSON de máximo 10 KB.
- Los pedidos no guardan datos personales: continúan directamente en WhatsApp. Las cuentas de la IA viven en Supabase Auth, con correo confirmado o Google.
- La clave secreta de Supabase solo está en el servidor. La tabla `ai_uses` tiene RLS sin políticas: solo el servidor puede leerla o escribirla.
- La sesión va en cookies `HttpOnly` y `SameSite=Lax` limitadas a `/api` (y `Secure` en producción). Se renueva sola y dura 30 días (`SESSION_DAYS`).
- Los tokens que trae un enlace se borran de la barra de direcciones apenas carga la página y se validan con Supabase antes de abrir la sesión.
- Las peticiones que cambian algo desde otro sitio se rechazan (Origin / Sec-Fetch-Site). `PUBLIC_URL` y `ALLOWED_ORIGINS` definen los dominios válidos.
- Límites por IP:
  - 10 intentos fallidos de entrar cada 15 min;
  - 5 cuentas nuevas al día;
  - 5 correos (confirmación o recuperación) por hora.
- El frontend construye el DOM sin `innerHTML` con datos externos.
- Detrás de un proxy (Render, Nginx…), define `TRUST_PROXY=1` para que el límite por IP funcione bien.
