/**
 * Cuenta para diseñar con IA, con Pompi.
 *
 * Pompi es un llavero de pompón que cuelga de un aro y reacciona a lo que
 * haces en el formulario:
 *   - en reposo sus ojos siguen el cursor y parpadea;
 *   - mientras escribes el correo, mira la letra que vas escribiendo; la
 *     arroba lo hace saltar y, con el correo completo, celebra;
 *   - con la contraseña oculta cierra los ojos y mira a otro lado; si la
 *     muestras, se tapa los ojos con los brazos de limpiapipas;
 *   - cada letra de la contraseña nueva es una vuelta del medidor;
 *   - si algo sale mal se pone triste; al entrar, lanza pompones.
 *
 * Las cuentas viven en Supabase (a través del backend): crear cuenta envía
 * un correo de confirmación; también se puede entrar con Google. Al volver
 * desde el correo o desde Google, la página trae la sesión en el fragmento
 * (#access_token=…): readAuthReturn() la toma y la borra de la barra.
 *
 * La sesión vive en cookies HttpOnly: aquí solo se guarda en memoria quién
 * entró y cuántos diseños le quedan.
 */
import { $, $$, h, prefersReducedMotion } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { pipeLayers } from '../lib/pipe.js';

const POM_COLORS = ['#FF3D9A', '#FFE14D', '#5BEA2B', '#8FD8FF', '#7B3DFF', '#FF7A1A', '#FF8FCB'];
const PASSWORD_MIN = 8;
const STRONG = 14;
const RESEND_WAIT_S = 60;
const HAD_ACCOUNT_KEY = 'llaveros:tuvo-cuenta';
const isEmail = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t.trim());
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

const TEXT = {
  register: { title: '¡Hagamos tu cuenta!', submit: 'Crear mi cuenta ✨', hello: '¡Hola! Soy Pompi. ¿Diseñamos tu llavero?' },
  login: { title: '¡Qué bueno verte!', submit: 'Entrar ✨', hello: '¡Te recuerdo! Escribe tu correo.' },
  forgot: { title: '¿Se te olvidó?', submit: 'Enviarme el enlace ✉️', hello: 'A mí también me pasa. Te ayudo.' },
  reset: { title: 'Tu contraseña nueva', submit: 'Guardar y entrar ✨', hello: '¡Una contraseña nueva! No miro, prometido.' },
};

const RETURN_ERRORS = {
  otp_expired: 'Ese enlace ya venció o ya se usó. Entra con tu correo y contraseña, o pide uno nuevo.',
  access_denied: 'No se completó la entrada. Puedes intentarlo otra vez o usar tu correo.',
};

/**
 * Lee (y borra de la barra de direcciones) lo que traen los enlaces de
 * Supabase al volver: la sesión o un error. Llamar lo antes posible.
 */
export function readAuthReturn() {
  const raw = location.hash.slice(1);
  if (!/(^|&)(access_token|error|error_code)=/.test(raw)) return null;
  const p = new URLSearchParams(raw);
  history.replaceState(history.state, '', location.pathname + location.search);
  if (p.get('access_token')) {
    return { tokens: { access_token: p.get('access_token'), refresh_token: p.get('refresh_token') ?? '' }, type: p.get('type') || 'google' };
  }
  return { error: p.get('error_code') || p.get('error') || '', description: p.get('error_description') ?? '' };
}

/** Espiral de limpiapipas que forma el cuerpo de Pompi. */
function spiralPath(cx, cy, turns = 3.4, r0 = 6, r1 = 70, steps = 160) {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2 - Math.PI / 2;
    const r = r0 + (r1 - r0) * t;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)} `;
  }
  return d.trim();
}

/** Dónde está el cursor de texto en un campo (para que Pompi mire ahí). */
const measureCtx = document.createElement('canvas').getContext('2d');
function caretPoint(input) {
  const r = input.getBoundingClientRect();
  const cs = getComputedStyle(input);
  measureCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const pad = parseFloat(cs.paddingLeft) || 0;
  const w = measureCtx.measureText(input.value.slice(0, input.selectionStart ?? input.value.length)).width;
  return { x: r.left + Math.min(pad + w, r.width - pad), y: r.top + r.height / 2 };
}

export function initAccount({ limit = 2, days = 7, google = false } = {}) {
  const dialog = $('[data-auth]');
  const listeners = new Set();
  const leaveListeners = new Set();
  const returnListeners = new Set();
  let state = { user: null, ai: null };
  const emit = () => listeners.forEach((fn) => fn(state));

  const account = {
    get user() { return state.user; },
    get quota() { return state.ai; },
    onChange(fn) { listeners.add(fn); },
    /** Antes de salir de la página (Google, o a confirmar el correo): guardar lo escrito. */
    onLeave(fn) { leaveListeners.add(fn); },
    /** Al volver con la sesión lista (desde el correo o Google). */
    onReturn(fn) { returnListeners.add(fn); },
    setQuota(ai) { state = { ...state, ai }; emit(); },
    /** La sesión venció en el servidor. */
    forget() { state = { user: null, ai: null }; emit(); },
    async refresh() {
      try { state = await api.me(); } catch { state = { user: null, ai: null }; }
      emit();
      return state;
    },
    async logout() {
      try { await api.logout(); } catch { /* igual se olvida aquí */ }
      account.forget();
    },
    /** Abre el formulario. Resuelve true si la persona entró. */
    open: () => Promise.resolve(false),
    /** Atiende lo que trajo readAuthReturn(). */
    handleReturn: async () => {},
  };
  if (!dialog) return account;

  // ── Piezas ───────────────────────────────────────────────────────────
  const $d = (sel) => $(sel, dialog);
  const form = $d('[data-auth-form]');
  const email = form.elements.namedItem('email');
  const password = form.elements.namedItem('password');
  const peek = $d('[data-auth-peek]');
  const submit = $d('[data-auth-submit]');
  const errorEl = $d('[data-auth-error]');
  const tabs = $d('[data-auth-tabs]');
  const title = $d('[data-auth-title]');
  const lead = $d('[data-auth-lead]');
  const fine = $d('[data-auth-fine]');
  const social = $d('[data-auth-social]');
  const googleBtn = $d('[data-auth-google]');
  const emailField = $d('[data-auth-email-field]');
  const passField = $d('[data-auth-pass-field]');
  const passLabel = $d('[data-auth-pass-label]');
  const resendInline = $d('[data-auth-resend-inline]');
  const gotoForgot = $d('[data-auth-goto="forgot"]');
  const gotoLogin = $d('[data-auth-goto="login"]');
  const main = $d('[data-auth-main]');
  const sent = $d('[data-auth-sent]');
  const sentText = $d('[data-auth-sent-text]');
  const sentError = $d('[data-auth-sent-error]');
  const sentPrimary = $d('[data-auth-sent-primary]');
  const resendBtn = $d('[data-auth-resend]');
  const tip = $d('[data-auth-tip]');
  const meter = $d('[data-auth-meter]');
  const meterPipe = $d('[data-auth-meter-pipe]');
  const meterDraw = $d('[data-auth-meter-draw]');
  const meterText = $d('[data-auth-meter-text]');
  const buddy = $d('[data-buddy]');
  const swing = $d('[data-buddy-swing]');
  const body = $d('[data-buddy-body]');
  const eyes = $d('[data-buddy-eyes]');
  const say = $d('[data-buddy-say]');
  const scene = $d('.auth__scene');
  const reduced = prefersReducedMotion();

  $d('[data-buddy-ball]').append(pipeLayers(spiralPath(100, 100), 13));

  let mode = 'register';
  let view = 'main';
  let busy = false;
  let resolveOpen = null;
  let pending = null;
  let lastEmail = '';

  // ── Pompi ────────────────────────────────────────────────────────────
  let moodTimer = 0;
  function mood(name, line, { hold = 0 } = {}) {
    clearTimeout(moodTimer);
    buddy.dataset.mood = name;
    if (line && say.textContent !== line) {
      say.textContent = line;
      say.classList.remove('is-in');
      void say.offsetWidth; // reinicia la animación del globo
      say.classList.add('is-in');
    }
    if (hold) moodTimer = setTimeout(rest, hold);
  }
  function rest() {
    if (view === 'main') mood('idle', TEXT[mode].hello);
    else mood('happy');
    look(null);
  }

  /** Mira hacia un punto de la pantalla (o al frente con null). */
  function look(point, strength = 1) {
    if (!point) {
      buddy.style.setProperty('--lx', '0');
      buddy.style.setProperty('--ly', '0');
      return;
    }
    const r = eyes.getBoundingClientRect();
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    buddy.style.setProperty('--lx', clamp(((point.x - (r.left + r.width / 2)) / 260) * strength).toFixed(3));
    buddy.style.setProperty('--ly', clamp(((point.y - (r.top + r.height / 2)) / 220) * strength).toFixed(3));
  }

  const animate = (el, frames, opts) => (reduced ? null : el.animate(frames, opts));
  /** Saltito colgado de la cadena (fuerte) o un meneo (suave). */
  function bounce(strong) {
    animate(body, strong
      ? [
          { transform: 'translateY(0) scale(1, 1)' },
          { transform: 'translateY(6px) scale(1.07, .93)', offset: 0.15 },
          { transform: 'translateY(-34px) scale(.95, 1.06)', offset: 0.45 },
          { transform: 'translateY(4px) scale(1.04, .96)', offset: 0.78 },
          { transform: 'translateY(0) scale(1, 1)' },
        ]
      : [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3deg) translateY(3px)' }, { transform: 'rotate(2deg)' }, { transform: 'rotate(0deg)' }],
    { duration: strong ? 820 : 260, easing: 'cubic-bezier(.3,.7,.4,1)' });
  }
  /** Un empujoncito al llavero entero: se columpia del aro. */
  function nudge(force = 6) {
    const dir = Math.random() > 0.5 ? 1 : -1;
    animate(swing, [
      { transform: 'rotate(0deg)' },
      { transform: `rotate(${force * dir}deg)` },
      { transform: `rotate(${-force * 0.6 * dir}deg)` },
      { transform: `rotate(${force * 0.3 * dir}deg)` },
      { transform: 'rotate(0deg)' },
    ], { duration: 1100, easing: 'ease-out' });
  }
  function shake() {
    animate(body, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-10px) rotate(-4deg)' }, { transform: 'translateX(9px) rotate(3deg)' },
      { transform: 'translateX(-6px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' },
    ], { duration: 520, easing: 'ease-out' });
  }

  /** Pompones de celebración que salen de Pompi. */
  function confetti() {
    if (reduced) return;
    const box = scene.getBoundingClientRect();
    const from = body.getBoundingClientRect();
    const cx = from.left + from.width / 2 - box.left;
    const cy = from.top + from.height / 2 - box.top;
    for (let i = 0; i < 18; i++) {
      const size = 10 + Math.random() * 16;
      const a = Math.random() * Math.PI * 2;
      const dist = 90 + Math.random() * 170;
      const pom = h('i', { class: 'auth__pom', style: { '--s': `${size.toFixed(0)}px`, '--c': POM_COLORS[i % POM_COLORS.length], left: `${cx}px`, top: `${cy}px` } });
      scene.append(pom);
      pom.animate([
        { transform: 'translate(-50%, -50%) scale(.2)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist - 40}px)) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * dist * 1.1}px), calc(-50% + ${Math.sin(a) * dist + 120}px)) scale(.8)`, opacity: 0 },
      ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.8,.4,1)' }).finished.then(() => pom.remove(), () => pom.remove());
    }
  }

  // Parpadeo de vez en cuando (solo con los ojos abiertos).
  let blinkTimer = 0;
  function scheduleBlink() {
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(() => {
      if (dialog.open && ['idle', 'curious', 'happy'].includes(buddy.dataset.mood)) {
        buddy.classList.add('is-blink');
        setTimeout(() => buddy.classList.remove('is-blink'), 150);
      }
      if (dialog.open) scheduleBlink();
    }, 2200 + Math.random() * 2600);
  }

  // En reposo, los ojos siguen el cursor.
  dialog.addEventListener('pointermove', (e) => {
    if (buddy.dataset.mood === 'idle' || buddy.dataset.mood === 'happy') look({ x: e.clientX, y: e.clientY }, 0.8);
  });

  // ── Correo ───────────────────────────────────────────────────────────
  function onEmail(typed) {
    const value = email.value;
    look(caretPoint(email), 1.4);
    const before = lastEmail;
    lastEmail = value;
    if (isEmail(value) && !isEmail(before)) {
      mood('happy', mode === 'forgot' ? '¡Ese es! Te escribo ahí.' : '¡Listo! Ya sé cómo reconocerte.');
      bounce(true);
    } else if (value.includes('@') && !before.includes('@')) {
      mood('curious', '¡Una arroba! Vamos por buen camino.');
      bounce(true);
    } else if (isEmail(value)) {
      mood('happy', mode === 'forgot' ? '¡Ese es! Te escribo ahí.' : '¡Listo! Ya sé cómo reconocerte.');
    } else {
      // Con el campo vacío se queda el saludo de la pestaña («¡Te recuerdo!…» al entrar).
      mood('curious', value ? 'Mmm… te sigo, letra por letra.' : mode === 'register' ? '¿Cuál es tu correo?' : TEXT[mode].hello);
      if (typed) { bounce(false); nudge(3); }
    }
  }
  email.addEventListener('focus', () => onEmail(false));
  email.addEventListener('input', () => { clearError(); onEmail(true); });
  email.addEventListener('keyup', () => look(caretPoint(email), 1.4)); // flechas: mira donde está el cursor
  email.addEventListener('blur', () => setTimeout(() => { if (!form.contains(document.activeElement)) rest(); }, 0));

  // ── Contraseña ───────────────────────────────────────────────────────
  const visible = () => password.type === 'text';
  function onPassword(typed) {
    if (visible()) {
      mood('cover', '¡No miro, no miro! Me tapo los ojos.');
      look(null);
    } else {
      mood('shy', 'Tranqui, no estoy mirando.');
      look({ x: -9999, y: -3000 });
    }
    if (typed) { bounce(false); nudge(2.5); }
    renderMeter(typed);
  }
  password.addEventListener('focus', () => onPassword(false));
  password.addEventListener('input', () => { clearError(); onPassword(true); });
  password.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement !== peek && !form.contains(document.activeElement)) rest();
  }, 0));

  peek.addEventListener('click', () => {
    const show = !visible();
    password.type = show ? 'text' : 'password';
    peek.setAttribute('aria-pressed', String(show));
    peek.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
    onPassword(false);
    if (show) bounce(true);
  });

  // Medidor: cada letra es una vuelta de limpiapipas.
  let wasStrongEnough = false;
  function renderMeter(typed) {
    const n = password.value.length;
    const ok = n >= PASSWORD_MIN;
    meterDraw.style.strokeDashoffset = String(1 - Math.min(n / STRONG, 1));
    meterPipe.setAttribute('class', `pipe-svg ${n >= STRONG ? 'tx-rana' : ok ? 'tx-pollito' : 'tx-fucsia'}`);
    meterText.textContent = !n
      ? `Mínimo ${PASSWORD_MIN} letras: cada una es una vuelta`
      : !ok
        ? `Faltan ${plural(PASSWORD_MIN - n, 'vuelta', 'vueltas')}`
        : n >= STRONG ? '¡Súper bien enrollada! ✿' : '¡Bien enrollada! Una más larga es aún mejor';
    meter.classList.toggle('is-ok', ok);
    if (typed && (mode === 'register' || mode === 'reset') && ok && !wasStrongEnough) {
      mood(visible() ? 'cover' : 'shy', '¡Esa contraseña quedó bien enrollada!');
      bounce(true);
    }
    wasStrongEnough = ok;
  }

  // ── Modos: crear cuenta · entrar · olvidé · contraseña nueva ─────────
  function quotaLead() {
    lead.replaceChildren(
      'Con tu cuenta tienes ', h('b', {}, `${plural(limit, 'diseño', 'diseños')} con IA`),
      ', y cada uno se recarga ', h('b', {}, plural(days, 'día', 'días')), ' después de usarlo. Es gratis.',
    );
  }
  function setMode(next, { focus = false } = {}) {
    mode = next;
    view = 'main';
    main.hidden = false;
    sent.hidden = true;
    lead.hidden = false;
    const entry = next === 'register' || next === 'login';
    tabs.hidden = !entry;
    tabs.dataset.mode = next;
    for (const b of $$('[data-auth-mode]', tabs)) b.setAttribute('aria-pressed', String(b.dataset.authMode === next));
    social.hidden = !(google && entry);
    emailField.hidden = next === 'reset';
    passField.hidden = next === 'forgot';
    passLabel.textContent = next === 'reset' ? 'Contraseña nueva' : 'Contraseña';
    const newPassword = next === 'register' || next === 'reset';
    password.autocomplete = newPassword ? 'new-password' : 'current-password';
    meter.hidden = !newPassword;
    if (newPassword) password.setAttribute('aria-describedby', 'auth-meter-text');
    else password.removeAttribute('aria-describedby');
    fine.hidden = next !== 'register';
    gotoForgot.hidden = next !== 'login';
    gotoLogin.hidden = next !== 'forgot';
    resendInline.hidden = true;
    title.textContent = TEXT[next].title;
    submit.textContent = TEXT[next].submit;
    if (entry) quotaLead();
    else lead.textContent = next === 'forgot'
      ? 'Escribe tu correo y te enviamos un enlace para crear una contraseña nueva.'
      : 'Escoge una que recuerdes. Al guardarla, entras de una vez.';
    clearError();
    rest();
    if (focus) (next === 'reset' ? password : !email.value || next === 'forgot' ? email : password).focus();
  }
  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-auth-mode]');
    if (b && b.dataset.authMode !== mode) { setMode(b.dataset.authMode, { focus: true }); nudge(8); }
  });
  gotoForgot.addEventListener('click', () => { setMode('forgot', { focus: true }); nudge(6); });
  gotoLogin.addEventListener('click', () => { setMode('login', { focus: true }); nudge(6); });

  // ── Revisa tu correo / bienvenida ────────────────────────────────────
  let sentKind = '';
  let sentEmail = '';
  let cooldown = 0;
  function startCooldown() {
    let left = RESEND_WAIT_S;
    clearInterval(cooldown);
    const tick = () => {
      resendBtn.disabled = left > 0;
      resendBtn.textContent = left > 0 ? `Reenviar en ${left} s` : 'Reenviar el correo';
      if (left-- <= 0) clearInterval(cooldown);
    };
    tick();
    cooldown = setInterval(tick, 1000);
  }
  function showSent(kind, address = '') {
    view = 'sent';
    sentKind = kind;
    sentEmail = address;
    main.hidden = true;
    sent.hidden = false;
    lead.hidden = true;
    sentError.hidden = true;
    sent.dataset.kind = kind;
    const welcome = kind === 'welcome' || kind === 'google';
    tip.hidden = welcome;
    resendBtn.hidden = welcome;
    if (kind === 'confirm') {
      title.textContent = '¡Revisa tu correo!';
      sentText.replaceChildren('Te enviamos un enlace a ', h('b', {}, address), '. Tócalo para activar tu cuenta: vuelves aquí y sigues diseñando.');
      sentPrimary.textContent = 'Ya lo confirmé: entrar';
      mood('happy', '¡Te escribí! Mira tu correo ✉️');
      startCooldown();
    } else if (kind === 'recovery') {
      title.textContent = '¡Te escribimos!';
      sentText.replaceChildren('Si hay una cuenta con ', h('b', {}, address), ', te llegará un enlace para crear una contraseña nueva.');
      sentPrimary.textContent = 'Volver a entrar';
      mood('happy', '¡Enlace en camino! ✉️');
      startCooldown();
    } else {
      const left = state.ai?.remaining ?? limit;
      title.textContent = kind === 'google' ? '¡Entraste!' : '¡Correo confirmado!';
      sentText.replaceChildren('Tienes ', h('b', {}, `${plural(left, 'diseño', 'diseños')} con IA`), ' listos. Cuéntanos tu idea y Pompi te ayuda a imaginarla.');
      sentPrimary.textContent = '¡A crear mi diseño! ✨';
      mood('party', kind === 'google' ? '¡Hola! Qué bueno tenerte aquí ✿' : '¡Bienvenida tu cuenta! ✿');
      confetti();
      bounce(true);
    }
    title.focus({ preventScroll: true });
  }
  sentPrimary.addEventListener('click', () => {
    if (sentKind === 'welcome' || sentKind === 'google') {
      close(true);
      returnListeners.forEach((fn) => fn(state));
      return;
    }
    email.value = sentEmail;
    lastEmail = sentEmail;
    setMode('login', { focus: true });
  });
  resendBtn.addEventListener('click', async () => {
    if (resendBtn.disabled) return;
    resendBtn.disabled = true;
    sentError.hidden = true;
    try {
      await (sentKind === 'recovery' ? api.recover(sentEmail) : api.resend(sentEmail));
      mood('happy', '¡Otro correo en camino! ✉️');
      bounce(true);
      startCooldown();
    } catch (error) {
      sentError.textContent = error.message;
      sentError.hidden = false;
      mood('sad', 'Uy, no pude enviarlo. Espera un momento.', { hold: 2600 });
      resendBtn.disabled = false;
    }
  });

  // ── Google ───────────────────────────────────────────────────────────
  googleBtn.addEventListener('pointerenter', () => { mood('happy', '¡Con Google es rapidito!'); bounce(false); });
  googleBtn.addEventListener('focus', () => mood('happy', '¡Con Google es rapidito!'));
  googleBtn.addEventListener('click', () => {
    leaveListeners.forEach((fn) => fn());
    mood('go', '¡Voy y vuelvo!');
    bounce(true);
  });

  // ── Errores ──────────────────────────────────────────────────────────
  function showError(message, field) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    const input = field === 'password' ? password : field === 'email' ? email : null;
    if (input && !input.closest('[hidden]')) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
    mood('sad', 'Uy, algo no cuadra. Revisemos juntos.', { hold: 2600 });
    shake();
  }
  function clearError() {
    errorEl.hidden = true;
    email.removeAttribute('aria-invalid');
    password.removeAttribute('aria-invalid');
  }

  resendInline.addEventListener('click', async () => {
    resendInline.disabled = true;
    try {
      await api.resend(email.value.trim());
      showSent('confirm', email.value.trim());
    } catch (error) {
      showError(error.message);
    } finally {
      resendInline.disabled = false;
    }
  });

  // ── Enviar ───────────────────────────────────────────────────────────
  async function success(line) {
    try { localStorage.setItem(HAD_ACCOUNT_KEY, '1'); } catch { /* modo privado */ }
    emit();
    mood('party', line);
    confetti();
    bounce(true);
    await new Promise((r) => setTimeout(r, reduced ? 300 : 1100));
    close(true);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    clearError();
    const address = email.value.trim();
    const pass = password.value;
    if (mode !== 'reset' && !isEmail(address)) return showError('Escribe un correo válido, como tu@correo.com.', 'email');
    if ((mode === 'register' || mode === 'reset') && pass.length < PASSWORD_MIN) {
      return showError(`La contraseña necesita al menos ${PASSWORD_MIN} letras.`, 'password');
    }
    if (mode === 'login' && !pass) return showError('Escribe tu contraseña.', 'password');

    busy = true;
    submit.disabled = true;
    submit.classList.add('is-busy');
    mood('go', mode === 'forgot' ? 'Escribiendo tu correo…' : '¡Allá vamos!');
    look({ x: 0, y: -9999 }, 0.5);
    bounce(true);
    try {
      if (mode === 'register') {
        const result = await api.register({ email: address, password: pass });
        if (result.pending) {
          try { localStorage.setItem(HAD_ACCOUNT_KEY, '1'); } catch { /* modo privado */ }
          leaveListeners.forEach((fn) => fn());
          password.value = '';
          showSent('confirm', result.email);
        } else {
          state = result;
          await success('¡Qué bien que llegaste! ✿');
        }
      } else if (mode === 'login') {
        state = await api.login({ email: address, password: pass });
        await success('¡Hola otra vez! ✿');
      } else if (mode === 'forgot') {
        await api.recover(address);
        showSent('recovery', address);
      } else {
        state = await api.setPassword(pass);
        password.value = '';
        await success('¡Contraseña nueva lista! ✿');
      }
    } catch (error) {
      if (error.code === 'correo_existe') {
        // Ya tiene cuenta: pasa a «Entrar» con el correo puesto.
        setMode('login');
        password.value = '';
        showError(error.message);
        password.focus();
      } else if (error.code === 'correo_sin_confirmar') {
        showError(error.message);
        resendInline.hidden = false;
      } else if (error.code === 'enlace_vencido' && mode === 'reset') {
        setMode('forgot');
        showError('Ese enlace ya venció. Pide uno nuevo con tu correo.', 'email');
      } else {
        showError(error.message, error.field);
      }
    } finally {
      busy = false;
      submit.disabled = false;
      submit.classList.remove('is-busy');
    }
  });

  // ── Abrir y cerrar ───────────────────────────────────────────────────
  function close(ok) {
    if (dialog.open) dialog.close();
    resolveOpen?.(ok);
    resolveOpen = null;
  }
  dialog.addEventListener('close', () => {
    clearTimeout(blinkTimer);
    clearInterval(cooldown);
    resolveOpen?.(false);
    resolveOpen = null;
  });
  $d('[data-auth-close]').addEventListener('click', () => close(false));
  // Clic en el fondo (fuera de la ventana) cierra.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(false); });

  function show(startMode) {
    password.value = '';
    password.type = 'password';
    peek.setAttribute('aria-pressed', 'false');
    wasStrongEnough = false;
    renderMeter(false);
    setMode(startMode);
    if (!dialog.open) {
      dialog.showModal();
      nudge(10);
    }
    email.blur();
    scheduleBlink();
    pending = new Promise((r) => { resolveOpen = r; });
    return pending;
  }

  account.open = ({ mode: startMode } = {}) => {
    if (state.user) return Promise.resolve(true);
    if (dialog.open && pending) return pending;
    let hadAccount = false;
    try { hadAccount = localStorage.getItem(HAD_ACCOUNT_KEY) === '1'; } catch { /* nada */ }
    const opening = show(startMode ?? (hadAccount ? 'login' : 'register'));
    recheckGoogle();
    return opening;
  };

  /** Si al cargar la página no se pudo confirmar Google (p. ej. Supabase tardó), se vuelve a preguntar. */
  let rechecking = false;
  async function recheckGoogle() {
    if (google || rechecking) return;
    rechecking = true;
    try {
      const cfg = await api.getConfig();
      if (cfg.googleLogin) {
        google = true;
        social.hidden = !(view === 'main' && (mode === 'register' || mode === 'login'));
      }
    } catch { /* sin conexión: queda solo el correo */ } finally { rechecking = false; }
  }

  /** Vuelta desde el correo (confirmar / recuperar) o desde Google. */
  account.handleReturn = async (ret) => {
    if (!ret) return;
    if (ret.error) {
      show('login');
      showError(RETURN_ERRORS[ret.error] ?? (ret.description || 'No pudimos completar la entrada. Intenta de nuevo.'));
      return;
    }
    try {
      state = await api.session(ret.tokens);
      try { localStorage.setItem(HAD_ACCOUNT_KEY, '1'); } catch { /* modo privado */ }
      emit();
    } catch (error) {
      show('login');
      showError(error.message);
      return;
    }
    if (ret.type === 'recovery') {
      show('reset');
      password.focus();
      return;
    }
    show('register');
    showSent(ret.type === 'google' ? 'google' : 'welcome');
  };

  return account;
}
