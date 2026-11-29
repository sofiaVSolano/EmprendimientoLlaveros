/**
 * <img> de producto con srcset, sizes y tamaño real (datos de la API).
 * El navegador descarga solo la variante necesaria (160 / 480 / original)
 * y reserva el espacio antes de que cargue: sin saltos de contenido.
 */
import { h } from './dom.js';

/**
 * @param {{src: string, alt: string, width?: number, height?: number, srcset?: string}} image
 * @param {{sizes: string, alt?: string, lazy?: boolean, priority?: boolean}} opts
 */
export function productImg(image, { sizes, alt = image.alt, lazy = true, priority = false } = {}) {
  return h('img', {
    src: image.src,
    srcset: image.srcset,
    sizes,
    alt,
    width: image.width,
    height: image.height,
    loading: lazy && !priority ? 'lazy' : undefined,
    fetchpriority: priority ? 'high' : undefined,
    decoding: 'async',
  });
}

/** Cambia la foto de un <img> existente (p. ej. al girar la vista). */
export function swapImg(img, image) {
  if (image.srcset) img.srcset = image.srcset;
  else img.removeAttribute('srcset');
  img.src = image.src;
  img.alt = image.alt;
  if (image.width) img.width = image.width;
  if (image.height) img.height = image.height;
}
