import { FileText } from 'lucide-react';
import { stageLabels, urgencyLabels } from '../shared/orders.ts';
import type { Stage, Urgency } from '../shared/orders.ts';

export function Brand() {
  return <span className="brand"><span className="brand-icon"><FileText size={20} /></span>PaperTrail</span>;
}

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`pill stage-${stage.toLowerCase()}`}>{stageLabels[stage]}</span>;
}

export function UrgencyBadge({ urgency }: { urgency: Urgency }) {
  return <span className={`pill urgency-${urgency}`}><span className="dot" />{urgencyLabels[urgency]}</span>;
}

const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const historyTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
});

export const dateLabel = (date: string, full = false) => (full ? fullDate : shortDate).format(new Date(date));
export const timestampLabel = (value: string) => `${historyTime.format(new Date(value))} UTC`;

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, body?.error ?? 'Unable to reach PaperTrail. Try again.');
  }
  return response.json();
}

export function post<T>(path: string, body: object) {
  return request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
