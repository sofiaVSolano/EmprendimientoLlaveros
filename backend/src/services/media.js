/**
 * Metadatos de imágenes de producto.
 *
 * Lee el tamaño real de cada .webp (para que el navegador reserve el espacio
 * y no haya saltos de contenido) y detecta sus variantes responsivas
 * (foto-160.webp, foto-480.webp) para armar el srcset.
 * Las variantes las crea scripts/prepare_images.py.
 */
import fs from 'node:fs';
import path from 'node:path';

const VARIANT_WIDTHS = [160, 480];

/** Ancho y alto de un archivo WebP (formatos VP8X, VP8L y VP8). */
export function readWebpSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error(`${file} no es un WebP válido`);
  }
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  if (chunk === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`${file}: formato WebP no reconocido (${chunk})`);
}

/**
 * Completa una imagen del catálogo con width, height y srcset.
 * @param {{src: string}} image  ruta pública, p. ej. /media/products/abeja-frente.webp
 * @param {string} mediaDir      carpeta física que se sirve en /media
 */
export function describeImage(image, mediaDir) {
  const relative = image.src.replace(/^\/media\//, '');
  const file = path.join(mediaDir, relative);
  if (!file.startsWith(path.resolve(mediaDir)) || !fs.existsSync(file)) {
    throw new Error(`No existe la imagen ${image.src}`);
  }
  const { width, height } = readWebpSize(file);

  const candidates = [];
  if (image.src.endsWith('.webp')) {
    const stem = image.src.slice(0, -'.webp'.length);
    for (const w of VARIANT_WIDTHS) {
      if (w < width && fs.existsSync(path.join(mediaDir, `${relative.slice(0, -'.webp'.length)}-${w}.webp`))) {
        candidates.push(`${stem}-${w}.webp ${w}w`);
      }
    }
  }
  candidates.push(`${image.src} ${width}w`);

  return { ...image, width, height, srcset: candidates.join(', ') };
}
