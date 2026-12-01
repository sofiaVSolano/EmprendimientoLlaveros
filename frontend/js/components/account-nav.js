/**
 * Botón de cuenta en la barra de navegación.
 *
 * - Sin sesión: «Entrar» abre la ventana de Pompi (crear cuenta / entrar / Google).
 * - Con sesión: la inicial del correo; al tocarla, un menú con el correo,
 *   los diseños con IA que quedan, «Crear un diseño» y «Cerrar sesión».
 *
 * Solo aparece si el sitio tiene cuentas (la IA está activa).
 */
import { $ } from '../lib/dom.js';
import { quotaShort } from '../lib/quota.js';
import { toast } from './toast.js';

export function initAccountNav(account, { enabled = false } = {}) {
  const root = $('[data-nav-account]');
  if (!root || !enabled) return;
  const button = $('[data-nav-user]', root);
  const avatar = $('[data-nav-avatar]', root);
  const label = $('[data-nav-user-label]', root);
  const menu = $('[data-nav-menu]', root);
  const emailEl = $('[data-nav-email]', root);
  const quotaEl = $('[data-nav-quota]', root);
  const logoutBtn = $('[data-nav-logout]', root);
  const adminLink = $('[data-nav-admin]', root);
  const icon = avatar.firstElementChild;
  root.hidden = false;
  menu.id = 'nav-account-menu';

  function setMenu(open) {
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('a, button')?.focus();
  }

  function render({ user, ai }) {
    const signedIn = Boolean(user);
    root.classList.toggle('is-signed-in', signedIn);
    // Solo las administradoras ven el acceso al panel de cuentas.
    if (adminLink) adminLink.hidden = !user?.admin;
    if (signedIn) {
      // La inicial del correo, en el pompón del avatar.
      avatar.replaceChildren(user.email.trim().charAt(0).toUpperCase() || '✿');
      label.textContent = 'Mi cuenta';
      button.setAttribute('aria-label', `Tu cuenta: ${user.email}`);
      button.setAttribute('aria-controls', menu.id);
      emailEl.textContent = user.email;
      quotaEl.textContent = quotaShort(ai);
    } else {
      avatar.replaceChildren(icon);
      label.textContent = 'Entrar';
      button.setAttribute('aria-label', 'Entrar o crear tu cuenta');
      button.removeAttribute('aria-controls');
      setMenu(false);
    }
  }

  button.addEventListener('click', async () => {
    if (account.user) {
      setMenu(menu.hidden);
      return;
    }
    if (await account.open()) {
      const q = account.quota;
      toast(q ? `¡Hola! ${quotaShort(q)} ✨` : '¡Hola! ✿');
    }
  });

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    await account.logout();
    logoutBtn.disabled = false;
    setMenu(false);
    button.focus();
    toast('Cerraste sesión. ¡Vuelve pronto! ✿');
  });

  // «Crear un diseño» lleva a Personaliza (el router maneja el enlace) y cierra el menú.
  $('[data-nav-create]', root).addEventListener('click', () => {
    setMenu(false);
    requestAnimationFrame(() => document.querySelector('[name="idea"]')?.focus({ preventScroll: false }));
  });

  // Se cierra al tocar fuera o con Escape.
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !root.contains(e.target)) setMenu(false);
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      setMenu(false);
      button.focus();
    }
  });

  account.onChange(render);
  render({ user: account.user, ai: account.quota });
}
