import { config } from './config/index.js';
import { createApp } from './app.js';

const app = createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`${config.brandName || 'Sitio'} listo en http://localhost:${config.port} (${config.env})`);
});

function shutdown(signal) {
  console.log(`${signal} recibido, cerrando servidor…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
