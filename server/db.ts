import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { CustomerStatus, HistoryEntry, OrdersResponse, SeedOrder } from '../shared/orders.ts';
import { describeOrder, OrderError, prioritize, transition } from './rules.ts';
import type { Change } from './rules.ts';

type StoredOrder = SeedOrder & { version: number };

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const sampleOrders = JSON.parse(readFileSync(new URL('./orders.json', import.meta.url), 'utf8')) as SeedOrder[];

export function openStore(filename: string, today: string) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS orders (
      reference TEXT PRIMARY KEY,
      customerName TEXT NOT NULL,
      email TEXT NOT NULL,
      service TEXT NOT NULL CHECK (service IN ('POLICE_CERT','APOSTILLE','FINGERPRINT')),
      receivedOn TEXT NOT NULL,
      stage TEXT NOT NULL CHECK (stage IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED','DELIVERED','ON_HOLD')),
      stageSince TEXT NOT NULL,
      neededBy TEXT,
      heldFrom TEXT,
      holdReason TEXT,
      version INTEGER NOT NULL DEFAULT 0,
      CHECK ((stage = 'ON_HOLD' AND heldFrom IS NOT NULL AND heldFrom IN ('RECEIVED','DOCS_CHECKED','SUBMITTED','ISSUED'))
        OR (stage <> 'ON_HOLD' AND heldFrom IS NULL AND holdReason IS NULL))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS order_history (
      id INTEGER PRIMARY KEY,
      reference TEXT NOT NULL REFERENCES orders(reference),
      action TEXT NOT NULL CHECK (action IN ('advance','hold','resume')),
      fromStage TEXT NOT NULL,
      toStage TEXT NOT NULL,
      reason TEXT,
      actor TEXT NOT NULL,
      changedAt TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS history_by_order ON order_history(reference, id);
  `);

  function transaction<T>(work: () => T): T {
    // Reserve the write lock before reading the current order version.
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  // Seed by unique reference so restarting the app preserves existing edits.
  transaction(() => {
    const insert = db.prepare(`
      INSERT INTO orders (reference, customerName, email, service, receivedOn, stage, stageSince, neededBy, heldFrom, holdReason)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(reference) DO NOTHING
    `);
    for (const row of sampleOrders) {
      insert.run(row.reference, row.customerName, normalizeEmail(row.email), row.service,
        row.receivedOn, row.stage, row.stageSince, row.neededBy, row.heldFrom, row.holdReason);
    }
  });

  const find = db.prepare('SELECT * FROM orders WHERE reference = ?');
  function getOrder(reference: string): StoredOrder {
    const row = find.get(reference) as StoredOrder | undefined;
    if (!row) throw new OrderError(404, 'Order not found.');
    return row;
  }

  return {
    close: () => db.close(),
    list(): OrdersResponse {
      const rows = db.prepare('SELECT * FROM orders ORDER BY reference').all() as unknown as StoredOrder[];
      const orders = rows.map((row) => describeOrder(row, today));
      return { today, orders, priorities: prioritize(orders) };
    },
    detail(reference: string) {
      const order = describeOrder(getOrder(reference), today);
      const history = db.prepare(`
        SELECT id, action, fromStage, toStage, reason, actor, changedAt
        FROM order_history WHERE reference = ? ORDER BY id DESC
      `).all(reference) as unknown as HistoryEntry[];
      return { order, history };
    },
    change(reference: string, change: Change) {
      // The stage update and its audit entry must succeed or roll back together.
      return transaction(() => {
        const previous = getOrder(reference);
        if (previous.version !== change.expectedVersion) {
          throw new OrderError(409, 'This order changed. Review its current stage and try again.');
        }
        const next = transition(previous, change);
        db.prepare(`UPDATE orders SET stage = ?, stageSince = ?, heldFrom = ?, holdReason = ?, version = version + 1
          WHERE reference = ?`).run(next.stage, today, next.heldFrom, next.holdReason, reference);
        db.prepare(`INSERT INTO order_history (reference, action, fromStage, toStage, reason, actor, changedAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(reference, change.action, previous.stage, next.stage,
          change.action === 'resume' ? previous.holdReason : next.holdReason, change.actor, new Date().toISOString());
        return describeOrder(getOrder(reference), today);
      });
    },
    lookup(reference: string, email: string): CustomerStatus | undefined {
      // Select only the fields a customer is allowed to see.
      return db.prepare(`SELECT reference, service, stage, stageSince FROM orders WHERE reference = ? AND email = ?`)
        .get(reference.trim().toUpperCase(), normalizeEmail(email)) as CustomerStatus | undefined;
    },
  };
}
