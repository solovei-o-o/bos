import type { Lead, Session } from '../leadgen/types'

// Desk supervisors use the same operator workspace as sales staff, without a line.
export function isDeskSupervisor(session: Pick<Session, 'appRole' | 'capabilities'>) {
  return session.appRole === 'manager' && session.capabilities?.includes('shift.read') === true
}

export function managerCanWorkLead(session: Session, lead: Pick<Lead, 'projectId' | 'operatorId'>) {
  if (session.role !== 'operator' || session.appRole !== 'manager' || !session.userId) return false
  if (session.projectIds) return session.projectIds.includes(lead.projectId)
  // Older session responses omit the desk list. Keep the original own/unassigned scope in that case.
  return !lead.operatorId || lead.operatorId === session.userId
}
