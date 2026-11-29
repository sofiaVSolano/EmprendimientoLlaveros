/**
 * Personaliza: «Hoja de idea».
 *
 * - Partir de un diseño del catálogo (otros colores / un detalle) o de cero.
 * - Vista previa con IA (si el servidor tiene clave): imagen de referencia
 *   creada a partir de la idea y de las fotos reales de los llaveros.
 * - Envío por WhatsApp con la idea, el diseño base y la imagen.
 */
import { $, $$, h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { productImg } from '../lib/images.js';
import { openWhatsapp } from '../lib/open-whatsapp.js';
import { toast } from './toast.js';
import { refillText } from '../lib/quota.js';

// Opciones de color para que el cliente describa su idea (no son inventario).
const COLORS = [
  ['Rosado', '#FF8FCB'], ['Fucsia', '#FF3D9A'], ['Rojo', '#F2293A'], ['Naranja', '#FF7A1A'],
  ['Amarillo', '#FFE14D'], ['Verde neón', '#5BEA2B'], ['Azul cielo', '#8FD8FF'], ['Azul', '#2F5BFF'],
  ['Morado', '#7B3DFF'], ['Café', '#8A5A3B'], ['Blanco', '#FFFFFF'], ['Negro', '#1A1A1A'],
];

const LOADING_STEPS = [
  'Leyendo tu idea…',
  'Enrollando limpiapipas…',
  'Pegando los ojitos…',
  'Dándole forma vuelta por vuelta…',
  'Poniéndole el aro…',
  'Tomándole la foto…',
  'Últimos detalles…',
];
// Cada vuelta de la animación (6 s) cambia el texto y el color del limpiapipas.
const STEP_MS = 6000;
const COIL_COLORS = ['tx-fucsia', 'tx-rana', 'tx-uva', 'tx-pollito', 'tx-hielo', 'tx-algodon'];
// La barra avanza rápido al principio y se frena: nunca llega al 100 % antes de tiempo.
const EXPECTED_MS = 45_000;


// Lo escrito en la hoja de idea se guarda al salir a Google o a confirmar el
// correo, para recuperarlo al volver y generar el diseño de una vez.
const DRAFT_KEY = 'llaveros:idea-pendiente';
const DRAFT_MAX_AGE = 2 * 60 * 60 * 1000;

const FIELD_NAMES = { idea: 'idea', cantidad: 'quantity', fecha: 'deadline', nombre: 'name', ciudad: 'city' };

export function initCustomOrder({
  products = [], aiPreview = false, previewLinked = false,
  aiLimit = 2, aiDays = 7, aiOutOfCredits = false, aiNotifyUrl = '', account,
} = {}) {
  const form = $('[data-custom-form]');
  if (!form) return { selectBase() {} };
  const errorEl = $('[data-form-error]', form);
  const idea = form.elements.namedItem('idea');
  const ideaLabel = $('[data-idea-label]', form);
  const counter = $('[data-idea-count]', form);
  const submit = form.querySelector('[type="submit"]');
  let previewId = '';

  // ── Colores ───────────────────────────────────────────────────────────
  $('[data-swatches]', form).replaceChildren(
    ...COLORS.map(([name, hex], i) =>
      h('span', { class: 'swatch' },
        h('input', { type: 'checkbox', id: `color-${i}`, name: 'colors', value: name }),
        h('label', { for: `color-${i}`, style: { '--c': hex } }, name)),
    ),
  );

  // ── Diseño base ───────────────────────────────────────────────────────
  const baseOptions = [{ id: '', name: 'Algo nuevo' }, ...products];
  $('[data-bases]', form).replaceChildren(
    ...baseOptions.map((p, i) =>
      h('span', { class: 'base' },
        h('input', { type: 'radio', id: `base-${i}`, name: 'base', value: p.id, checked: i === 0 }),
        h('label', { for: `base-${i}`, style: p.theme ? { '--main': p.theme.main } : undefined },
          p.images ? productImg(p.images[0], { sizes: '56px', alt: '' }) : h('span', { class: 'base__new', 'aria-hidden': 'true' }, '✨'),
          h('span', {}, p.name))),
    ),
  );

  function updateIdeaPrompt() {
    const base = products.find((p) => p.id === currentBase());
    ideaLabel.firstChild.textContent = base ? `¿Qué le cambiamos al ${base.name}? ` : '¿Qué quieres crear? ';
    idea.placeholder = base
      ? 'Ej: lo quiero en rosado y lila, con un lazo azul…'
      : 'Ej: un gatito naranja con manchas blancas y un lazo rosado…';
  }
  const currentBase = () => form.elements.namedItem('base')?.value ?? '';
  form.addEventListener('change', (e) => { if (e.target.name === 'base') updateIdeaPrompt(); });

  idea.addEventListener('input', () => {
    counter.textContent = String(idea.value.length);
    idea.removeAttribute('aria-invalid');
  });

  // ── Errores ───────────────────────────────────────────────────────────
  function showError(message, fieldName) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    const input = fieldName && form.elements.namedItem(fieldName);
    if (input instanceof HTMLElement) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  }
  function clearErrors() {
    errorEl.hidden = true;
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  }

  function readForm() {
    const data = new FormData(form);
    return {
      idea: String(data.get('idea') ?? '').trim(),
      colors: data.getAll('colors').map(String),
      quantity: Number(data.get('quantity') || 1),
      deadline: String(data.get('deadline') ?? '').trim(),
      name: String(data.get('name') ?? '').trim(),
      city: String(data.get('city') ?? '').trim(),
      baseProductId: currentBase(),
    };
  }

  // ── Vista previa con IA ───────────────────────────────────────────────
  if (aiPreview) initAi();

  function initAi() {
    const box = $('[data-ai]', form);
    const genBtn = $('[data-ai-generate]', box);
    const loading = $('[data-ai-loading]', box);
    const loadingText = $('[data-ai-loading-text]', box);
    const result = $('[data-ai-result]', box);
    const image = $('[data-ai-image]', box);
    const download = $('[data-ai-download]', box);
    const share = $('[data-ai-share]', box);
    const tip = $('[data-ai-tip]', form);
    const hint = $('.ai__hint', box);
    const quota = $('[data-ai-quota]', box);
    const progress = $('[data-ai-progress]', box);
    const timeText = $('[data-ai-time]', box);
    const coil = $('[data-ai-coil]', box);
    const outBox = $('[data-ai-out]', box);
    const notify = $('[data-ai-notify]', box);
    const thanks = $('[data-ai-thanks]', box);
    const again = $('[data-ai-again]', box);
    const who = $('[data-ai-who]', box);
    const whoEmail = $('[data-ai-email]', box);
    box.hidden = false;
    let file = null;
    let busy = false;
    let hasResult = false;
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

    // ── Diseños que le quedan a la cuenta (el servidor lleva la cuenta) ──
    function renderQuota() {
      const user = account?.user;
      const q = account?.quota;
      quota.hidden = false;
      who.hidden = !user;
      if (user) whoEmail.textContent = user.email;
      if (user && !q) {
        quota.textContent = 'No pudimos revisar tus diseños ahora. Intenta de nuevo en un momento.';
        genBtn.disabled = busy;
        box.classList.remove('is-spent');
        return;
      }
      if (!user) {
        quota.textContent = `Entra o crea tu cuenta gratis: ${plural(aiLimit, 'diseño', 'diseños')} con IA que se recargan cada ${plural(aiDays, 'día', 'días')}.`;
        genBtn.disabled = busy;
        again.disabled = busy;
        again.hidden = false;
        genBtn.textContent = hasResult ? '✨ Generar otra versión' : '✨ Ver cómo podría quedar';
        box.classList.remove('is-spent');
        return;
      }
      const left = q.remaining;
      const spent = left <= 0;
      quota.textContent = spent
        ? `Ya usaste tus ${plural(q.limit, 'diseño', 'diseños')} con IA. El próximo se recarga ${refillText(q.nextAt)}.`
        : `Te ${left === 1 ? 'queda 1 diseño' : `quedan ${left} diseños`} con IA de ${q.limit}.${left < q.limit && q.nextAt ? ` Se recarga ${refillText(q.nextAt)}.` : ''}`;
      genBtn.disabled = spent || busy;
      again.disabled = spent || busy;
      again.hidden = spent;
      genBtn.textContent = spent ? '✨ Diseños con IA agotados por ahora' : hasResult ? '✨ Generar otra versión' : '✨ Ver cómo podría quedar';
      box.classList.toggle('is-spent', spent);
    }
    account?.onChange(renderQuota);

    // ── Guardar la idea al salir (Google / confirmar correo) y retomarla al volver ──
    function saveDraft() {
      const data = readForm();
      if (data.idea.length < 8) return;
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ idea: data.idea, colors: data.colors, base: data.baseProductId, at: Date.now() }));
      } catch { /* modo privado */ }
    }
    function takeDraft() {
      let draft = null;
      try {
        draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
        localStorage.removeItem(DRAFT_KEY);
      } catch { /* nada guardado */ }
      return draft;
    }
    function restoreDraft() {
      const draft = takeDraft();
      if (!draft || Date.now() - draft.at > DRAFT_MAX_AGE || typeof draft.idea !== 'string') return false;
      const radio = $$('input[name="base"]', form).find((r) => r.value === (draft.base ?? ''));
      if (radio) { radio.checked = true; updateIdeaPrompt(); }
      idea.value = draft.idea.slice(0, 800);
      counter.textContent = String(idea.value.length);
      const chosen = new Set(Array.isArray(draft.colors) ? draft.colors : []);
      $$('input[name="colors"]', form).forEach((c) => { c.checked = chosen.has(c.value); });
      return true;
    }
    account?.onLeave(saveDraft);
    account?.onReturn(() => {
      if (restoreDraft()) generate();
      else idea.focus();
    });
    $('[data-ai-logout]', box).addEventListener('click', async () => {
      await account.logout();
      toast('Saliste de tu cuenta. ¡Vuelve pronto! ✿');
    });

    // ── La IA se quedó sin saldo: avisarle al dueño ──
    if (aiNotifyUrl) notify.href = aiNotifyUrl;
    else notify.hidden = true;
    notify.addEventListener('click', () => {
      thanks.hidden = false;
      notify.textContent = '📣 Avisar otra vez';
    });
    function showOutOfCredits() {
      outBox.hidden = false;
      genBtn.hidden = true;
      hint.hidden = true;
      again.hidden = true;
    }

    // ── Escena de carga ──
    function startLoading() {
      const started = performance.now();
      let step = 0;
      loading.hidden = false;
      loading.classList.remove('is-done');
      loadingText.textContent = LOADING_STEPS[0];
      progress.style.transform = 'scaleX(0)';
      coil.setAttribute('class', `ai__coil pipe-svg ${COIL_COLORS[0]}`);
      loading.scrollIntoView({ behavior: 'smooth', block: 'center' });

      const stepTimer = setInterval(() => {
        step = Math.min(step + 1, LOADING_STEPS.length - 1);
        loadingText.classList.remove('is-in');
        void loadingText.offsetWidth; // reinicia la animación de entrada del texto
        loadingText.textContent = LOADING_STEPS[step];
        loadingText.classList.add('is-in');
        coil.setAttribute('class', `ai__coil pipe-svg ${COIL_COLORS[step % COIL_COLORS.length]}`);
      }, STEP_MS);

      const tickTimer = setInterval(() => {
        const ms = performance.now() - started;
        const pct = Math.min(0.94, 1 - Math.exp(-ms / (EXPECTED_MS * 0.55)));
        progress.style.transform = `scaleX(${pct.toFixed(3)})`;
        const s = Math.round(ms / 1000);
        timeText.textContent = s < 50
          ? `Llevamos ${s} s · suele tardar entre 30 y 60 segundos. ¡No cierres la página!`
          : `Llevamos ${s} s · ya casi, la IA está terminando tu llavero…`;
      }, 250);

      return function stopLoading(ok) {
        clearInterval(stepTimer);
        clearInterval(tickTimer);
        if (!ok) { loading.hidden = true; return Promise.resolve(); }
        // Final feliz: la barra se llena y la escena hace un "¡listo!" antes de mostrar la imagen.
        progress.style.transform = 'scaleX(1)';
        loadingText.textContent = '¡Listo! ✨';
        loading.classList.add('is-done');
        return new Promise((r) => setTimeout(() => { loading.hidden = true; r(); }, 650));
      };
    }

    async function generate() {
      if (busy) return;
      clearErrors();
      const data = readForm();
      if (data.idea.length < 8) {
        showError('Primero cuéntanos tu idea (mínimo 8 caracteres).', 'idea');
        return;
      }
      // Sin cuenta: primero entra (con Pompi) y luego se genera de una vez.
      if (!account?.user) {
        const entered = await account?.open();
        if (!entered) return;
        if (account.quota?.remaining <= 0) {
          renderQuota();
          showError(`Ya usaste tus diseños con IA. El próximo se recarga ${refillText(account.quota.nextAt)}.`);
          return;
        }
        toast(`¡Listo! Te ${account.quota.remaining === 1 ? 'queda 1 diseño' : `quedan ${account.quota.remaining} diseños`} con IA ✨`);
      }
      busy = true;
      genBtn.disabled = true;
      genBtn.classList.add('is-busy');
      $$('button', result).forEach((b) => (b.disabled = true));
      const hadResult = !result.hidden;
      result.hidden = true;
      const stopLoading = startLoading();
      let retry = false;
      try {
        const preview = await api.createPreview({ idea: data.idea, colors: data.colors, baseProductId: data.baseProductId });
        // Precarga la imagen para que aparezca completa, no a pedazos.
        await new Promise((r) => { const pre = new Image(); pre.onload = pre.onerror = r; pre.src = preview.url; });
        await stopLoading(true);
        previewId = preview.id;
        image.src = preview.url;
        download.href = preview.url;
        download.download = `mi-llavero-referencia.${preview.url.split('.').pop()}`;
        result.hidden = false;
        tip.hidden = previewLinked;
        hasResult = true;
        if (preview.ai) account.setQuota(preview.ai);
        prepareShare(preview.url);
        result.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (error) {
        await stopLoading(false);
        result.hidden = !hadResult;
        if (error.code === 'sin_saldo') {
          showOutOfCredits();
        } else if (error.code === 'limite_cuenta') {
          if (error.data.quota) account.setQuota(error.data.quota);
          showError(`${error.message} El próximo se recarga ${refillText(error.data.quota?.nextAt)}. Mientras tanto, cuéntanos tu idea por WhatsApp.`);
        } else if (error.code === 'requiere_cuenta') {
          // La sesión venció: se vuelve a entrar y se intenta otra vez.
          account.forget();
          retry = true;
        } else {
          showError(error.message, FIELD_NAMES[error.field]);
        }
      } finally {
        busy = false;
        genBtn.classList.remove('is-busy');
        $$('button', result).forEach((b) => (b.disabled = false));
        renderQuota();
      }
      if (retry) generate();
    }

    if (aiOutOfCredits) showOutOfCredits();
    renderQuota();

    // Modo de prueba (solo en tu computador): /personaliza?demo=carga  o  ?demo=sin-saldo
    const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
    const demo = isLocal ? new URLSearchParams(location.search).get('demo') : null;
    if (demo === 'sin-saldo') showOutOfCredits();
    if (demo === 'carga') {
      const stop = startLoading();
      setTimeout(() => stop(true), 20_000);
    }

    // Compartir la imagen directo (p. ej. a WhatsApp) en celulares que lo permiten.
    async function prepareShare(url) {
      share.hidden = true;
      file = null;
      if (!navigator.canShare) return;
      try {
        const blob = await (await fetch(url)).blob();
        const candidate = new File([blob], `mi-llavero-referencia.${url.split('.').pop()}`, { type: blob.type });
        if (navigator.canShare({ files: [candidate] })) {
          file = candidate;
          share.hidden = false;
        }
      } catch { /* sin compartir: queda «Descargar» */ }
    }
    share.addEventListener('click', async () => {
      if (!file) return;
      try { await navigator.share({ files: [file], text: 'Mi idea de llavero' }); } catch { /* cancelado */ }
    });

    genBtn.addEventListener('click', generate);
    $('[data-ai-again]', box).addEventListener('click', generate);
  }

  // ── Envío por WhatsApp ────────────────────────────────────────────────
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();
    const payload = { ...readForm(), previewId };
    if (payload.idea.length < 8) {
      showError('Cuéntanos un poquito más de tu idea (mínimo 8 caracteres).', 'idea');
      return;
    }
    if (!Number.isInteger(payload.quantity) || payload.quantity < 1 || payload.quantity > 200) {
      showError('La cantidad debe ser un número entre 1 y 200.', 'quantity');
      return;
    }
    submit.disabled = true;
    try {
      await openWhatsapp(async () => (await api.createCustomOrder(payload)).url);
      toast('¡Tu idea va en camino a WhatsApp! ✨');
    } catch (error) {
      showError(error.message, FIELD_NAMES[error.field]);
    } finally {
      submit.disabled = false;
    }
  });

  return {
    /** Preselecciona un diseño base (p. ej. desde /personaliza?base=pinguino). */
    selectBase(id) {
      const radio = $$('input[name="base"]', form).find((r) => r.value === (id ?? ''));
      if (radio && !radio.checked) {
        radio.checked = true;
        updateIdeaPrompt();
      }
    },
  };
}
