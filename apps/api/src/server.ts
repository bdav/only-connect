import { createApp } from './app.js';
import { prisma } from './db.js';
import { listenHost } from './listenHost.js';
import { createErrorReporter, jsonLinesLogger } from './observability.js';

// 3002, not Study Hall's 3001, so the two can run side by side
const port = Number(process.env.PORT) || 3002;
const host = listenHost(process.env);

const app = createApp({
  log: jsonLinesLogger,
  reportError: createErrorReporter(),
  prisma,
});

const onListening = () => {
  console.log(`API listening on http://${host ?? 'localhost'}:${port}`);
};
if (host) app.listen(port, host, onListening);
else app.listen(port, onListening);
