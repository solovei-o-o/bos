import { aduPartnerDesk } from './adu-partner.ts';
import { garageDesk } from './garage-visit.ts';

export const usesDeskRotation=(projectId:string)=>projectId===garageDesk||projectId===aduPartnerDesk;
export const telnyxPhonePath = '/api/leadgen/phone/telnyx';
export const historyLineHeader = 'X-YM-History-Line';
export const telnyxSocketPath = '/api/leadgen/phone/telnyx-socket';
export const telnyxProviderPath = '/api/leadgen/phone/telnyx-provider';
export const telnyxPoolPath = '/api/leadgen/phone/telnyx/pool';
export const telnyxProviderId = '00000000-0000-4000-8000-bda215e4254f';

export type TelnyxOutboundPause = {until: string; reason: string};

export type TelnyxLine = {
  extension: string;
  number: string;
  projectId: string;
  project: string;
  nextOutbound?: boolean;
  rotationOnly?: boolean;
  outboundPause?: TelnyxOutboundPause;
  inboundOnly?: boolean;
  remaining: number;
  limit: number;
  used?: number;
  hourlyUsed?: number;
  hourlyLimit?: number;
  reviewAt?: string;
  resetAt: string | null;
};

export const telnyxOutcomes = ['ringing','answered','completed','missed','declined','busy','unavailable','failed','canceled'] as const;
export type TelnyxOutcome = (typeof telnyxOutcomes)[number];
export type TelnyxCall = {
  id: string;
  manager: string | null;
  extension: string;
  lineNumber: string;
  remoteNumber: string | null;
  leadId: string | null;
  projectId: string;
  project: string;
  direction: 'inbound' | 'outbound';
  outcome: TelnyxOutcome;
  offeredAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  seen: number;
  recording: number;
  voicemail: number;
  humanConfirmed?: number;
  callKind?: 'landing' | 'callback' | 'inbound' | null;
  forwardReason?: 'off_shift' | 'no_answer' | 'busy' | 'unavailable' | null;
  unavailableReason?: 'no_contact' | 'unreachable' | null;
  forwardUnavailableReason?: 'no_contact' | 'unreachable' | null;
  forwardAt?: string | null;
  forwardedFrom?: string | null;
  agentId?: string;
};

export type LeadCallSummary = { attempts:number; first:string|null; second:string|null; last:string|null };

export const isTelnyxMissed = (call: Pick<TelnyxCall,'direction'|'outcome'>) =>
  call.direction==='inbound' && ['missed','declined','busy','unavailable','failed'].includes(call.outcome);

export type TelnyxStats = {number:string;projectId:string;project:string;manager:string|null;inbound:number;outbound:number;answered:number;missed:number;talkSeconds:number};
