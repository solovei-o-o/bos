import { buyingPath } from './buying';

export const buyerFinancePath = buyingPath + '/finance';

export type FinanceSource = { id: string; name: string; project: string; active: number };
export type FundingSource = { id: string; name: string; openingMinor:number; feeMinor:number; setupMinor:number; fundedMinor: number; spentMinor: number; balanceMinor: number };
export type FundingTopup = { id: string; fundingId: string; day: string; amountMinor: number };
export type DailySpend = {
  id: string; sourceId: string; fundingId: string; day: string; label: string; amountMinor: number; revision: number;
};
export type TrafficReportRow = { sourceId: string; label: string; spendMinor: number | null; leads: number };
export type BuyerFinance = {
  sources: FinanceSource[];
  funding: FundingSource[];
  topups: FundingTopup[];
  daily: DailySpend[];
  report: TrafficReportRow[];
  more: boolean;
};

export function formatTrafficReport(data: BuyerFinance, from: string, to: string) {
  const label = (day: string) => day.slice(8, 10) + '.' + day.slice(5, 7);
  const dates = from === to ? label(to)
    : from.slice(0, 7) === to.slice(0, 7) ? from.slice(8, 10) + '–' + label(to)
      : label(from) + '–' + label(to);
  const amount = (minor: number) => (minor / 100).toFixed(2).replace(/\.?0+$/, '') + '$';
  const lines = data.report.map(row => [
    row.label + ' ' + dates,
    'Spend - ' + (row.spendMinor === null ? '—' : amount(row.spendMinor)),
    'Leads - ' + row.leads,
    'CPL - ' + (row.spendMinor === null || !row.leads ? '—' : amount(Math.round(row.spendMinor / row.leads))),
  ].join('\n'));
  lines.push([
    'Total spend - ' + amount(data.report.reduce((total, row) => total + (row.spendMinor ?? 0), 0)),
    'Available ads budget - ' + (data.funding.length
      ? amount(data.funding.reduce((total, row) => total + row.balanceMinor, 0)) : '—'),
  ].join('\n'));
  return lines.join('\n\n');
}
