import { services, stages } from '../shared/orders.ts';
import type { Action, Order, PriorityOrder, SeedOrder, Urgency } from '../shared/orders.ts';

export class OrderError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function addWorkingDays(start: string, days: number): string {
  // UTC keeps date-only calculations stable across machine time zones and DST.
  const date = new Date(`${start}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== start) {
    throw new Error(`Invalid calendar date: ${start}`);
  }
  while (days > 0) {
    // Advance before counting so the receipt date is always day zero.
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days--;
  }
  return date.toISOString().slice(0, 10);
}

export function urgencyFor(stage: SeedOrder['stage'], dueOn: string, today: string): Urgency {
  if (stage === 'DELIVERED') return 'complete';
  if (dueOn < today) return 'late';
  if (dueOn <= addWorkingDays(today, 2)) return 'at-risk';
  return 'on-track';
}

export function describeOrder(order: SeedOrder & { version: number }, today: string): Order {
  const dueOn = addWorkingDays(order.receivedOn, services[order.service].days);
  return { ...order, dueOn, urgency: urgencyFor(order.stage, dueOn, today) };
}

export interface Change {
  action: Action;
  actor: string;
  reason: string | null;
  expectedVersion: number;
}

export function parseChange(body: unknown): Change {
  if (!body || typeof body !== 'object') throw new OrderError(400, 'Enter a valid order change.');
  const { action, actor, reason, expectedVersion } = body as Record<string, unknown>;
  if (action !== 'advance' && action !== 'hold' && action !== 'resume') {
    throw new OrderError(400, 'Choose advance, hold, or resume.');
  }
  if (typeof actor !== 'string' || !actor.trim() || actor.trim().length > 100) {
    throw new OrderError(400, 'Enter your name (1–100 characters).');
  }
  if (typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
    throw new OrderError(400, 'An order version is required. Refresh the order and try again.');
  }
  if (action === 'hold' && (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500)) {
    throw new OrderError(400, 'Enter a hold reason (1–500 characters).');
  }
  return { action, actor: actor.trim(), expectedVersion, reason: action === 'hold' ? (reason as string).trim() : null };
}

export function transition(order: SeedOrder, change: Change): Pick<SeedOrder, 'stage' | 'heldFrom' | 'holdReason'> {
  if (order.stage === 'DELIVERED') throw new OrderError(409, 'Delivered orders cannot be changed.');
  if (order.stage === 'ON_HOLD') {
    // A hold is a pause over a workflow stage. Resume restores that exact stage.
    if (change.action !== 'resume') throw new OrderError(409, 'Resume this order before making another change.');
    if (!order.heldFrom) throw new OrderError(409, 'This order is missing its previous stage.');
    return { stage: order.heldFrom, heldFrom: null, holdReason: null };
  }
  if (change.action === 'resume') throw new OrderError(409, 'Only an order on hold can be resumed.');
  if (change.action === 'hold') return { stage: 'ON_HOLD', heldFrom: order.stage, holdReason: change.reason };
  return { stage: stages[stages.indexOf(order.stage) + 1], heldFrom: null, holdReason: null };
}

export function prioritize(orders: Order[]): PriorityOrder[] {
  // Use the earlier actionable deadline and break ties by time in the current stage.
  return orders
    .filter(({ stage }) => stage !== 'DELIVERED' && stage !== 'ON_HOLD')
    .map((order) => {
      const customerDeadline = order.neededBy && order.neededBy < order.dueOn ? order.neededBy : null;
      return {
        reference: order.reference,
        deadline: customerDeadline ?? order.dueOn,
        source: customerDeadline ? 'customer' as const : 'service' as const,
        stageSince: order.stageSince,
      };
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline)
      || a.stageSince.localeCompare(b.stageSince) || a.reference.localeCompare(b.reference))
    .slice(0, 10)
    .map(({ reference, deadline, source }) => ({ reference, deadline, source }));
}
