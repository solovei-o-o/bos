import {aduAppointmentKey,aduAppointmentStart,aduPartnerDesk} from '../lib/adu-partner.ts'
import {garageQualificationKey,garageDesk,garageZone} from '../lib/garage-visit.ts'
import {fieldTimeUtc} from '../lib/field-order.ts'
import {trackedDesks} from './desk-outcomes.ts'
import type {LeadgenActor} from './leadgen.ts'

export function bookedTime(project:string,raw:string){
  const answers=JSON.parse(raw||'{}')??{}
  if(project===aduPartnerDesk)return aduAppointmentStart(answers[aduAppointmentKey])
  const visit=answers[garageQualificationKey]
  if(project===garageDesk&&visit?.date&&visit?.window)return fieldTimeUtc(visit.date+'T'+visit.window,garageZone)
  return null
}

export const managerGrant=`m.workspace_id=l.workspace_id AND m.app_role='manager'
    AND m.status='active' AND EXISTS (SELECT 1 FROM lg_operator_grants g WHERE g.workspace_id=m.workspace_id
      AND g.user_id=m.user_id AND g.project_id=l.project_id AND g.active=1)`

// Use the authenticated appointment setter. Neither a later editor, an
// assignee nor the person posting a payment may take credit by changing a row.
export function bookingWrites(db:D1Database,a:LeadgenActor,id:string,at:string,
  proof:{kind:'qualification';mutation:string}|{kind:'scheduled';revision:number}){
  // A colleague can finish qualification after the original setter saved the
  // appointment. Only a server-issued event can supply the manager identity.
  // A pre-existing visit without a marker can predate this feature. A later
  // qualification alone does not establish who arranged it. Leave it for
  // admin review. An explicit Scheduled action is itself a booking.
  const setter=proof.kind==='scheduled'&&a.role==='operator'&&a.appRole==='manager'?a.userId:null
  const guard=proof.kind==='qualification'?
    `l.last_mutation_id=? AND l.confirmation_status='confirmed'`:
    `EXISTS(SELECT 1 FROM lg_sales_results r WHERE r.workspace_id=l.workspace_id AND r.lead_id=l.id
      AND r.updated_at=? AND r.updated_by=? AND r.meeting='scheduled' AND r.revision=?)`
  const args=proof.kind==='qualification'?[proof.mutation]:[at,a.userId,proof.revision]
  return [db.prepare(`INSERT INTO lg_sales_bookings
    (workspace_id,lead_id,project_id,manager_id,manager_name,recorded_by,basis,recorded_at)
    SELECT l.workspace_id,l.id,l.project_id,m.user_id,m.name,?,?,?
    FROM lg_leads l JOIN lg_members m ON ${managerGrant}
    WHERE l.workspace_id=? AND l.id=? AND l.project_id IN ${trackedDesks} AND l.is_test=0
      AND l.quality_status='valid' AND l.duplicate_of IS NULL AND m.user_id=coalesce((SELECT e.actor_id FROM lg_events e
        WHERE e.workspace_id=l.workspace_id AND e.lead_id=l.id
          AND e.type IN ('lead.answers','lead.qualify') AND json_extract(e.data_json,'$.appointmentEntered')=1
        ORDER BY e.occurred_at,e.id LIMIT 1),?) AND ${guard}
    ON CONFLICT(workspace_id,lead_id) DO NOTHING`).bind(a.userId,proof.kind,at,a.workspaceId,id,setter,...args)]
}
