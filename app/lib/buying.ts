import type { QualificationAnswer, QualificationComment } from './lead-qualification';

export const buyingPath = '/api/leadgen/buying';

export const buyingPeriods = [
  'all', 'today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'last_year',
] as const;
export type BuyingPeriod = (typeof buyingPeriods)[number];

export const buyingPeriodLabels: Record<BuyingPeriod, string> = {
  all: 'All', today: 'Today', yesterday: 'Yesterday', this_week: 'This week', last_week: 'Last week',
  this_month: 'This month', last_month: 'Last month', this_year: 'This year', last_year: 'Last year',
};

export type BuyingMetrics = { spend: number | null; leads: number; valid: number; confirmed: number; sold: number };

export type BuyingCampaign = {
  id: string;
  name: string;
  project: string;
  projectId: string;
  channel: string;
  status: 'Active' | 'Paused';
  metrics: BuyingMetrics;
};

const confirmationStatuses = ['new', 'pending', 'not_started', 'contacting', 'callback', 'no_answer', 'confirmed', 'bypassed', 'rejected'] as const;
const qualityStatuses = ['invalid', 'out_of_area', 'unverified'] as const;
export const buyingLeadStatuses = [
  ...confirmationStatuses, 'sold', 'duplicate', ...qualityStatuses, 'blocked', 'consent_withdrawn', 'other',
] as const;
export type BuyingLeadStatus = (typeof buyingLeadStatuses)[number];

export { confirmationStatuses as buyingConfirmationStatuses, qualityStatuses as buyingQualityStatuses };

export type BuyingLead = {
  zipArea?:'covered'|'outside'|'missing'|'unavailable';
  id: string;
  reference: string;
  firstName: string;
  lastName: string;
  fullName: string;
  campaign: string;
  project: string;
  channel: string;
  funnel: string;
  manager: string | null;
  handoff: 'assigned' | 'in_progress' | 'completed' | null;
  quality: string;
  confirmation: string;
  status: BuyingLeadStatus;
  geo: string | null;
  questionnaireCount: number;
  receivedAt: string;
};

export type BuyingFunnel = {
  id: string;
  label: string;
  total: number;
  valid: number;
  confirmed: number;
  handedOff: number;
  sold: number;
};

export type BuyingLeadComments = {
  comments: QualificationComment[];
  qualification: { status: string; answers: QualificationAnswer[]; comments: QualificationComment[] };
  questionnaire: Array<{ question: string; answers: string[] }>;
  formComment: string | null;
};

export type BuyingTask = {
  id: string;
  title: string;
  detail: string;
  due: string;
  status: string;
  channel: string;
};

export type BuyingDesk = {
  viewer: { name: string };
  projects: Array<{ id: string; name: string }>;
  campaigns: BuyingCampaign[];
  leads: BuyingLead[];
  testLeads: Pick<BuyingLead, 'id' | 'campaign' | 'project' | 'quality' | 'receivedAt'>[];
  funnels: BuyingFunnel[];
  origins: (BuyingFunnel & {sourceId:string;source:string;projectId:string;project:string})[];
  tasks: BuyingTask[];
  page: { leads: number; tasks: number; totalLeads: number; moreLeads: boolean; moreTasks: boolean };
  range: { start: string; end: string } | { start: null; end: null };
  leadRange: { start: string | null; end: string | null };
  leadFilters: { geoOptions: string[]; hasUnknownGeo: boolean; statusOptions: BuyingLeadStatus[] };
};
