/**
 * Imagen de referencia con IA para pedidos personalizados.
 *
 * Usa la API de imágenes de OpenAI (endpoint de edición con varias imágenes
 * de entrada): se envían como referencia de estilo las fotos reales de los
 * llaveros del catálogo, para que el resultado se parezca a lo que de verdad
 * se hace a mano (limpiapipas enrollados, ojitos, aro metálico).
 *
 * - La clave vive solo en el servidor (GPT_API_KEY en .env), nunca llega al navegador.
 * - Tope diario global (AI_DAILY_LIMIT) además del límite por IP de la ruta.
 * - Las imágenes se guardan en disco (local) o en Supabase Storage (producción),
 *   ver image-store.js, y se borran solas tras AI_KEEP_DAYS.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/index.js';
import { createDiskStore, createSupabaseStore } from './image-store.js';

/** Almacén según AI_IMAGE_STORE: «supabase» en producción, «disco» en local. */
export function defaultImageStore(now) {
  const keepDays = config.ai.keepDays;
  if (config.ai.imageStore === 'supabase') {
    if (!config.supabase.url || !config.supabase.serviceKey) {
      console.error('[ia] ⚠ AI_IMAGE_STORE=supabase pero faltan SUPABASE_URL/SUPABASE_SERVICE_KEY: se usa el disco');
    } else {
      return createSupabaseStore({ url: config.supabase.url, serviceKey: config.supabase.serviceKey, bucket: config.ai.bucket, keepDays, now });
    }
  }
  return createDiskStore({ dir: config.paths.generated, keepDays, now });
}

const OPENAI_EDITS_URL = 'https://api.openai.com/v1/images/edits';
const ID_PATTERN = /^[a-f0-9]{32}$/;

export class AiPreviewError extends Error {
  /** `code` le dice al navegador qué mostrar (p. ej. 'sin_saldo' → botón para avisar al dueño). */
  constructor(message, status = 502, code = '') {
    super(message);
    this.name = 'AiPreviewError';
    this.status = status;
    this.code = code;
  }
}

const OUT_OF_CREDITS_MESSAGE = 'La IA de la página se quedó sin saldo por ahora. Avísale al dueño y, mientras tanto, envía tu idea por WhatsApp.';

/** ¿OpenAI dice que la cuenta no tiene saldo (o la clave dejó de servir)? */
export function isOutOfCredits(status, error = {}) {
  const code = String(error.code ?? error.type ?? '');
  return (
    /insufficient_quota|billing_hard_limit|billing_not_active|invalid_api_key|account_deactivated/i.test(code) ||
    status === 401 ||
    /exceeded your current quota|billing/i.test(error.message ?? '')
  );
}

/** Arma la instrucción para el modelo (en inglés: los modelos de imagen la siguen mejor). */
export function buildPrompt({ idea, colors = [], baseProduct = null }) {
  const lines = [
    'Product photo of ONE new handmade keychain, in exactly the same craft style as the reference photos:',
    'a small, cute 3D figure built by tightly coiling fuzzy chenille pipe cleaners (visible spiral wraps and soft fibers),',
    'round plastic eyes, small pipe-cleaner details, and a silver metal split key ring with a short chain on top.',
    'About 5 cm tall. Plain pure white background, soft studio light, centered, whole keychain visible including the ring.',
    'Realistic and achievable by hand with pipe cleaners. No text, no logos, no hands, no packaging.',
  ];
  if (baseProduct) {
    lines.push(
      `Start from the reference design "${baseProduct.name}" (${baseProduct.description}). Keep its shape and character, and apply only the changes the customer asks for.`,
    );
  }
  lines.push(`Customer's idea (in Spanish): «${idea}».`);
  if (colors.length) lines.push(`Pipe-cleaner colors to use (in Spanish): ${colors.join(', ')}.`);
  return lines.join('\n');
}

/** Fotos de referencia: el diseño base (todas sus vistas) o el frente de todo el catálogo. */
function referenceFiles(products, baseProduct) {
  const images = baseProduct ? baseProduct.images : products.map((p) => p.images[0]);
  return images.slice(0, 6).map((img) => {
    const small = img.src.replace(/\.webp$/, '-480.webp');
    const pick = fs.existsSync(path.join(config.paths.media, small.replace(/^\/media\//, ''))) ? small : img.src;
    return path.join(config.paths.media, pick.replace(/^\/media\//, ''));
  });
}

export function createAiPreviewService({ catalog, fetchImpl = fetch, now = () => Date.now(), apiKey = config.ai.apiKey, store } = {}) {
  store ??= defaultImageStore(now);
  const enabled = Boolean(apiKey);
  let day = '';
  let usedToday = 0;
  // Si OpenAI avisa que no hay saldo, se deja de llamar un rato: cada intento fallaría igual.
  let outOfCreditsUntil = 0;
  const outOfCredits = () => now() < outOfCreditsUntil;

  function takeDailySlot() {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; usedToday = 0; }
    if (usedToday >= config.ai.dailyLimit) {
      throw new AiPreviewError('Por hoy ya se generaron muchas imágenes. Cuéntanos tu idea por WhatsApp y te ayudamos.', 429);
    }
    usedToday += 1;
  }

  /** Borra imágenes más viejas que AI_KEEP_DAYS (sin tumbar nada si falla). */
  function cleanup() {
    store.cleanup().catch((err) => console.error('[ia] no se pudieron limpiar imágenes viejas:', err.message));
  }

  async function generate({ idea, colors, baseProductId }) {
    if (!enabled) throw new AiPreviewError('La vista previa con IA no está disponible en este momento.', 503);
    const baseProduct = baseProductId ? catalog.findAvailable(baseProductId) : null;
    if (baseProductId && !baseProduct) throw new AiPreviewError('Ese diseño no está disponible.', 400);
    if (outOfCredits()) throw new AiPreviewError(OUT_OF_CREDITS_MESSAGE, 503, 'sin_saldo');

    takeDailySlot();

    const prompt = buildPrompt({ idea, colors, baseProduct });
    const references = referenceFiles(catalog.list(), baseProduct).map((file) => ({
      name: path.basename(file),
      blob: new Blob([fs.readFileSync(file)], { type: 'image/webp' }),
    }));

    // WebP pesa ~10 veces menos que PNG; si el modelo no acepta el formato, se pide PNG.
    let { response, data } = await callOpenAi({ prompt, references, webp: true });
    if (!response.ok && /output_(format|compression)/i.test(data?.error?.param ?? data?.error?.message ?? '')) {
      ({ response, data } = await callOpenAi({ prompt, references, webp: false }));
    }

    if (!response.ok) {
      usedToday -= 1;
      const code = data?.error?.code ?? '';
      console.error('[ia] OpenAI respondió', response.status, code || data?.error?.message);
      if (isOutOfCredits(response.status, data?.error)) {
        outOfCreditsUntil = now() + config.ai.outOfCreditsPauseMinutes * 60 * 1000;
        console.error('[ia] ⚠ sin saldo en OpenAI (o clave inválida): se pausa la IA', config.ai.outOfCreditsPauseMinutes, 'min');
        throw new AiPreviewError(OUT_OF_CREDITS_MESSAGE, 503, 'sin_saldo');
      }
      if (code === 'moderation_blocked' || /safety|moderation/i.test(data?.error?.message ?? '')) {
        throw new AiPreviewError('No pudimos generar esa imagen. Prueba describiendo la idea de otra forma.', 422);
      }
      throw new AiPreviewError('No pudimos generar la imagen ahora. Puedes enviar tu idea igual por WhatsApp.', 502);
    }

    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) throw new AiPreviewError('La IA no devolvió una imagen. Intenta de nuevo.', 502);

    const bytes = Buffer.from(b64, 'base64');
    const ext = bytes.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : bytes.subarray(8, 12).toString() === 'WEBP' ? 'webp' : 'jpg';
    const id = crypto.randomBytes(16).toString('hex');
    let url;
    try {
      url = await store.save(id, ext, bytes);
    } catch (err) {
      console.error('[ia] no se pudo guardar la imagen:', err.message);
      throw new AiPreviewError('No pudimos guardar la imagen. Intenta de nuevo en un momento.', 502);
    }
    cleanup();

    return { id, url, baseProductId: baseProduct?.id ?? null };
  }

  async function callOpenAi({ prompt, references, webp }) {
    const form = new FormData();
    form.append('model', config.ai.imageModel);
    form.append('prompt', prompt);
    form.append('size', '1024x1024');
    form.append('quality', config.ai.imageQuality);
    form.append('n', '1');
    if (webp) {
      form.append('output_format', 'webp');
      form.append('output_compression', '85');
    }
    for (const ref of references) form.append('image[]', ref.blob, ref.name);
    try {
      const response = await fetchImpl(OPENAI_EDITS_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(150_000),
      });
      return { response, data: await response.json().catch(() => ({})) };
    } catch (err) {
      usedToday -= 1;
      console.error('[ia] sin respuesta de OpenAI:', err.name);
      throw new AiPreviewError('La IA tardó demasiado en responder. Intenta de nuevo en un momento.', 504);
    }
  }

  /** Enlace de una imagen generada (ruta local o URL de Storage), o null si no existe. */
  async function findPreview(id) {
    if (!ID_PATTERN.test(id ?? '')) return null;
    return store.find(id);
  }

  cleanup();
  const timer = setInterval(cleanup, 6 * 60 * 60 * 1000);
  timer.unref();

  return { enabled, generate, findPreview, outOfCredits };
}
