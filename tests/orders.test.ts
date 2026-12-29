import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { createApi } from '../server/api.ts';
import { openStore } from '../server/db.ts';
import { addWorkingDays, prioritize, urgencyFor } from '../server/rules.ts';

const TODAY = '2027-01-11'; // Keep test expectations independent of the local demo date override.

test('working days start after receipt and cross weekends and year boundaries', () => {
  assert.equal(addWorkingDays('2026-12-24', 10), '2027-01-07');
  assert.equal(addWorkingDays('2027-01-02', 1), '2027-01-04');
  assert.equal(addWorkingDays('2027-01-08', 3), '2027-01-13');
  assert.throws(() => addWorkingDays('2027-02-30', 3), /Invalid calendar date/);
});

test('urgency includes today and the second upcoming weekday and excludes delivered orders', () => {
  assert.equal(urgencyFor('RECEIVED', '2027-01-08', TODAY), 'late');
  assert.equal(urgencyFor('ON_HOLD', TODAY, TODAY), 'at-risk');
  assert.equal(urgencyFor('RECEIVED', '2027-01-13', TODAY), 'at-risk');
  assert.equal(urgencyFor('RECEIVED', '2027-01-14', TODAY), 'on-track');
  assert.equal(urgencyFor('DELIVERED', '2026-12-30', TODAY), 'complete');
  assert.equal(urgencyFor('ISSUED', '2027-01-12', '2027-01-08'), 'at-risk');
});

test('seed quirks are preserved and priorities use effective deadline with stable ties', (t) => {
  const store = openStore(':memory:', TODAY);
  t.after(store.close);
  const { orders, priorities } = store.list();
  assert.equal(orders.length, 12);
  assert.equal(orders.filter((order) => order.customerName === 'Priya Nair').length, 2);
  assert.equal(store.detail('PT-1009').order.holdReason, null);
  assert.deepEqual(priorities.map(({ reference }) => reference), [
    'PT-1001', 'PT-1012', 'PT-1010', 'PT-1002', 'PT-1003', 'PT-1007', 'PT-1008', 'PT-1011', 'PT-1006',
  ]);
  assert.equal(priorities.find(({ reference }) => reference === 'PT-1007')?.source, 'customer');
  const actionable = orders.find(({ reference }) => reference === 'PT-1007')!;
  assert.equal(prioritize(Array.from({ length: 40 }, (_, i) => ({ ...actionable, reference: `PT-${1000 + i}` }))).length, 10);
});

test('reopening the database keeps changes and never resets the sample', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'papertrail-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const filename = join(folder, 'orders.sqlite');
  const store = openStore(filename, TODAY);
  try {
    store.change('PT-1009', { action: 'resume', actor: 'Test Operator', reason: null, expectedVersion: 0 });
  } finally {
    store.close();
  }
  const reopened = openStore(filename, TODAY);
  try {
    const { order, history } = reopened.detail('PT-1009');
    assert.equal(order.stage, 'DOCS_CHECKED');
    assert.equal(history[0].actor, 'Test Operator');
    assert.equal(reopened.list().orders.length, 12);
  } finally {
    reopened.close();
  }
});

test('HTTP validates changes, writes audit entries once and limits customer data', async (t) => {
  const store = openStore(':memory:', TODAY);
  const app = express();
  app.use('/api', createApi(store));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); store.close(); });
  await once(server, 'listening');
  const bound = server.address();
  assert.ok(bound && typeof bound === 'object');
  const base = `http://127.0.0.1:${bound.port}/api`;
  function post(path: string, body: unknown) {
    return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  const next = { action: 'advance', actor: '  Jordan  ', expectedVersion: 0 };
  const changeUrl = '/orders/PT-1003/changes';
  assert.equal((await post(changeUrl, { ...next, action: 'hold', reason: '  ' })).status, 400);
  assert.equal((await post(changeUrl, { ...next, action: 'resume' })).status, 409);
  assert.equal((await post('/orders/PT-1005/changes', { ...next, action: 'hold', reason: 'test' })).status, 409);

  const held = { ...next, action: 'hold', reason: '  Internal note  ' };
  assert.equal((await post(changeUrl, held)).status, 200);
  assert.equal((await post(changeUrl, held)).status, 409);
  assert.equal((await post(changeUrl, { ...next, expectedVersion: 1 })).status, 409);

  const lookup = await post('/track', { reference: ' pt-1003 ', email: '  MEI.TANAKA@example.com  ' });
  assert.equal(lookup.status, 200);
  assert.deepEqual(await lookup.json(), { reference: 'PT-1003', service: 'FINGERPRINT', stage: 'ON_HOLD', stageSince: TODAY });
  const wrongEmail = await post('/track', { reference: 'PT-1003', email: 'wrong@example.com' });
  const wrongReference = await post('/track', { reference: 'PT-9999', email: 'wrong@example.com' });
  assert.equal(wrongEmail.status, 404);
  assert.equal(wrongReference.status, 404);
  assert.deepEqual(await wrongEmail.json(), await wrongReference.json());

  assert.equal((await post(changeUrl, { ...next, action: 'resume', expectedVersion: 1 })).status, 200);
  const advanced = await post(changeUrl, { ...next, expectedVersion: 2, stage: 'DELIVERED' });
  assert.equal(advanced.status, 200);
  assert.equal((await advanced.json()).stage, 'DOCS_CHECKED');
  const { history } = store.detail('PT-1003');
  assert.deepEqual(history.map(({ action, actor }) => [action, actor]), [
    ['advance', 'Jordan'], ['resume', 'Jordan'], ['hold', 'Jordan'],
  ]);
  assert.equal(history[2].reason, 'Internal note');
  assert.ok(Number.isFinite(Date.parse(history[2].changedAt)));
});
