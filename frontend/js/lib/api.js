/** Cliente de la API del backend (mismo origen). */

export class ApiError extends Error {
  constructor(message, { status, field, code, data } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
    /** Motivo legible por el código (p. ej. 'sin_saldo', 'limite_persona'). */
    this.code = code;
    /** Cuerpo completo de la respuesta (p. ej. `quota` cuando se acabaron los diseños). */
    this.data = data ?? {};
  }
}

async function request(path, { method = 'GET', body, cache } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache,
    });
  } catch {
    throw new ApiError('No pudimos conectarnos. Revisa tu internet e intenta de nuevo.');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.error ?? 'Algo salió mal. Intenta de nuevo.', {
      status: response.status,
      field: data.field,
      code: data.code,
      data,
    });
  }
  return data;
}

export const api = {
  // Siempre fresca: si la página guardó una respuesta vieja (p. ej. «Google apagado»), no se usa.
  getConfig: () => request('/config', { cache: 'no-store' }),
  getProducts: () => request('/products'),
  /** @param {{items: {productId: string, quantity: number}[], customer?: object}} order */
  createOrder: (order) => request('/orders', { method: 'POST', body: order }),
  createCustomOrder: (data) => request('/custom-orders', { method: 'POST', body: data }),
  /** Imagen de referencia con IA (tarda ~30 s). Requiere sesión. */
  createPreview: (data) => request('/custom-previews', { method: 'POST', body: data }),
  /** Cuenta: la sesión viaja en una cookie HttpOnly (mismo origen). */
  me: () => request('/auth/me'),
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST', body: {} }),
  resend: (email) => request('/auth/resend', { method: 'POST', body: { email } }),
  recover: (email) => request('/auth/recover', { method: 'POST', body: { email } }),
  /** Tokens que llegan en el enlace del correo o al volver de Google. */
  session: (tokens) => request('/auth/session', { method: 'POST', body: tokens }),
  setPassword: (password) => request('/auth/password', { method: 'POST', body: { password } }),
};
