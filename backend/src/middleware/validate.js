/**
 * Validación y limpieza de la entrada del cliente.
 * Sin dependencias: reglas pequeñas y explícitas.
 */

export class ValidationError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
    this.field = field;
  }
}

// Caracteres de control (excepto salto de línea) y caracteres invisibles de dirección.
const CONTROL_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g;

/**
 * Limpia un texto libre: quita caracteres de control, recorta espacios
 * y limita longitud y saltos de línea.
 */
export function cleanText(value, { field, max, required = false, multiline = false }) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new ValidationError(`El campo "${field}" es obligatorio.`, field);
    return '';
  }
  if (typeof value !== 'string') throw new ValidationError(`El campo "${field}" debe ser texto.`, field);

  let text = value.normalize('NFC').replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  text = multiline
    ? text.split('\n').map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n')
    : text.replace(/\s+/g, ' ');
  text = text.trim();

  if (required && !text) throw new ValidationError(`El campo "${field}" es obligatorio.`, field);
  if (text.length > max) throw new ValidationError(`El campo "${field}" admite máximo ${max} caracteres.`, field);
  return text;
}

export function cleanInt(value, { field, min, max, fallback }) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ValidationError(`"${field}" debe ser un número entero entre ${min} y ${max}.`, field);
  }
  return n;
}

export function cleanList(value, { field, maxItems, maxLength }) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`"${field}" debe ser una lista.`, field);
  if (value.length > maxItems) throw new ValidationError(`"${field}" admite máximo ${maxItems} elementos.`, field);
  const items = value.map((v) => cleanText(v, { field, max: maxLength })).filter(Boolean);
  return [...new Set(items)];
}

export function requireObject(value, field = 'body') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError(`Se esperaba un objeto JSON en "${field}".`, field);
  }
  return value;
}
