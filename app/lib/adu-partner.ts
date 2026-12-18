import { fieldTimeUtc } from './field-order.ts';

export const aduPartnerDesk = '00000000-0000-4000-8000-97acf235353a';
export const aduAppointmentKey = 'adu_appointment_time';
export const aduAppointmentZone = 'America/Los_Angeles';

export function aduAppointmentStart(value: unknown) {
  return typeof value === 'string' ? fieldTimeUtc(value, aduAppointmentZone) : null;
}

export type AduPartnerPreview = {
  zip: string | null;
  partner: {id: string; name: string} | null;
  available: boolean;
  state: 'draft' | 'ready' | 'sent' | 'legacy' | 'locked';
};

export type AduPartnerSend = {revision: number; zip: string; partnerId: string};
