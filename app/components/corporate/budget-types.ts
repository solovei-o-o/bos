import type { FinanceCurrency } from './finance-types.ts';

export const targetFields = ['revenue','media','expense','accrued'] as const;
export type BudgetField = typeof targetFields[number];
export type BudgetTargets = Record<BudgetField,number|null>;
export type BudgetValues = BudgetTargets & {
  title:string;nodeId:string|null;projectId:string|null;sourceId:string|null;
  startDate:string|null;endDate:string|null;currency:FinanceCurrency|null;assumptions:string;
};
export type BudgetStatus = 'draft'|'submitted'|'approved';
export type BudgetAction = 'create'|'save'|'submit'|'approve'|'return'|'revise';
export type BudgetVersion = BudgetValues & {
  planId:string;version:number;status:BudgetStatus;action:BudgetAction;
  actorRole:string;actorLabel:string;decisionNote:string;createdAt:string;
};
export type BudgetDesk = {
  plans:Pick<BudgetVersion,'planId'|'version'|'title'|'status'|'currency'|'startDate'|'endDate'>[];page:number;hasNext:boolean;
  selected:BudgetVersion|null;latestVersion:number|null;approvedVersion:number|null;
  history:Pick<BudgetVersion,'action'|'status'|'version'|'actorRole'|'actorLabel'|'createdAt'|'decisionNote'>[];
  historyPage:number;moreHistory:boolean;
  actual:{through:string;values:BudgetTargets;unallocatedMedia:boolean;resultMinor:number|null}|null;
  nodes:{id:string;title:string}[];projects:{id:string;name:string}[];sources:{id:string;name:string;projectId:string}[];
  canDraft:boolean;canApprove:boolean;
};
