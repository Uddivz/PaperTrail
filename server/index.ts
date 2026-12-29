import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import express from 'express';
import { createApi } from './api.ts';
import { TODAY } from './config.ts';
import { openStore } from './db.ts';
import { addWorkingDays } from './rules.ts';

addWorkingDays(TODAY, 0);
const filename = resolve(process.env.PAPERTRAIL_DB ?? '.data/papertrail.sqlite');
mkdirSync(dirname(filename), { recursive: true });
const store = openStore(filename, TODAY);
const app = express();
app.disable('x-powered-by');
app.use('/api', createApi(store));

if (process.argv.includes('--production')) {
  app.use(express.static('dist'));
  app.get(['/','/track'], (_req, res) => res.sendFile(resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true } });
  app.use(vite.middlewares);
}

const port = Number(process.env.PORT ?? 5173);
app.listen(port, '127.0.0.1', () => console.log(`PaperTrail is running at http://127.0.0.1:${port}`));
