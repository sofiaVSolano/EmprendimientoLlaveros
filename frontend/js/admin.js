/**
 * Panel de la administradora (/admin): compras de materiales y ventas.
 *
 * - Entra con la misma cuenta del sitio (correo + contraseña o Google).
 * - Muestra lo invertido, lo recibido y la ganancia, en total y por llavero.
 * - Registra, corrige y borra compras y ventas (todo pasa por /api/admin).
 */
import { $, $$, h } from './lib/dom.js';
import { formatPrice } from './lib/format.js';

class ApiError extends Error {
  constructor(message, status, code, field) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('No pudimos conectarnos. Revisa tu internet.', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Algo salió mal. Intenta de nuevo.', res.status, data.code, data.field);
  return data;
}

const KINDS = ['compras', 'ventas'];
const state = { productos: [], compras: [], ventas: [], recetas: [], resumen: null, hoy: '', filtro: '', tab: 'compras', editing: { compras: null, ventas: null, recetas: null } };

// ── Utilidades ──────────────────────────────────────────────────────────
const money = (n) => formatPrice(Math.round(Number(n) || 0));
const signedMoney = (n) => (n > 0 ? `+${money(n)}` : n < 0 ? `−${money(-n)}` : money(0));
const dateFmt = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtDate = (iso) => dateFmt.format(new Date(`${iso}T00:00:00Z`)).replace('.', '');
const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(String(v).replace(',', '.')));
const qty = (n) => Number(n).toLocaleString('es-CO', { maximumFractionDigits: 2 });
const productName = (id) => (id ? state.productos.find((p) => p.id === id)?.nombre ?? id : null);
const matchesFilter = (row) => !state.filtro || (row.producto_id ?? 'general') === state.filtro;

let statusTimer;
function status(message) {
  const el = $('[data-status]');
  el.textContent = message;
  el.classList.add('is-on');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
}

function show(which) {
  for (const el of $$('[data-state]')) el.hidden = el.dataset.state !== which;
}

function showError(message) {
  $('[data-error-text]').textContent = message;
  show('error');
}

// ── Sesión ──────────────────────────────────────────────────────────────
/** Al volver de Google, la sesión llega en el fragmento (#access_token=…). */
async function takeAuthReturn() {
  const raw = location.hash.slice(1);
  if (!/(^|&)access_token=/.test(raw)) return;
  const p = new URLSearchParams(raw);
  history.replaceState(null, '', location.pathname);
  try {
    await request('/auth/session', { method: 'POST', body: { access_token: p.get('access_token'), refresh_token: p.get('refresh_token') ?? '' } });
  } catch (err) {
    status(err.message);
  }
}

async function boot() {
  show('loading');
  let me;
  try {
    me = await request('/admin/me');
  } catch (err) {
    return showError(err.message);
  }
  const who = $('[data-who]');
  who.hidden = !me.user;
  if (me.user) $('[data-who-email]').textContent = me.user.email;
  if (!me.user) return show('login');
  if (!me.admin) {
    $('[data-denied-email]').textContent = me.user.email;
    return show('denied');
  }
  await load();
}

async function load() {
  try {
    Object.assign(state, await request('/admin/cuentas'));
  } catch (err) {
    if (err.status === 401 || err.status === 403) return boot();
    return showError(err.message);
  }
  show('panel');
  renderAll();
}

$('[data-login-form]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  const error = $('[data-login-error]', form);
  const button = $('button[type="submit"]', form);
  error.hidden = true;
  button.disabled = true;
  try {
    await request('/auth/login', { method: 'POST', body: { email: form.email.value, password: form.password.value } });
    form.reset();
    await boot();
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

$('[data-logout]').addEventListener('click', async () => {
  await request('/auth/logout', { method: 'POST', body: {} }).catch(() => {});
  $('[data-who]').hidden = true;
  show('login');
});

$('[data-retry]').addEventListener('click', boot);

// ── Resumen ─────────────────────────────────────────────────────────────
function stat(label, value, { tone = '', note = '' } = {}) {
  return h('div', { class: `adm-stat ${tone}` },
    h('span', { class: 'adm-stat__label' }, label),
    h('b', { class: 'adm-stat__value' }, value),
    note ? h('span', { class: 'adm-stat__note' }, note) : null);
}

const toneOf = (n) => (n > 0 ? 'is-up' : n < 0 ? 'is-down' : '');

function renderStats() {
  const all = state.resumen;
  const r = state.filtro ? all.porProducto.find((x) => x.producto === state.filtro) ?? { invertido: 0, recibido: 0, vendidos: 0, ganancia: 0 } : all;
  const margin = r.recibido > 0 ? Math.round((r.ganancia / r.recibido) * 100) : null;
  $('[data-stats]').replaceChildren(
    stat('Invertido', money(r.invertido), { note: 'en materiales' }),
    stat('Recibido', money(r.recibido), { note: `${qty(r.vendidos)} llavero${r.vendidos === 1 ? '' : 's'} vendido${r.vendidos === 1 ? '' : 's'}` }),
    stat(r.ganancia < 0 ? 'Falta por recuperar' : 'Ganancia', signedMoney(r.ganancia), {
      tone: toneOf(r.ganancia),
      note: margin === null ? 'aún sin ventas' : `${margin}% de lo recibido`,
    }),
  );
}

function renderSummary() {
  const table = $('[data-summary]');
  const rows = state.resumen.porProducto.filter((r) => r.invertido || r.recibido || r.producto !== 'general');
  $('tbody', table).replaceChildren(...rows.map((r) => h('tr', { class: state.filtro === r.producto ? 'is-active' : null },
    h('th', { scope: 'row' }, h('button', { type: 'button', class: 'adm-link', onclick: () => setFilter(state.filtro === r.producto ? '' : r.producto) }, r.nombre)),
    h('td', {}, money(r.invertido)),
    h('td', {}, money(r.recibido)),
    h('td', { class: toneOf(r.ganancia) }, signedMoney(r.ganancia)),
    h('td', {}, qty(r.vendidos)),
  )));
  const t = state.resumen;
  $('tfoot', table).replaceChildren(h('tr', {},
    h('th', { scope: 'row' }, 'Total'),
    h('td', {}, money(t.invertido)),
    h('td', {}, money(t.recibido)),
    h('td', { class: toneOf(t.ganancia) }, signedMoney(t.ganancia)),
    h('td', {}, qty(t.vendidos)),
  ));
}

function renderFilter() {
  const select = $('[data-filter]');
  const options = [['', 'Todos los llaveros'], ...state.productos.map((p) => [p.id, p.nombre]), ['general', 'General / personalizados']];
  select.replaceChildren(...options.map(([value, label]) => h('option', { value, selected: value === state.filtro }, label)));
}

function setFilter(value) {
  state.filtro = value;
  $('[data-filter]').value = value;
  renderStats();
  renderSummary();
  renderLists();
  renderRecipes();
}
$('[data-filter]').addEventListener('change', (e) => setFilter(e.target.value));

// ── Listas ──────────────────────────────────────────────────────────────
function describe(kind, row) {
  const product = productName(row.producto_id);
  if (kind === 'compras') {
    const unit = row.cantidad > 0 ? Number(row.total) / Number(row.cantidad) : 0;
    return {
      title: row.elemento,
      tag: product ?? 'General',
      meta: [`${qty(row.cantidad)} ${row.unidad}`, `a ${formatPrice(Math.round(unit * 100) / 100)} c/u`, row.proveedor, row.nota].filter(Boolean).join(' · '),
      amount: `−${money(row.total)}`,
    };
  }
  return {
    title: product ?? row.descripcion ?? 'Personalizado',
    tag: product ? (row.descripcion || null) : 'Personalizado',
    meta: [`${qty(row.cantidad)} × ${money(row.total / row.cantidad)}`, row.cliente, row.nota].filter(Boolean).join(' · '),
    amount: `+${money(row.total)}`,
  };
}

function renderLists() {
  for (const kind of KINDS) {
    const rows = state[kind].filter(matchesFilter);
    $(`[data-count="${kind}"]`).textContent = `(${rows.length})`;
    const list = $(`[data-list="${kind}"]`);
    if (!rows.length) {
      list.replaceChildren(h('li', { class: 'adm-empty' }, state.filtro ? 'Nada registrado para este llavero.' : kind === 'compras' ? 'Aún no hay compras. Registra la primera ←' : 'Aún no hay ventas. ¡A vender! ✿'));
      continue;
    }
    list.replaceChildren(...rows.map((row) => {
      const d = describe(kind, row);
      return h('li', { class: `adm-row ${state.editing[kind] === row.id ? 'is-editing' : ''}` },
        h('div', { class: 'adm-row__main' },
          h('span', { class: 'adm-row__date' }, fmtDate(row.fecha)),
          h('b', { class: 'adm-row__title' }, d.title, d.tag ? h('span', { class: 'adm-tag' }, d.tag) : null),
          d.meta ? h('span', { class: 'adm-row__meta' }, d.meta) : null),
        h('b', { class: `adm-row__amount ${kind === 'compras' ? 'is-out' : 'is-in'}` }, d.amount),
        h('div', { class: 'adm-row__actions' },
          h('button', { type: 'button', class: 'adm-icon-btn', onclick: () => startEdit(kind, row), 'aria-label': `Editar ${d.title}` }, 'Editar'),
          h('button', { type: 'button', class: 'adm-icon-btn adm-icon-btn--danger', onclick: () => remove(kind, row, d.title), 'aria-label': `Borrar ${d.title}` }, 'Borrar')),
      );
    }));
  }
}

async function remove(kind, row, title) {
  if (!confirm(`¿Borrar «${title}» del ${fmtDate(row.fecha)}? No se puede deshacer.`)) return;
  try {
    await request(`/admin/${kind}/${row.id}`, { method: 'DELETE' });
    if (state.editing[kind] === row.id) resetForm(kind);
    status('Borrado ✓');
    await load();
  } catch (err) {
    status(err.message);
  }
}

// ── Formularios ─────────────────────────────────────────────────────────
const formOf = (kind) => $(`[data-form="${kind}"]`);

function fillProducts() {
  for (const select of $$('select[data-products]')) {
    const current = select.value;
    // Los llaveros nuevos (con ficha) también entran en compras y ventas; la ficha solo enlaza al catálogo.
    const list = 'catalogOnly' in select.dataset ? state.productos.filter((p) => !p.ficha) : state.productos;
    select.replaceChildren(
      h('option', { value: 'general' }, select.dataset.products),
      ...list.map((p) => h('option', { value: p.id }, p.ficha ? `${p.nombre} (nuevo)` : p.disponible ? p.nombre : `${p.nombre} (ya no se vende)`)),
    );
    if (current) select.value = current;
  }
  // Sugerencias: lo que ya se ha comprado antes.
  const seen = [...new Set(state.compras.map((c) => c.elemento))].slice(0, 50);
  $('[data-elementos]').replaceChildren(...seen.map((v) => h('option', { value: v })));
}

/** Cantidad × «a cómo» ↔ total: se calcula el que la persona no está escribiendo. */
function wireMath(form, kind) {
  let lead = 'unitario';
  const sync = () => {
    const c = num(form.cantidad.value);
    if (!(c > 0)) return;
    if (lead === 'unitario') {
      const u = num(form.unitario.value);
      if (Number.isFinite(u)) form.total.value = String(Math.round(c * u));
    } else {
      const t = num(form.total.value);
      if (Number.isFinite(t)) form.unitario.value = String(Math.round((t / c) * 100) / 100);
    }
  };
  form.unitario.addEventListener('input', () => { lead = 'unitario'; sync(); });
  form.total.addEventListener('input', () => { lead = 'total'; sync(); });
  form.cantidad.addEventListener('input', sync);
  if (kind === 'ventas') {
    const custom = $('[data-only-custom]', form);
    const onProduct = () => {
      const p = state.productos.find((x) => x.id === form.producto.value);
      custom.hidden = Boolean(p);
      if (p && !state.editing.ventas) {
        form.unitario.value = p.precio === null || p.precio === undefined ? '' : String(p.precio);
        lead = 'unitario';
        sync();
      }
    };
    form.producto.addEventListener('change', onProduct);
    form.onProductChange = onProduct;
  }
  form.setLead = (v) => { lead = v; };
}

function resetForm(kind) {
  const form = formOf(kind);
  state.editing[kind] = null;
  form.reset();
  form.fecha.value = state.hoy;
  form.fecha.max = state.hoy;
  if (kind === 'ventas') {
    // Por defecto, el primer llavero del catálogo con su precio.
    form.producto.value = state.productos.find((p) => p.disponible)?.id ?? 'general';
    form.onProductChange();
  } else {
    form.producto.value = state.filtro && state.filtro !== 'general' ? state.filtro : 'general';
  }
  form.setLead('unitario');
  $('[data-form-title]', form).textContent = kind === 'compras' ? 'Nueva compra' : 'Nueva venta';
  $('[data-submit]', form).textContent = kind === 'compras' ? 'Guardar compra' : 'Guardar venta';
  $('[data-cancel]', form).hidden = true;
  clearErrors(form);
}

function startEdit(kind, row) {
  selectTab(kind);
  const form = formOf(kind);
  state.editing[kind] = row.id;
  clearErrors(form);
  for (const el of form.elements) {
    if (!el.name || el.name === 'unitario') continue;
    if (el.name === 'producto') el.value = row.producto_id ?? 'general';
    else if (row[el.name] !== undefined && row[el.name] !== null) el.value = String(row[el.name]);
  }
  form.unitario.value = String(Math.round((Number(row.total) / Number(row.cantidad)) * 100) / 100);
  form.setLead('total');
  if (kind === 'ventas') form.onProductChange();
  $('[data-form-title]', form).textContent = kind === 'compras' ? 'Corregir compra' : 'Corregir venta';
  $('[data-submit]', form).textContent = 'Guardar cambios';
  $('[data-cancel]', form).hidden = false;
  renderLists();
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.elements[1]?.focus({ preventScroll: true });
}

function clearErrors(form) {
  $('[data-form-error]', form).hidden = true;
  for (const el of $$('[aria-invalid]', form)) el.removeAttribute('aria-invalid');
}

function wireForm(kind) {
  const form = formOf(kind);
  wireMath(form, kind);
  $('[data-cancel]', form).addEventListener('click', () => { resetForm(kind); renderLists(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const body = Object.fromEntries(new FormData(form));
    delete body.unitario;
    if (kind === 'ventas' && body.producto !== 'general') body.descripcion = '';
    const button = $('[data-submit]', form);
    button.disabled = true;
    const id = state.editing[kind];
    try {
      await request(id ? `/admin/${kind}/${id}` : `/admin/${kind}`, { method: id ? 'PUT' : 'POST', body });
      status(id ? 'Cambios guardados ✓' : kind === 'compras' ? 'Compra guardada ✓' : 'Venta guardada ✓');
      resetForm(kind);
      await load();
      form.elements[2]?.focus();
    } catch (err) {
      const error = $('[data-form-error]', form);
      error.textContent = err.message;
      error.hidden = false;
      const field = err.field === 'producto' ? form.producto : form.elements.namedItem(err.field);
      if (field instanceof HTMLElement) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    } finally {
      button.disabled = false;
    }
  });
}

// ── Llaveros: ficha de materiales ───────────────────────────────────────
const COLORES_BASE = ['Amarillo', 'Verde neón', 'Verde', 'Rosado', 'Fucsia', 'Morado', 'Azul', 'Celeste', 'Rojo', 'Naranja', 'Negro', 'Blanco', 'Café', 'Gris', 'Dorado', 'Plateado'];
const recipeForm = $('[data-recipe-form]');
const matRows = $('[data-materials]', recipeForm);
const hasCost = (m) => m.costo !== null && m.costo !== undefined && m.costo !== '';
const recipeCost = (mats) => mats.reduce((s, m) => s + (hasCost(m) ? Number(m.cantidad) * Number(m.costo) : 0), 0);
const matLabel = (m) => [m.material, m.color].filter(Boolean).join(' ');
const unitWord = (unidad, n) => (Number(n) === 1 && unidad === 'unidades' ? 'unidad' : unidad);
const fmtUnit = (n) => formatPrice(Math.round(Number(n) * 100) / 100);
/** Nombre del llavero del catálogo (o '' si es uno nuevo). */
const catalogName = (id) => state.productos.find((p) => p.id === id)?.nombre ?? '';

/** Precio por unidad de un material según la compra más reciente con ese nombre. */
function priceFromPurchases(material, color) {
  const names = [material, `${material} ${color}`, `${material} ${color}s`].map((s) => s.trim().toLowerCase()).filter(Boolean);
  const hit = state.compras.find((c) => names.includes(c.elemento.trim().toLowerCase()));
  return hit && Number(hit.cantidad) > 0 ? Math.round((Number(hit.total) / Number(hit.cantidad)) * 100) / 100 : null;
}

function materialRow(m = {}) {
  const input = (name, attrs) => h('input', { name, value: m[name] ?? '', ...attrs });
  const row = h('div', { class: 'adm-mat' },
    input('material', { maxlength: 60, placeholder: 'Limpiapipas', list: 'materiales-usados', 'aria-label': 'Material', autocomplete: 'off' }),
    input('color', { maxlength: 30, placeholder: 'Color', list: 'colores', 'aria-label': 'Color', autocomplete: 'off' }),
    input('cantidad', { type: 'number', inputmode: 'decimal', min: '0.01', step: 'any', placeholder: '1', 'aria-label': 'Cantidad' }),
    input('unidad', { maxlength: 20, placeholder: 'unidades', list: 'unidades', 'aria-label': 'Unidad' }),
    input('costo', { type: 'number', inputmode: 'decimal', min: '0', step: 'any', placeholder: '$', 'aria-label': 'Precio por unidad' }),
    h('button', { type: 'button', class: 'adm-mat__remove', 'aria-label': 'Quitar material', onclick: () => {
      row.remove();
      if (!matRows.children.length) matRows.append(materialRow());
      updateRecipeCost();
    } }, '×'),
  );
  // Si ya compraste ese material, el precio por unidad se llena solo.
  const costo = $('[name="costo"]', row);
  const suggest = () => {
    if (costo.value && !costo.dataset.auto) return;
    const p = priceFromPurchases($('[name="material"]', row).value, $('[name="color"]', row).value);
    costo.value = p === null ? '' : String(p);
    costo.dataset.auto = p === null ? '' : '1';
    updateRecipeCost();
  };
  $('[name="material"]', row).addEventListener('change', suggest);
  $('[name="color"]', row).addEventListener('change', suggest);
  costo.addEventListener('input', () => { costo.dataset.auto = ''; });
  if (m.material && (m.costo === undefined || m.costo === '')) suggest();
  return row;
}

function readMaterials() {
  return $$('.adm-mat', matRows)
    .map((row) => Object.fromEntries($$('input', row).map((i) => [i.name, i.value.trim()])))
    .filter((m) => m.material || m.cantidad);
}

function updateRecipeCost() {
  const mats = readMaterials().filter((m) => Number(m.cantidad) > 0);
  const out = $('[data-recipe-cost]', recipeForm);
  if (!mats.length) { out.textContent = ''; return; }
  const cost = recipeCost(mats);
  const missing = mats.filter((m) => !hasCost(m)).length;
  const price = formPrice();
  out.replaceChildren(
    'Cada llavero te cuesta ', h('b', {}, money(cost)),
    price !== null ? [' · lo vendes a ', h('b', {}, money(price)), ' · te quedan ', h('b', { class: toneOf(price - cost) }, signedMoney(price - cost))] : null,
    missing ? h('span', { class: 'adm-muted-inline' }, ` (falta el precio de ${missing} material${missing === 1 ? '' : 'es'})`) : null,
  );
}
matRows.addEventListener('input', updateRecipeCost);

/** Precio de venta del llavero del formulario: el del catálogo o el que escribiste (nuevo). */
function formPrice() {
  const p = state.productos.find((x) => x.id === recipeForm.producto.value && !x.ficha);
  if (p) return p.precio;
  const typed = num(recipeForm.precio.value);
  return Number.isFinite(typed) ? typed : null;
}

/** Solo los llaveros nuevos piden precio; los del catálogo ya lo tienen. */
function syncNewOnly() {
  $('[data-only-new]', recipeForm).hidden = recipeForm.producto.value !== 'general';
}

// ── Foto de la ficha ──
const photo = {
  img: $('[data-photo-img]', recipeForm),
  empty: $('[data-photo-empty]', recipeForm),
  input: $('[data-photo-input]', recipeForm),
  remove: $('[data-photo-remove]', recipeForm),
  hint: $('[data-photo-hint]', recipeForm),
  pickLabel: $('[data-photo-pick-label]', recipeForm),
};
const PHOTO_HINT = 'Una foto o un dibujo, para recordar cómo va.';

/** Muestra la foto guardada (o la del catálogo, como referencia, si no tiene propia). */
function showPhoto(url, fallback = '') {
  recipeForm.foto.value = url;
  const src = url || fallback;
  photo.img.hidden = !src;
  photo.empty.hidden = Boolean(src);
  if (src) photo.img.src = src;
  else photo.img.removeAttribute('src');
  photo.remove.hidden = !url;
  photo.pickLabel.textContent = url ? '📷 Cambiar foto' : '📷 Subir foto';
  photo.hint.textContent = !url && fallback ? 'Foto del catálogo. Puedes subir otra.' : PHOTO_HINT;
}

/** Achica la foto en el navegador (máx. 1200 px) para que suba rápido. */
async function shrinkPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Esa foto no se pudo abrir. Prueba con una JPG o PNG (las fotos HEIC del iPhone a veces no abren).');
  }
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const toBlob = (type) => new Promise((r) => canvas.toBlob(r, type, 0.85));
  const webp = await toBlob('image/webp');
  return webp?.type === 'image/webp' ? webp : toBlob('image/jpeg');
}

async function uploadPhoto(file) {
  const fallback = catalogPhoto(recipeForm.producto.value);
  photo.hint.textContent = 'Subiendo foto…';
  photo.input.disabled = true;
  try {
    const blob = await shrinkPhoto(file);
    const res = await fetch('/api/admin/fotos', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'No pudimos subir la foto.');
    showPhoto(data.url, fallback);
    status('Foto lista ✓ (se guarda con el llavero)');
  } catch (err) {
    showPhoto(recipeForm.foto.value, fallback);
    photo.hint.textContent = err.message;
  } finally {
    photo.input.disabled = false;
    photo.input.value = '';
  }
}

const catalogPhoto = (id) => state.productos.find((p) => p.id === id && !p.ficha)?.foto ?? '';

function resetRecipeForm() {
  state.editing.recetas = null;
  recipeForm.reset();
  recipeForm.producto.value = state.filtro && state.productos.some((p) => p.id === state.filtro && !p.ficha) ? state.filtro : 'general';
  recipeForm.nombre.value = catalogName(recipeForm.producto.value);
  showPhoto('', catalogPhoto(recipeForm.producto.value));
  syncNewOnly();
  matRows.replaceChildren(materialRow({ material: 'Limpiapipas' }), materialRow({ material: 'Ojitos' }), materialRow({ material: 'Argolla' }));
  $('[data-form-title]', recipeForm).textContent = 'Nuevo llavero';
  $('[data-submit]', recipeForm).textContent = 'Guardar llavero';
  $('[data-cancel]', recipeForm).hidden = true;
  clearErrors(recipeForm);
  updateRecipeCost();
}

function startRecipeEdit(r) {
  selectTab('recetas');
  state.editing.recetas = r.id;
  clearErrors(recipeForm);
  recipeForm.producto.value = r.producto_id ?? 'general';
  recipeForm.nombre.value = r.nombre;
  recipeForm.nota.value = r.nota ?? '';
  recipeForm.precio.value = r.precio ?? '';
  showPhoto(r.foto ?? '', catalogPhoto(r.producto_id));
  syncNewOnly();
  matRows.replaceChildren(...r.materiales.map((m) => materialRow({ ...m, costo: m.costo ?? '' })));
  $('[data-form-title]', recipeForm).textContent = `Corregir ${r.nombre}`;
  $('[data-submit]', recipeForm).textContent = 'Guardar cambios';
  $('[data-cancel]', recipeForm).hidden = false;
  updateRecipeCost();
  renderRecipes();
  recipeForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  recipeForm.nombre.focus({ preventScroll: true });
}

let recipeWired = false;
function wireRecipeForm() {
  if (recipeWired) return;
  recipeWired = true;
  $('[data-add-material]', recipeForm).addEventListener('click', () => {
    const row = materialRow();
    matRows.append(row);
    $('input', row).focus();
  });
  recipeForm.producto.addEventListener('change', () => {
    const name = catalogName(recipeForm.producto.value);
    // Al elegir un llavero del catálogo, su nombre se llena solo (si no escribiste otro).
    if (name && (!recipeForm.nombre.value || state.productos.some((p) => p.nombre === recipeForm.nombre.value))) recipeForm.nombre.value = name;
    showPhoto(recipeForm.foto.value, catalogPhoto(recipeForm.producto.value));
    syncNewOnly();
    updateRecipeCost();
  });
  recipeForm.precio.addEventListener('input', updateRecipeCost);
  photo.input.addEventListener('change', () => {
    const file = photo.input.files?.[0];
    if (file) uploadPhoto(file);
  });
  photo.remove.addEventListener('click', () => showPhoto('', catalogPhoto(recipeForm.producto.value)));
  $('[data-cancel]', recipeForm).addEventListener('click', () => { resetRecipeForm(); renderRecipes(); });
  recipeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(recipeForm);
    const body = {
      producto: recipeForm.producto.value,
      nombre: recipeForm.nombre.value,
      nota: recipeForm.nota.value,
      foto: recipeForm.foto.value,
      precio: recipeForm.producto.value === 'general' ? recipeForm.precio.value : '',
      materiales: readMaterials(),
    };
    const button = $('[data-submit]', recipeForm);
    button.disabled = true;
    const id = state.editing.recetas;
    try {
      await request(id ? `/admin/recetas/${id}` : '/admin/recetas', { method: id ? 'PUT' : 'POST', body });
      status(id ? 'Cambios guardados ✓' : 'Llavero guardado ✓');
      resetRecipeForm();
      await load();
    } catch (err) {
      const error = $('[data-form-error]', recipeForm);
      error.textContent = err.message;
      error.hidden = false;
      if (err.field === 'nombre') { recipeForm.nombre.setAttribute('aria-invalid', 'true'); recipeForm.nombre.focus(); }
    } finally {
      button.disabled = false;
    }
  });
  resetRecipeForm();
}

function recipeCard(r) {
  const product = state.productos.find((p) => p.id === r.producto_id && !p.ficha);
  const price = product ? product.precio : r.precio ?? null;
  const src = r.foto || product?.foto || '';
  const cost = recipeCost(r.materiales);
  const missing = r.materiales.filter((m) => !hasCost(m)).length;
  const need = h('ul', { class: 'adm-need' });
  const totalOut = h('b', {});
  const howMany = h('input', { type: 'number', min: '1', max: '10000', step: '1', value: '1', inputmode: 'numeric', 'aria-label': `Cuántos ${r.nombre} quieres hacer` });
  const updateNeed = () => {
    const n = Math.max(1, Math.floor(Number(howMany.value) || 1));
    need.replaceChildren(...r.materiales.map((m) => {
      const q = Math.round(m.cantidad * n * 100) / 100;
      return h('li', {}, h('b', {}, `${qty(q)} ${unitWord(m.unidad, q)}`), ` de ${matLabel(m).toLowerCase()}`);
    }));
    totalOut.textContent = money(cost * n);
  };
  howMany.addEventListener('input', updateNeed);
  updateNeed();

  return h('article', { class: `adm-recipe ${state.editing.recetas === r.id ? 'is-editing' : ''}` },
    h('header', { class: 'adm-recipe__head' },
      src
        ? h('a', { class: 'adm-recipe__photo', href: src, target: '_blank', rel: 'noopener', 'aria-label': `Ver la foto de ${r.nombre} en grande` },
          h('img', { src, alt: '', loading: 'lazy', width: 88, height: 88 }))
        : h('span', { class: 'adm-recipe__photo adm-recipe__photo--empty', 'aria-hidden': 'true' }, '✿'),
      h('h3', { class: 'adm-recipe__title' }, r.nombre, h('span', { class: 'adm-tag' }, product ? 'Del catálogo' : 'Nuevo')),
      h('div', { class: 'adm-row__actions' },
        h('button', { type: 'button', class: 'adm-icon-btn', onclick: () => startRecipeEdit(r), 'aria-label': `Editar ${r.nombre}` }, 'Editar'),
        h('button', { type: 'button', class: 'adm-icon-btn adm-icon-btn--danger', onclick: () => removeRecipe(r), 'aria-label': `Borrar ${r.nombre}` }, 'Borrar'))),
    h('div', { class: 'adm-scroll' },
      h('table', { class: 'adm-table adm-table--mats' },
        h('thead', {}, h('tr', {}, ...['Material', 'Cantidad', 'c/u', 'Subtotal'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, ...r.materiales.map((m) => h('tr', {},
          h('td', {}, matLabel(m)),
          h('td', {}, `${qty(m.cantidad)} ${unitWord(m.unidad, m.cantidad)}`),
          h('td', {}, hasCost(m) ? fmtUnit(m.costo) : '—'),
          h('td', {}, hasCost(m) ? fmtUnit(m.cantidad * m.costo) : '—')))))),
    h('p', { class: 'adm-recipe__money' },
      'Costo por llavero: ', h('b', {}, money(cost)),
      price !== null ? [' · Precio: ', h('b', {}, money(price)), ' · Ganancia c/u: ', h('b', { class: toneOf(price - cost) }, signedMoney(price - cost))] : null,
      missing ? h('span', { class: 'adm-muted-inline' }, ` · sin precio: ${missing}`) : null),
    h('div', { class: 'adm-calc' },
      h('label', { class: 'adm-calc__q' }, 'Para hacer ', howMany, ' llavero(s) necesitas:'),
      need,
      h('p', { class: 'adm-calc__total' }, 'Materiales: ', totalOut)),
    r.nota ? h('p', { class: 't-small adm-muted adm-recipe__note' }, r.nota) : null,
  );
}

function renderRecipes() {
  const list = $('[data-list="recetas"]');
  const missingTable = state.recetas === null;
  $('[data-recipes-missing]').hidden = !missingTable;
  $('[data-submit]', recipeForm).disabled = missingTable;
  // Un llavero nuevo se filtra por su id en las cuentas («ficha-N»).
  const rows = (state.recetas ?? []).filter((r) => !state.filtro || (r.producto_id ?? `ficha-${r.id}`) === state.filtro);
  $('[data-count="recetas"]').textContent = `(${rows.length})`;
  if (missingTable) { list.replaceChildren(); return; }
  if (!rows.length) {
    list.replaceChildren(h('p', { class: 'adm-empty' }, state.filtro ? 'Este llavero aún no tiene ficha.' : 'Aún no hay llaveros. Crea la ficha del primero ←'));
    return;
  }
  list.replaceChildren(...rows.map(recipeCard));
}

async function removeRecipe(r) {
  if (!confirm(`¿Borrar la ficha de «${r.nombre}»? No se puede deshacer.`)) return;
  try {
    await request(`/admin/recetas/${r.id}`, { method: 'DELETE' });
    if (state.editing.recetas === r.id) resetRecipeForm();
    status('Borrado ✓');
    await load();
  } catch (err) {
    status(err.message);
  }
}

function fillRecipeLists() {
  const mats = new Set(['Limpiapipas', 'Ojitos', 'Argolla', 'Pompón', 'Cadena']);
  const colors = new Set(COLORES_BASE);
  for (const r of state.recetas ?? []) for (const m of r.materiales) { mats.add(m.material); if (m.color) colors.add(m.color); }
  for (const c of state.compras) mats.add(c.elemento);
  $('[data-materiales-list]').replaceChildren(...[...mats].slice(0, 80).map((v) => h('option', { value: v })));
  $('[data-colores-list]').replaceChildren(...[...colors].map((v) => h('option', { value: v })));
}

// ── Pestañas ────────────────────────────────────────────────────────────
function selectTab(kind) {
  state.tab = kind;
  for (const tab of $$('[data-tab]')) {
    const on = tab.dataset.tab === kind;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
  }
  for (const panel of $$('[data-panel]')) panel.hidden = panel.dataset.panel !== kind;
}
for (const tab of $$('[data-tab]')) {
  tab.addEventListener('click', () => selectTab(tab.dataset.tab));
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = $$('[data-tab]').map((t) => t.dataset.tab);
    const i = tabs.indexOf(state.tab);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(next);
    $(`[data-tab="${next}"]`).focus();
  });
}

// ── Arranque ────────────────────────────────────────────────────────────
let formsReady = false;
function renderAll() {
  fillProducts();
  if (!formsReady) {
    KINDS.forEach(wireForm);
    KINDS.forEach(resetForm);
    formsReady = true;
  } else {
    for (const kind of KINDS) {
      const form = formOf(kind);
      form.fecha.max = state.hoy;
      if (!state.editing[kind] && !form.fecha.value) form.fecha.value = state.hoy;
    }
  }
  fillRecipeLists();
  wireRecipeForm();
  renderFilter();
  renderStats();
  renderSummary();
  renderLists();
  renderRecipes();
}

await takeAuthReturn();
boot();
