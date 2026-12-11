/**
 * Construcción de mensajes y enlaces de WhatsApp.
 *
 * - El número y los textos salen únicamente de config/business.js.
 * - Los precios y totales se calculan aquí, a partir del catálogo: el
 *   navegador nunca decide cuánto cuesta algo.
 * - Todo texto se codifica con encodeURIComponent (tildes, ñ, emojis,
 *   saltos de línea, &, #, ?, + …) y el enlace siempre es https://wa.me.
 * - Ningún mensaje confirma pagos ni disponibilidad: el pedido se
 *   concreta conversando por el chat.
 */
import { config } from '../config/index.js';

const WA_BASE = 'https://wa.me/';

const money = new Intl.NumberFormat(config.locale, {
  style: 'currency',
  currency: config.currency,
  maximumFractionDigits: 0,
});

export const formatPrice = (value) => money.format(value).replace(/ /g, ' ');

/** Enlace seguro "click to chat" de WhatsApp con el mensaje codificado. */
export function buildWhatsappLink(message, number = config.whatsappNumber) {
  if (!/^\d{10,15}$/.test(number)) throw new Error('Número de WhatsApp inválido');
  const url = new URL(`${WA_BASE}${number}`);
  if (message) url.search = `text=${encodeURIComponent(message)}`;
  return url.toString();
}

/** «prendedor (con gancho para la ropa)»: la opción como se lee en un mensaje. */
export function describeOption(option) {
  const label = option.label.toLowerCase();
  return option.detail ? `${label} (${option.detail})` : label;
}

/**
 * "¡Hola! Me interesa pedir el llavero Pingüino. ¿Está disponible?"
 * Con opción: "¡Hola! Me interesa pedir Papá Noel como prendedor (con gancho…). ¿Está disponible?"
 */
export function buildProductMessage(product, option = null) {
  return option
    ? config.messages.productOption(product.name, describeOption(option))
    : config.messages.product(product.name);
}

/**
 * Pedido de varios llaveros (bolsita).
 * @param {{product: object, quantity: number, option?: object|null}[]} lines
 * @param {{name?: string, city?: string, notes?: string}} customer
 */
export function buildOrderMessage(lines, customer = {}) {
  const total = lines.reduce((sum, l) => sum + l.product.price * l.quantity, 0);
  const units = lines.reduce((sum, l) => sum + l.quantity, 0);
  const rows = lines.map(
    (l) => `• ${l.quantity} × ${l.product.name}${l.option ? ` — ${describeOption(l.option)}` : ''} (${formatPrice(l.product.price)} c/u) = ${formatPrice(l.product.price * l.quantity)}`,
  );

  const parts = [
    config.messages.orderIntro(),
    '',
    ...rows,
    '',
    `Total: ${formatPrice(total)} (${units} ${units === 1 ? 'llavero' : 'llaveros'})`,
  ];
  if (customer.name) parts.push(`Mi nombre: ${customer.name}`);
  if (customer.city) parts.push(`Ciudad: ${customer.city}`);
  if (customer.notes) parts.push('', `Nota: ${customer.notes}`);
  parts.push('', config.messages.orderOutro());

  return { message: parts.join('\n'), total, units };
}

/**
 * Pedido personalizado detallado (formulario "Hoja de idea").
 * @param {{name?: string, idea: string, colors: string[], quantity: number, deadline?: string, city?: string}} data
 */
export function buildCustomMessage(data) {
  const parts = [config.messages.customIntro(), ''];
  if (data.baseProduct) parts.push(`Me basé en el diseño: ${data.baseProduct.name}`);
  parts.push(data.idea, '');
  if (data.colors.length) parts.push(`Colores: ${data.colors.join(', ')}`);
  parts.push(`Cantidad: ${data.quantity}`);
  if (data.deadline) parts.push(`Lo necesito para: ${data.deadline}`);
  if (data.name) parts.push(`Mi nombre: ${data.name}`);
  if (data.city) parts.push(`Ciudad: ${data.city}`);
  if (data.previewUrl === 'adjunta') parts.push('', 'Hice una imagen de referencia con IA en la página; se las envío aquí.');
  else if (data.previewUrl) parts.push('', `Imagen de referencia (IA): ${data.previewUrl}`);
  parts.push('', config.messages.customOutro());
  return { message: parts.join('\n') };
}

/** Botón rápido de personalizados: invita a contar la idea en el chat. */
export function buildQuoteMessage() {
  return config.messages.quote();
}

export function buildGreetingMessage() {
  return config.messages.greeting();
}

/** 573128186817 → "+57 312 818 6817" (solo para mostrar). */
export function formatWhatsappNumber(number = config.whatsappNumber) {
  const m = number.match(/^(57)(\d{3})(\d{3})(\d{4})$/);
  return m ? `+${m[1]} ${m[2]} ${m[3]} ${m[4]}` : `+${number}`;
}
