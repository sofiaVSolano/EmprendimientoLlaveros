let formatter = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export function configureMoney({ locale, currency }) {
  formatter = new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 });
}

export const formatPrice = (value) => formatter.format(value).replace(/ /g, ' ');
