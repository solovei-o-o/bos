export const financeKinds = ['revenue','media_spend','expense','accrual','settlement'] as const;
export type FinanceKind = typeof financeKinds[number];
export const financeCurrencies = ['USD','EUR','GBP','ILS','UAH','CAD','AUD'] as const;
export type FinanceCurrency = typeof financeCurrencies[number];
export type FinanceEntry = {
  id: string; nodeId: string; projectId: string | null; sourceId: string | null; kind: FinanceKind;
  amountMinor: number; currency: string; bookedOn: string; reference: string; settledOn: string | null; voided?: number;
};
export type FinanceMoney = {
  nodeId: string | null; projectId: string | null; sourceId: string | null; currency: string;
  revenue: number; media: number; expense: number; accrued: number; paid: number; due: number; result: number;
};
export type FinanceFunnel = {
  projectId: string; sourceId: string; leads: number; valid: number; confirmed: number; sales: number; costComplete: number;
};
export type ProfitRow = {
  currency:string; netMinor:number; revenueMinor:number; mediaMinor:number; expenseMinor:number; accruedMinor:number;
  marginBps:number|null;
};
export type ProfitSummary = {
  from:string; to:string; rows:ProfitRow[]; uncoveredLeads:number; evidenceHref:string;
};
export type FinanceReport = {
  corporateCash?: {currency:string; balanceMinor:number; lastDay:string; lastDeltaMinor:number; receipt:string}[];
  ownerCashReport?: {day:string;currency:string;received:number;advance:number;fee:number;sent:number;net:number;providerBalance:number};
  adPlanCoverage?: {currency:string;from:string;to:string;planned:number;covered:number;remaining:number}|null;
  adBalances:{nodeId:string;buyer:string;currency:string;balanceMinor:number;lastChange:string}[];
  profit:ProfitSummary;
  from: string; to: string; nodes: {id:string; title:string; parentId:string|null}[]; projects: {id: string; name: string; nodeId:string}[];
  sources: {id: string; name: string; projectId: string}[];
  money: FinanceMoney[]; totals: FinanceMoney[]; funnel: FinanceFunnel[];
  ledger: FinanceEntry[]; page: number; hasNext: boolean;
  open: FinanceEntry[]; openPage: number; hasNextOpen: boolean;
};

export const amountMinor = (value:string) => {
  if(!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value))return 0;
  const [integer,decimal='']=value.replace(',','.').split('.');
  return Number(integer)*100+Number(decimal.padEnd(2,'0'));
};
