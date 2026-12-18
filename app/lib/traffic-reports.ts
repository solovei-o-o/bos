import { buyingPath } from './buying.ts';

export const trafficReportsPath = buyingPath + '/traffic-reports';
export const trafficReviewPath = '/api/leadgen/traffic-review';
export const ownerOverviewPath = '/api/leadgen/owner-overview';
export const trafficIntakePath = buyingPath + '/traffic-intake';

export type TrafficLine = { sourceId: string; day: string; amountMinor: number; reportedLeads?: number };
export type TrafficReportInput = {
  from: string;
  to: string;
  timeZone: string;
  fundingId: string;
  topupDay: string;
  legacyTopupId?: string;
  topupMinor: number;
  feeMinor: number;
  setupMinor: number;
  lines: TrafficLine[];
  reason?: string;
};
export type TrafficSnapshot = Omit<TrafficReportInput, 'lines'> & {
  lines: (TrafficLine & {
    source: string;
    projectId: string;
    project: string;
    occurredAt: string;
    received: number;
    leadFrom: string;
    leadTo: string;
    cplMinor: number | null;
  })[];
  spendMinor: number;
  fundingName: string;
  openingMinor: number;
  balanceBeforeMinor: number;
  balanceAfterMinor: number;
};
export type TrafficEvent = {
  id: string;
  reportId: string;
  cabinet: string;
  kind: 'editing' | 'draft' | 'published' | 'cancelled' | 'reviewed';
  version: number;
  actorId: string;
  actorName: string;
  actorRole: string;
  occurredAt: string;
  data: TrafficSnapshot | null;
  seen?: number;
};
export type TrafficDocument = {
  reportId: string;
  pending: TrafficEvent | null;
  published: TrafficEvent | null;
  reviewed: boolean;
};
export type TrafficAgent = {
  id: string;
  name: string;
  cabinet: string;
  buyer: string;
  openingMinor: number;
  fundedMinor: number;
  feeMinor: number;
  setupMinor: number;
  spentMinor: number;
  balanceMinor: number;
};

// Read model for direct daily edits. No submitted report, customer, actor ID or payment identifiers.
export type SpendState = {
  amountMinor: number; day: string; label: string; project: string; source: string; agent: string;
};
export type SpendChange = {
  id: string; revision: number; actorName: string; actorRole: string; occurredAt: string; seen: boolean;
  before: SpendState; after: SpendState;
};
export type SpendChangePage = { items: SpendChange[]; nextBefore: number | null };
