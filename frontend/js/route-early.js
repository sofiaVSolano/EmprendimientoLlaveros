/*
 * Marca la sección de la dirección (<html data-route="…">) antes de pintar.
 * Cuando la página la sirve Express, el servidor ya la trae marcada; en Vercel
 * (archivos estáticos) la marca este archivo, así /personaliza no muestra
 * el inicio por un instante. Va sin `defer` a propósito: corre antes del CSS.
 */
(function () {
  var routes = { '/': 'inicio', '/productos': 'productos', '/personaliza': 'personaliza', '/contacto': 'contacto' };
  var html = document.documentElement;
  if (!html.dataset.route) html.dataset.route = routes[location.pathname.replace(/\/+$/, '') || '/'] || 'inicio';
})();
