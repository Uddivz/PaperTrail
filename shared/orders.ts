export const stages = ['RECEIVED', 'DOCS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'] as const;
export type WorkflowStage = (typeof stages)[number];
export type Stage = WorkflowStage | 'ON_HOLD';
export const stageLabels: Record<Stage, string> = {
  RECEIVED: 'Received', DOCS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted',
  ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold',
};

export const services = {
  POLICE_CERT: { label: 'Police certificate', days: 10 },
  APOSTILLE: { label: 'Apostille', days: 7 },
  FINGERPRINT: { label: 'Fingerprinting', days: 3 },
};
export type Service = keyof typeof services;
export type Urgency = 'late' | 'at-risk' | 'on-track' | 'complete';
export const urgencyLabels: Record<Urgency, string> = {
  late: 'Late', 'at-risk': 'At risk', 'on-track': 'On track', complete: 'Complete',
};

export interface SeedOrder {
  reference: string;
  customerName: string;
  email: string;
  service: Service;
  receivedOn: string;
  stage: Stage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: Exclude<WorkflowStage, 'DELIVERED'> | null;
  holdReason: string | null;
}

export interface Order extends SeedOrder {
  version: number;
  dueOn: string;
  urgency: Urgency;
}

export type Action = 'advance' | 'hold' | 'resume';
export interface HistoryEntry {
  id: number;
  action: Action;
  fromStage: Stage;
  toStage: Stage;
  reason: string | null;
  actor: string;
  changedAt: string;
}

export interface PriorityOrder {
  reference: string;
  deadline: string;
  source: 'customer' | 'service';
}

export interface OrdersResponse {
  today: string;
  orders: Order[];
  priorities: PriorityOrder[];
}

export interface CustomerStatus {
  reference: string;
  service: Service;
  stage: Stage;
  stageSince: string;
}
