import express from 'express';
import type { ErrorRequestHandler } from 'express';
import type { openStore } from './db.ts';
import { OrderError, parseChange } from './rules.ts';

export function createApi(store: ReturnType<typeof openStore>) {
  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '8kb' }));

  api.get('/orders', (_req, res) => res.json(store.list()));
  api.get('/orders/:reference', (req, res) => res.json(store.detail(req.params.reference)));
  api.post('/orders/:reference/changes', (req, res) => {
    res.json(store.change(req.params.reference, parseChange(req.body)));
  });

  api.post('/track', (req, res) => {
    const { reference, email } = req.body ?? {};
    if (typeof reference !== 'string' || !reference.trim() || reference.length > 40
      || typeof email !== 'string' || !email.trim() || email.length > 320) {
      throw new OrderError(400, 'Enter your order reference and email address.');
    }
    const status = store.lookup(reference, email);
    if (!status) throw new OrderError(404, 'No order matches that reference and email.');
    res.json(status);
  });

  api.use((_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof OrderError) {
      res.status(error.status).json({ error: error.message });
    } else if (error.status === 400 || error.status === 413) {
      res.status(error.status).json({ error: 'Invalid request body.' });
    } else {
      console.error(error);
      res.status(500).json({ error: 'Something went wrong. Try again.' });
    }
  };
  api.use(handleError);
  return api;
}
