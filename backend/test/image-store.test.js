import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseStore } from '../src/services/image-store.js';

/** Storage falso en memoria: balde, subir, HEAD público, listar y borrar. */
function fakeStorage() {
  const files = new Map(); // nombre → { created_at }
  const calls = [];
  let bucket = false;
  const fetchImpl = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method ?? 'GET';
    calls.push({ method, pathname, headers: init.headers ?? {} });
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (method === 'POST' && pathname === '/storage/v1/bucket') {
      if (bucket) return json(409, { message: 'The resource already exists' });
      bucket = JSON.parse(init.body);
      return json(200, { name: bucket.name });
    }
    let m;
    if (method === 'POST' && (m = pathname.match(/^\/storage\/v1\/object\/list\/disenos$/))) {
      return json(200, [...files].map(([name, f]) => ({ name, created_at: f.created_at })));
    }
    if (method === 'POST' && (m = pathname.match(/^\/storage\/v1\/object\/disenos\/(.+)$/))) {
      files.set(m[1], { created_at: new Date().toISOString(), type: init.headers['Content-Type'] });
      return json(200, { Key: `disenos/${m[1]}` });
    }
    if (method === 'HEAD' && (m = pathname.match(/^\/storage\/v1\/object\/public\/disenos\/(.+)$/))) {
      return new Response(null, { status: files.has(m[1]) ? 200 : 400 });
    }
    if (method === 'DELETE' && pathname === '/storage/v1/object/disenos') {
      for (const name of JSON.parse(init.body).prefixes) files.delete(name);
      return json(200, []);
    }
    return json(404, { message: 'no' });
  };
  return { fetchImpl, files, calls, bucket: () => bucket };
}

const URL_BASE = 'https://demo.supabase.co';

test('Storage: crea el balde público una vez, sube y devuelve el enlace público', async () => {
  const fake = fakeStorage();
  const store = createSupabaseStore({ url: `${URL_BASE}/rest/v1/`, serviceKey: 'sb_secret_x', keepDays: 14, fetchImpl: fake.fetchImpl });
  const id = 'a'.repeat(32);
  const url = await store.save(id, 'webp', Buffer.from('RIFF0000WEBP'));
  assert.equal(url, `${URL_BASE}/storage/v1/object/public/disenos/${id}.webp`);
  await store.save('b'.repeat(32), 'png', Buffer.from('x'));
  assert.equal(fake.calls.filter((c) => c.pathname === '/storage/v1/bucket').length, 1);
  assert.equal(fake.bucket().public, true);
  assert.equal(fake.files.get(`${id}.webp`).type, 'image/webp');
  // Clave nueva: solo en apikey, nunca en Authorization.
  const upload = fake.calls.find((c) => c.pathname.endsWith(`${id}.webp`));
  assert.equal(upload.headers.apikey, 'sb_secret_x');
  assert.equal(upload.headers.Authorization, undefined);
});

test('Storage: find encuentra la imagen y devuelve null si no existe', async () => {
  const fake = fakeStorage();
  const store = createSupabaseStore({ url: URL_BASE, serviceKey: 'sb_secret_x', keepDays: 14, fetchImpl: fake.fetchImpl });
  const id = 'c'.repeat(32);
  await store.save(id, 'png', Buffer.from('x'));
  assert.equal(await store.find(id), `${URL_BASE}/storage/v1/object/public/disenos/${id}.png`);
  assert.equal(await store.find('d'.repeat(32)), null);
});

test('Storage: cleanup borra solo las imágenes más viejas que keepDays', async () => {
  const fake = fakeStorage();
  let t = Date.now();
  const store = createSupabaseStore({ url: URL_BASE, serviceKey: 'sb_secret_x', keepDays: 14, now: () => t, fetchImpl: fake.fetchImpl });
  await store.save('e'.repeat(32), 'webp', Buffer.from('x'));
  fake.files.get(`${'e'.repeat(32)}.webp`).created_at = new Date(t - 20 * 86_400_000).toISOString();
  await store.save('f'.repeat(32), 'webp', Buffer.from('x'));
  await store.cleanup();
  assert.deepEqual([...fake.files.keys()], [`${'f'.repeat(32)}.webp`]);
});
