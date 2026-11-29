/**
 * Dónde se guardan las imágenes generadas con IA.
 *
 * - Disco (backend/generated/): para trabajar en local y en las pruebas.
 * - Supabase Storage: para producción. En el plan gratis de Render el disco se
 *   borra con cada reinicio; en Storage las imágenes sobreviven y se sirven
 *   desde la CDN de Supabase con un enlace público que también sirve en WhatsApp.
 *
 * Las dos versiones tienen la misma forma:
 *   save(id, ext, bytes) → url    find(id) → url | null    cleanup()
 * Los nombres son 32 caracteres aleatorios: no se pueden adivinar.
 */
import fs from 'node:fs';
import path from 'node:path';

const EXTS = ['webp', 'png', 'jpg'];
const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg' };

export function createDiskStore({ dir, keepDays, now = () => Date.now() }) {
  fs.mkdirSync(dir, { recursive: true });
  return {
    kind: 'disco',
    async save(id, ext, bytes) {
      fs.writeFileSync(path.join(dir, `${id}.${ext}`), bytes);
      return `/generated/${id}.${ext}`;
    },
    async find(id) {
      for (const ext of EXTS) if (fs.existsSync(path.join(dir, `${id}.${ext}`))) return `/generated/${id}.${ext}`;
      return null;
    },
    async cleanup() {
      const maxAge = keepDays * 86_400_000;
      for (const name of fs.readdirSync(dir)) {
        const file = path.join(dir, name);
        try {
          if (now() - fs.statSync(file).mtimeMs > maxAge) fs.unlinkSync(file);
        } catch { /* otro proceso pudo borrarlo */ }
      }
    },
  };
}

export function createSupabaseStore({ url, serviceKey, bucket = 'disenos', keepDays, now = () => Date.now(), fetchImpl = fetch }) {
  const base = new URL(url).origin;
  const publicUrl = (name) => `${base}/storage/v1/object/public/${bucket}/${name}`;
  // Las claves nuevas (sb_secret_) van en `apikey`; las antiguas (JWT) también en Authorization.
  const headers = (extra = {}) => ({
    apikey: serviceKey,
    ...(serviceKey.startsWith('eyJ') ? { Authorization: `Bearer ${serviceKey}` } : {}),
    ...extra,
  });
  const call = (p, init = {}) => fetchImpl(`${base}/storage/v1${p}`, {
    ...init, headers: headers(init.headers), signal: AbortSignal.timeout(20_000),
  });

  // El balde se crea solo la primera vez (público: las imágenes se ven con su enlace).
  let ready = null;
  function ensureBucket() {
    ready ??= (async () => {
      const res = await call('/bucket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: bucket, name: bucket, public: true,
          file_size_limit: 5 * 1024 * 1024,
          allowed_mime_types: Object.values(MIME),
        }),
      });
      if (!res.ok && res.status !== 409) {
        const body = await res.json().catch(() => ({}));
        if (!/exist/i.test(body?.message ?? body?.error ?? '')) {
          ready = null;
          throw new Error(`no se pudo crear el balde «${bucket}» (${res.status} ${body?.message ?? ''})`);
        }
      }
    })();
    return ready;
  }

  return {
    kind: 'supabase',
    async save(id, ext, bytes) {
      await ensureBucket();
      const res = await call(`/object/${bucket}/${id}.${ext}`, {
        method: 'POST',
        headers: { 'Content-Type': MIME[ext], 'Cache-Control': '604800', 'x-upsert': 'false' },
        body: bytes,
      });
      if (!res.ok) throw new Error(`Supabase Storage respondió ${res.status}`);
      return publicUrl(`${id}.${ext}`);
    },
    async find(id) {
      for (const ext of EXTS) {
        const res = await fetchImpl(publicUrl(`${id}.${ext}`), { method: 'HEAD', signal: AbortSignal.timeout(10_000) }).catch(() => null);
        if (res?.ok) return publicUrl(`${id}.${ext}`);
      }
      return null;
    },
    async cleanup() {
      await ensureBucket();
      const limit = now() - keepDays * 86_400_000;
      const res = await call(`/object/list/${bucket}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: '', limit: 1000, sortBy: { column: 'created_at', order: 'asc' } }),
      });
      if (!res.ok) return;
      const old = (await res.json()).filter((o) => o.name && Date.parse(o.created_at) < limit).map((o) => o.name);
      if (!old.length) return;
      await call(`/object/${bucket}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: old }),
      });
    },
  };
}
