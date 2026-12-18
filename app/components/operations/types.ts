import type {SharedComment} from '../../lib/lead-comments'
import type {FieldOrder} from '../../lib/field-order'
import type { AppRole, Lead, QualificationField } from '../leadgen/types'

export type OpsProject = { id: string; name: string; active: boolean; qualificationFields: QualificationField[] }
export type OpsPerson = { id: string; userId?: string | null; name: string; appRole: AppRole; projectIds: string[]; linkedProjectIds?:string[] }
export type FieldJob = { sharedComments?:SharedComment[]; customerName?:string; id: string; leadId: string; projectId: string; workerId: string|null; externalWorkerName?:string|null; order?:FieldOrder|null; status: 'assigned' | 'in_progress' | 'completed'; title: string; location: string; report: string; revision: number; createdAt: string; updatedAt: string }
export type OpsPartner = { id: string; projectId: string; affiliateMemberId: string; managerMemberId: string | null; teamId: string; sourceId: string; name: string; sourceName: string; active: boolean; ownedByViewer?: boolean; createdAt: string }
export type OpsLead = Omit<Lead, 'firstName' | 'externalId'> & { firstName?: string; externalId?: string; hasJob?: boolean; sharedComments?:SharedComment[] }
export type OpsData = { projects: OpsProject[]; leads: OpsLead[]; people: OpsPerson[]; jobs: FieldJob[]; partners: OpsPartner[]; truncated?: boolean; totals: { leads: number; openJobs: number; activePartners: number }; paging: { page: number; sourcePage: number; more: boolean; moreSources: boolean }; managerActivity: Array<{ id: string; name: string; received: number; confirmed: number; rejected: number; contacted: number }> }
