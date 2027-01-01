import type {LeadCallSummary,TelnyxCall} from '../../lib/telnyx'
import type {DeskStatus} from '../../lib/desk-status'
import type {CommentAudience} from '../../lib/lead-comments'
export type Role = 'admin' | 'tech' | 'operator' | 'sales_head' | 'supervisor' | 'worker' | 'affiliate_manager' | 'affiliate' | 'team' | 'client' | 'finance'
export type AppRole = 'shift_lead' | 'owner' | 'admin' | 'buying_head' | 'tech' | 'manager' | 'sales_head' | 'supervisor' | 'worker' | 'affiliate_manager' | 'affiliate' | 'finance'
export type Session = { managed?:boolean; workspaceAssistant?:boolean; flexCard?:boolean; replica?:'office'|'crm'; primaryDesk?:string; chatgptLinked?:boolean; needsDotPairing?:boolean; membershipRole?:'desk_supervisor'|'founder_assistant'|'devops'|'project_manager'|'buying_head'; role: Role; appRole?: AppRole; userId?: string; tenantId?: string; scopeId?: string; label: string; csrfToken?: string; projectIds?: string[]; capabilities?: string[]; email?: string }
export type QualificationField = { key: string; label: string; type: 'text' | 'number' | 'boolean' | 'select'; required: boolean; options?: string[] }
export type Project = { id: string; name: string; niche: string; active: boolean; revision: number; qualificationFields: QualificationField[]; duplicateWindowDays?: number }
export type Team = { id: string; name: string; active: boolean; revision: number }
export type Source = { id: string; name: string; projectId: string; teamId: string; mode: 'confirmation' | 'direct'; formEnabled?: boolean; formId?: string; zipCodes: string[]; active: boolean; revision: number }
export type Client = { id: string; name: string; projectId: string; zipCodes: string[]; dailyCap: number; hourlyCap: number; timezone: string; workingHours: { days: number[]; start: string; end: string }; priority: number; active: boolean; revision: number }
export type Call = { id: string; leadId: string; outcome: string; operatorId?: string | null; operatorName?: string | null; durationSeconds?: number; note?: string; recordingUrl?: string; occurredAt?: string; createdAt: string }
export type Delivery = { id: string; leadId: string; clientId?: string; clientName?: string; state: string; status?: string; feedbackStatus?: string; outcome?: string; reason?: string; createdAt: string; updatedAt?: string; revision?: number }
export type LeadEvent = { id: string; type: string; leadId?: string; occurredAt?: string; createdAt?: string; data?: Record<string, unknown> }
export type LeadComment = { audience?:CommentAudience; id: string; body: string; authorId?: string; authorName: string; createdAt: string }
export type QuestionnaireAnswer = {question: string; answers: string[]}
export type Lead = {
  customerNumber?:number; cold?:boolean; bookedBy?:string; soldAt?:string; creditedTo?:string
  deskZip?:string; zipArea?:'David'|'Moran'|'outside'|'missing'|'unavailable'
  partnerStatus?:'assigned'|'in_progress'|'completed'; deskStatus?:DeskStatus; facebookInbound?:boolean; questionnaireCount?:number; hasFormComment?:boolean; questionnaire?:QuestionnaireAnswer[]; practiceJob?:string|null; id: string; projectId: string; teamId?: string; sourceId?: string; externalId: string; contactId?: string; firstName: string; lastName?: string; phone?: string; email?: string; zip?: string; address?: string; campaign?: string; creative?: string; subid?: string; qualityStatus: string; qualityReason?: string; isDuplicate?: boolean; duplicateOf?: string; confirmationStatus: string; operatorId?: string; consentWithdrawn?: boolean; consent?: { allowed: boolean } | null; answers?: Record<string, unknown>; createdAt: string; firstCallAt?: string; callbackAt?: string; isTest?: boolean; revision: number; tags?: string[]; comments?: LeadComment[]; calls?: Call[]; telnyxCalls?: TelnyxCall[]; callSummary?: LeadCallSummary; deliveries?: Delivery[]; events?: LeadEvent[] }
export type MetricRow = Record<string, unknown> & { id?: string; name?: string }
export type Report = { totals: Record<string, unknown>; byProject: MetricRow[]; byTeam: MetricRow[]; bySource: MetricRow[]; byClient: MetricRow[]; rejectionReasons: MetricRow[] }
export type Snapshot = { projects: Project[]; teams: Team[]; clients: Client[]; sources: Source[]; leads: Lead[]; deliveries: Delivery[]; calls: Call[]; events: LeadEvent[]; report: Report; operators?: Array<{ id: string; name: string; projectIds?: string[] }>; operatorGrants?: Array<{ operatorId: string; projectId: string; active: boolean | number }> }
export type Destination = { id: string; name: string; projectId: string; kind: 'delivery' | 'postback' | 'meta'; clientId?: string; sourceId?: string; endpoint?: string; active: boolean; revision: number; hasCredential: boolean; settings: { events: string[]; retrySafe: boolean; channel?: 'webhook' | 'email'; mailboxId?: string; recipient?: string; subject?: string; pixelId?: string; graphVersion?: string; mode?: 'website' | 'instant_forms' } }
export type Job = { id: string; eventId: string; kind: string; state: string; attempts: number; httpStatus?: number; errorCode?: string; nextAttemptAt?: string; createdAt: string; updatedAt: string }
export type Integrations = { destinations: Destination[]; jobs: Job[]; mailboxes?: Array<{ id: string; label: string; address: string }>; telephony?: { ready: boolean; reason?: string } }
export type Api = <T>(path: string, options?: RequestInit) => Promise<T>
export type ConfigKind = 'projects' | 'teams' | 'sources' | 'clients'
export type ConfigItem = Project | Team | Source | Client | Destination
