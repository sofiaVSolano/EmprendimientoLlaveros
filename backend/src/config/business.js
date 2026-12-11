/**
 * DATOS COMERCIALES — única fuente de verdad del negocio.
 *
 * Número de WhatsApp, marca, moneda, precio vigente y textos de los
 * mensajes viven aquí. Nada de esto se repite en el frontend: la web
 * recibe los enlaces ya construidos desde la API.
 *
 * El número y la marca se pueden sobrescribir con variables de entorno
 * (WHATSAPP_NUMBER, BRAND_NAME) sin tocar el código.
 */

function readWhatsappNumber(raw) {
  const digits = String(raw).replace(/\D/g, '');
  // Formato internacional sin "+" ni espacios: código de país + número.
  if (!/^\d{10,15}$/.test(digits)) {
    throw new Error(`WHATSAPP_NUMBER inválido: "${raw}". Usa formato internacional, p. ej. 573128186817`);
  }
  return digits;
}

export const business = Object.freeze({
  /** Nombre de la marca (se puede cambiar con BRAND_NAME). */
  brandName: (process.env.BRAND_NAME ?? '').trim() || 'Pizpireta',
  country: 'Colombia',
  currency: 'COP',
  locale: 'es-CO',

  /** Número en formato internacional para los enlaces https://wa.me/<número> */
  whatsappNumber: readWhatsappNumber(process.env.WHATSAPP_NUMBER ?? '573128186817'),

  /** Precio vigente por llavero (COP). Un producto puede tener su propio "price" en el catálogo. */
  defaultPrice: 5000,

  /**
   * Textos de los mensajes que se abren en WhatsApp.
   * El pedido se concreta conversando: ningún mensaje confirma pagos ni disponibilidad.
   */
  messages: Object.freeze({
    product: (name) => `¡Hola! Me interesa pedir el llavero ${name}. ¿Está disponible?`,
    /** Producto con opción elegida: «…pedir Papá Noel como prendedor (con gancho para la ropa)…». */
    productOption: (name, option) => `¡Hola! Me interesa pedir ${name} como ${option}. ¿Está disponible?`,
    quote: () => '¡Hola! Me gustaría cotizar un llavero personalizado. Tengo una idea que quisiera compartirles.',
    greeting: () => '¡Hola! Vi sus llaveros y me gustaría más información.',
    orderIntro: () => '¡Hola! Me interesa pedir estos llaveros:',
    orderOutro: () => '¿Están disponibles? ¿Cómo coordinamos el pago y la entrega?',
    customIntro: () => '¡Hola! Me gustaría cotizar un llavero personalizado. Esta es mi idea:',
    customOutro: () => '¿Lo pueden hacer? ¿Cuánto costaría?',
    /** Aviso al dueño cuando la IA de la página se quedó sin saldo. */
    aiOutOfCredits: () =>
      '¡Hola! Quise crear un diseño con IA en la página y me salió que la IA se quedó sin saldo. Les aviso para que la recarguen 💡',
    /** Personalizar un diseño existente (otros colores o un detalle). */
    productCustom: (name) =>
      `¡Hola! Me gustó el llavero ${name} y me gustaría personalizarlo (otros colores o algún detalle). ¿Se puede?`,
  }),
});
