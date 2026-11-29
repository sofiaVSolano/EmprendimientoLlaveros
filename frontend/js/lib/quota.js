/** Textos de la cuota de diseños con IA (compartidos por la hoja de idea y el menú de cuenta). */

const dateFmt = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

/** «el lunes, 7 de diciembre (en 3 días)» */
export function refillText(iso) {
  if (!iso) return '';
  const at = new Date(iso);
  const ms = at.getTime() - Date.now();
  const days = Math.ceil(ms / 86_400_000);
  const when = ms < 86_400_000
    ? (ms < 3_600_000 ? 'en menos de una hora' : `en ${Math.ceil(ms / 3_600_000)} horas`)
    : days === 1 ? 'mañana' : `en ${days} días`;
  return `el ${dateFmt.format(at)} (${when})`;
}

/** Frase corta con lo que le queda a la cuenta. */
export function quotaShort(q) {
  if (!q) return 'No pudimos revisar tus diseños ahora.';
  if (q.remaining <= 0) return `Sin diseños con IA por ahora. El próximo se recarga ${refillText(q.nextAt)}.`;
  return `Te ${q.remaining === 1 ? 'queda' : 'quedan'} ${q.remaining} de ${q.limit} ${q.limit === 1 ? 'diseño' : 'diseños'} con IA.`;
}
