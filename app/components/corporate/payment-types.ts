import type { FinanceCurrency } from './finance-types';

export const paymentCategories = ['payroll', 'media', 'other'] as const;
export type PaymentCategory = typeof paymentCategories[number];
export type PaymentFields = {
  title: string; nodeId: string; category: PaymentCategory; amountMinor: number; currency: FinanceCurrency;
  dueFrom: string; dueTo: string; note: string;
};
export type PlannedPayment = PaymentFields & {
  id: string; version: number; state: 'planned' | 'recorded' | 'cancelled';
  entryId: string | null; bookedOn: string | null; reference: string | null; reason: string;
};
export type PaymentCalendar = {
  from: string; to: string; page: number; more: boolean; rows: PlannedPayment[];
  totals: {currency: string; planned: number; recorded: number}[];
};
