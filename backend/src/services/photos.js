/**
 * Fotos de las fichas de llaveros (panel /admin).
 *
 * Se guardan en Supabase Storage, en el balde público «fichas» (se crea solo),
 * igual en local que en producción: así la foto que subes en tu computador se
 * ve también en el sitio publicado. Nunca se borran solas.
 * El navegador ya las achica antes de subirlas (ver frontend/js/admin.js).
 */
import crypto from 'node:crypto';
import { createSupabaseStore } from './image-store.js';

export const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const NAME = /^[a-f0-9]{32}\.(?:webp|png|jpg)$/;

export class PhotoError extends Error {
  constructor(message, status = 400, code = 'foto_invalida') {
    super(message);
    this.name = 'PhotoError';
    this.status = status;
    this.code = code;
  }
}

/** Reconoce el formato por los primeros bytes (no se confía en el Content-Type). */
export function sniffImage(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export function createPhotoStore({ url, serviceKey, bucket = 'fichas', fetchImpl = fetch } = {}) {
  const enabled = Boolean(url && serviceKey);
  if (!enabled) return { enabled, isPhotoUrl: () => false, async save() { throw new PhotoError('Las fotos no están disponibles.', 503, 'fotos_no_disponibles'); } };
  const prefix = `${new URL(url).origin}/storage/v1/object/public/${bucket}/`;
  const store = createSupabaseStore({ url, serviceKey, bucket, keepDays: 36500, fetchImpl });

  return {
    enabled,
    /** ¿Es una foto de este balde? (lo único que se acepta en una ficha). */
    isPhotoUrl: (u) => typeof u === 'string' && u.startsWith(prefix) && NAME.test(u.slice(prefix.length)),
    async save(bytes) {
      const ext = sniffImage(bytes);
      if (!ext) throw new PhotoError('Esa imagen no se pudo leer. Usa una foto JPG, PNG o WebP.');
      try {
        return await store.save(crypto.randomBytes(16).toString('hex'), ext, bytes);
      } catch (err) {
        console.error('[admin] no se pudo subir la foto:', err.message);
        throw new PhotoError('No pudimos guardar la foto. Intenta de nuevo en un momento.', 503, 'fotos_no_disponibles');
      }
    },
  };
}
