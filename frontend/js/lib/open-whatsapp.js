/**
 * Enlaces a WhatsApp.
 *
 * Todos los enlaces los construye el backend (número y textos centralizados
 * en backend/src/config/business.js). Aquí solo se validan y se abren.
 *
 * - Enlaces fijos (producto, cotizar, contacto): <a href target="_blank"
 *   rel="noopener noreferrer">. Es lo más confiable en escritorio y móvil:
 *   en el celular el sistema abre la app de WhatsApp directamente.
 * - Enlaces que dependen de un formulario (bolsita, hoja de idea): se piden
 *   a la API y se abren con openWhatsapp().
 */
const WA_URL = /^https:\/\/wa\.me\/\d{10,15}(\?text=[^\s]*)?$/;

export function isWhatsappUrl(url) {
  return typeof url === 'string' && WA_URL.test(url);
}

/** Asigna un enlace de WhatsApp a un <a>, solo si es un enlace seguro de wa.me. */
export function setWhatsappHref(anchor, url) {
  if (!anchor || !isWhatsappUrl(url)) return false;
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  return true;
}

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;

/**
 * Abre un enlace que se obtiene de forma asíncrona (respuesta de la API).
 *
 * Escritorio: la pestaña nueva se abre dentro del clic (para que el navegador
 * no la bloquee) y se le asigna el enlace cuando llega la respuesta.
 * Celular: se navega en la misma pestaña; el sistema entrega el enlace a la
 * app de WhatsApp y no quedan pestañas en blanco. La bolsita se conserva
 * (localStorage), así que al volver todo sigue ahí.
 */
export async function openWhatsapp(getUrl) {
  const win = isTouchDevice() ? null : window.open('', '_blank');
  try {
    const url = await getUrl();
    if (!isWhatsappUrl(url)) throw new Error('No pudimos generar el enlace de WhatsApp.');
    if (win && !win.closed) {
      win.opener = null;
      win.location.replace(url);
    } else {
      window.location.assign(url);
    }
  } catch (error) {
    if (win && !win.closed) win.close();
    throw error;
  }
}
