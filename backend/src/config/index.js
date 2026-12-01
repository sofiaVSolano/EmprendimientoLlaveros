/**
 * Configuración técnica del servidor.
 *
 * Los datos del negocio (WhatsApp, marca, precio, mensajes) están en
 * ./business.js y se exponen aquí para que el resto del código tenga un
 * solo punto de importación. Todo se puede sobrescribir con un archivo
 * `.env` en /backend (ver `.env.example`).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, '../..');

try {
  process.loadEnvFile?.(path.join(backendRoot, '.env'));
} catch {
  // Sin archivo .env: se usan los valores por defecto.
}

// Se importa después de cargar .env para que business.js vea las variables.
const { business } = await import('./business.js');

const env = process.env.NODE_ENV ?? 'development';

export const config = Object.freeze({
  env,
  isProduction: env === 'production',
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  /** Número de proxies de confianza (p. ej. 1 detrás de Nginx/Render) para el rate limit */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  /** Guía viva del sistema visual (/design-system): visible en desarrollo, oculta en producción. */
  showDesignSystem: process.env.SHOW_DESIGN_SYSTEM
    ? process.env.SHOW_DESIGN_SYSTEM === 'true'
    : env !== 'production',

  // Datos comerciales (ver business.js)
  brandName: business.brandName,
  country: business.country,
  currency: business.currency,
  locale: business.locale,
  whatsappNumber: business.whatsappNumber,
  defaultPrice: business.defaultPrice,
  messages: business.messages,

  /** URL pública del sitio (p. ej. https://midominio.com). Se usa para enlazar imágenes en los mensajes. */
  publicUrl: (process.env.PUBLIC_URL ?? '').replace(/\/+$/, ''),

  /** Imagen de referencia con IA (OpenAI). Se activa solo si hay clave. */
  ai: Object.freeze({
    apiKey: (process.env.GPT_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim(),
    imageModel: process.env.OPENAI_IMAGE_MODEL ?? 'gpt-image-2',
    imageQuality: process.env.OPENAI_IMAGE_QUALITY ?? 'medium',
    /** Tope diario de imágenes para todo el sitio (protege el presupuesto). */
    dailyLimit: Number(process.env.AI_DAILY_LIMIT ?? 60),
    /** Diseños con IA por cuenta… */
    perAccountLimit: Number(process.env.AI_PER_ACCOUNT_LIMIT ?? 2),
    /** …y días tras los cuales cada diseño usado vuelve a estar disponible. */
    perAccountDays: Number(process.env.AI_PER_ACCOUNT_DAYS ?? 7),
    /** Respaldo por IP (contra quien crea muchas cuentas): diseños por IP cada 24 h. */
    perIpLimit: Number(process.env.AI_PER_IP_LIMIT ?? 6),
    /** Minutos sin volver a llamar a OpenAI después de que avisa que no hay saldo. */
    outOfCreditsPauseMinutes: Number(process.env.AI_OUT_OF_CREDITS_PAUSE ?? 15),
    /** Días que se guardan las imágenes generadas antes de borrarse. */
    keepDays: Number(process.env.AI_KEEP_DAYS ?? 14),
    /** Dónde guardar las imágenes: «supabase» (Storage; por defecto en producción) o «disco». */
    imageStore: process.env.AI_IMAGE_STORE ?? (env === 'production' ? 'supabase' : 'disco'),
    /** Balde de Supabase Storage (se crea solo, público). */
    bucket: process.env.AI_BUCKET ?? 'disenos',
  }),

  /** Otros orígenes permitidos (separados por coma), p. ej. el dominio de Vercel. */
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),

  /** Cuentas (solo para usar la IA), con Supabase. */
  supabase: Object.freeze({
    url: (process.env.SUPABASE_URL ?? '').trim(),
    /** Clave pública (anon / publishable). */
    anonKey: (process.env.SUPABASE_ANON_KEY ?? '').trim(),
    /** Clave secreta (service_role / secret): solo en el servidor. */
    serviceKey: (process.env.SUPABASE_SERVICE_KEY ?? '').trim(),
  }),
  /** Correos (separados por coma) que pueden entrar al panel /admin. */
  adminEmails: Object.freeze((process.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)),
  accounts: Object.freeze({
    sessionDays: Number(process.env.SESSION_DAYS ?? 30),
    /** Cuentas nuevas por IP cada 24 h. */
    registerPerIp: Number(process.env.REGISTER_PER_IP ?? 5),
  }),

  paths: {
    catalog: path.join(backendRoot, 'src/data/catalog.json'),
    generated: path.join(backendRoot, 'generated'),
    media: path.join(backendRoot, 'media'),
    frontend: path.resolve(backendRoot, process.env.FRONTEND_DIR ?? '../frontend'),
  },
  limits: {
    maxItemsPerOrder: 20,
    maxQuantityPerItem: 50,
  },
});
