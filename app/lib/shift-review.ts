/** Browser reports are best-effort UI diagnostics. Never use them for call quotas or billing. */
export const attemptSignalPath = '/api/leadgen/phone/attempt-signals'
export const shiftReviewPath = '/api/leadgen/admin/shift-review'
export const signalStages = ['pressed','sip_sent','blocked','fallback'] as const
export type SignalStage = typeof signalStages[number]
export const signalReasons = [
  'line_not_ready','phone_busy','local_guard','routing_interrupted','dial_interrupted',
  'aborted','browser_error','micUnsupported','micBlocked','micMissing','micBusy','micUnavailable',
  'lineTimeout','lineNetwork','lineRegistration','telnyx_limit','telnyx_contact_blocked',
  'telnyx_contact_timezone','telnyx_input','telnyx_forbidden','telnyx_pinned_unavailable',
  'telnyx_pinned_limit','telnyx_backup_unassigned','telnyx_outbound_paused','telnyx_unavailable',
] as const
export type SignalReason = typeof signalReasons[number]
export function safeSignalReason(value?: string): SignalReason {
  return signalReasons.find(option => option === value) ?? 'browser_error'
}
export const reviewDecisions = ['handled','no_return','spam','reopen'] as const
export type ReviewDecision = typeof reviewDecisions[number]

export type ReviewScope = {day:string;period?:string;projectId?:string;agentId?:string}
export type ReviewFilter = 'all'|'open'|'returned'|'otherLine'|'unreturned'|'reviewed'|'without'|'with'|'incomplete'
export type ReviewSection = 'missed'|'leads'|'notes'|'incidents'|'sources'|'intake'|'landing'|'forms'
export const reviewPageSize = 25
export type ReviewQuery = ReviewScope & {
  asOf?:string;view:ReviewSection;filter:ReviewFilter;search?:string;page:number;sourceId?:string;campaign?:string;formId?:string
  landing?:{id:string;variant:string|null}
}
export type NamedItem = {id:string;name:string}
export type ReviewSignal = {
  projectId:string;userId:string;stage:SignalStage;reason:SignalReason|null
  count:number;pressed:number;lastAt:string
}
export type LineActivity = {
  projectId:string;userId:string;number:string;provider:'telnyx'|'voicemom'
  outbound:number;answered:number;human:number;voicemail:number;pending:number
  inbound:number;missed:number;seconds:number;recordings:number;lastAt:string|null
}
export type ReviewLine = LineActivity & {
  quota:number|null;usage:number|null;hourlyLimit:number|null;hourlyUsed:number|null
  inboundOnly:boolean;pausedUntil:string|null;assigned:boolean
}
export type ReviewTotals = {
  leads:number;tests:number;withoutCall:number;incomplete:number;lastLead:string|null
  callers:number;unreturned:number;toCheck:number;sameLine:number;otherLine:number;unverifiedLine:number
  open:number;reviewed:number;unknown:number;misses:number
  notes:number;incidents:number
}
export type ReviewSummary = ReviewScope & {
  generatedAt:string;today:string;from:string;until:string;telnyx:boolean;signalsSince:string
  desks:NamedItem[];agents:NamedItem[];selectableAgentIds?:string[];lines:ReviewLine[];signals:ReviewSignal[];totals:ReviewTotals
}
export type ReviewEvent = {
  id:string;at:string;projectId:string;userId:string|null;phone:string|null;leadId:string|null;name:string|null
}
export type ReturnedCall = {provider:'telnyx'|'voicemom';line:string;userId:string;at:string;outcome:string;human:number;voicemail:number}
export type DirectionInfo = {
  line:string;outcome:string;direction:'inbound'|'outbound'
  forwardedFrom:string|null;forwardReason:string|null;forwardedAt:string|null;answeredAt:string|null;endedAt:string|null
  reason:string|null;firstReason:string|null
}
export type MissedEvent = ReviewEvent & DirectionInfo & {
  count:number;seen:number;revision:number;decision:ReviewDecision|null;reviewedAt:string|null;reviewer:string|null
  returned:ReturnedCall|null;returnLine:'sameLine'|'otherLine'|'unverifiedLine'|null
}
export type LeadEvent = ReviewEvent & {
  source:string;campaign:string;formId:string;formName:string|null;answers:number;firstDial:string|null;hasPhone:number;lastAgent:string|null
}
export type NoteEvent = ReviewEvent & {
  provider:'telnyx'|'voicemom';line:string;attempts:number;outcome:string;recording:number;voicemail:number
}
export type IncidentEvent = ReviewEvent & DirectionInfo
export type SourceDelivery = {
  id:string;projectId:string;source:string;campaign:string;formId:string;formName:string|null;count:number;lastAt:string|null
  withPhone:number;withAnswers:number;withCall:number;tests:number
}
type ReceiptCounts = {
  id:string;projectId:string;source:string;count:number;phones:number;answers:number;lastAt:string|null
}
export type FormStatus = ReceiptCounts & {
  formId:string;formName:string|null;tests:number;active:number;requiresAnswers:number|null
}
export type IntakeStatus = ReceiptCounts & {
  tests:number;active:number;keyActive:number|null;unresolved:number
  acceptedAt:string|null;errorAt:string|null;errorCode:string|null
}
export type LandingStatus = ReceiptCounts & {
  campaign:string;sourceId:string;hostname:string;variant:string|null;archivedAt:string|null
  visits:number;lastVisit:string|null;coverageSince:string|null;fullDay:number
}
export type ReviewPage<T> = {view:ReviewSection;rows:T[];total:number;page:number;generatedAt:string}
export type ReviewEntry = MissedEvent | LeadEvent | NoteEvent | IncidentEvent | SourceDelivery | IntakeStatus | LandingStatus | FormStatus
export type RouteLineCheck = {
  number:string;used:number;limit:number;hourlyUsed:number;hourlyLimit:number;hourlyResetAt:string|null;pausedUntil:string|null
  pair:{today:number;fortnight:number;dayLimit:number;fortnightLimit:number}|null
}
export type RouteCheck = {
  status:string;line?:string|null;pinned?:boolean;attempts14?:number;attemptsToday?:number;voicemailDays?:number;contactDay?:string;at:string
  limits?:{rotationOnly?:boolean;shared:boolean;dayLimit:number;fortnightLimit:number;contactZone:string;lines:RouteLineCheck[]
    customerResetAt:string;lineResetAt:string;ordinaryReviewAt?:string;telnyx14?:number;mom14?:number}
}
