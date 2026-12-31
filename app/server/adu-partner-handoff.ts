import {aduAppointmentKey, aduAppointmentStart, aduAppointmentZone, aduPartnerDesk, type AduPartnerPreview, type AduPartnerSend} from '../lib/adu-partner.ts';
import {normalizeWorkerPhone, type FieldOrder} from '../lib/field-order.ts';
import {garageZipAddress} from '../lib/garage-visit.ts';
import {aduMemberScope as memberScope,readAreas,territoryRevisionSql} from './adu-territory-map.ts';
import {aduPartnerAreas, normalizeAduZip, retiredMoranZips} from './adu-partner-areas.ts';
import {RequestDenied} from './identity.ts';
import {manualContactAllowed, manualContactSql} from './manual-contact.ts';

type LeadRow = Record<string, unknown>;
type ProjectRow = Record<string, unknown>;
type QualificationField = {key: string; label: string; type: string; required: boolean; options?: string[]};
type Scope = {sql: string; args: (string|number|null)[]};
type Actor = {workspaceId: string; userId: string};
type Job = {id: string; status: string; report: string; worker: string|null; sentTo: string|null; zip: string|null; routed: number; workerActive: number};

export function aduWorkerOrderSql(alias: string) {
  const zip = `json_extract(${alias}.order_json,'$.aduPartner.zip')`;
  const moran = aduPartnerAreas[1];
  const recipients = aduPartnerAreas.map(({memberId,zips}) => `(${alias}.worker_member_id='${memberId}'
    AND ${zip} IN (${zips.map(value=>`'${value}'`).join(',')}))`).join(' OR ');
  const priorMoranAssignment = `(${alias}.worker_member_id='${moran.memberId}'
    AND ${zip} IN (${retiredMoranZips.map(value=>`'${value}'`).join(',')})
    AND EXISTS (SELECT 1 FROM lg_events sent WHERE sent.workspace_id=${alias}.workspace_id
      AND sent.lead_id=${alias}.lead_id AND sent.type='lead.partner-sent'
      AND json_extract(sent.data_json,'$.partner')='${moran.name}' AND json_extract(sent.data_json,'$.zip')=${zip}))`;
  const revision = `json_extract(${alias}.order_json,'$.aduPartner.territoryRevision')`;
  const request = `json_extract(${alias}.order_json,'$.aduPartner.sendId')`;
  // Read against the snapshot recorded at assignment, never the current map.
  // A ZIP in a later territory must not grant access to an old, unverified job.
  const snapshot = `(typeof(${revision})='integer' AND ${revision}>0 AND EXISTS(
    SELECT 1 FROM lg_adu_territories z, json_each(z.areas_json) partner, json_each(partner.value) code
    WHERE z.workspace_id=${alias}.workspace_id AND z.project_id=${alias}.project_id AND z.revision=${revision}
      AND partner.key=${alias}.worker_member_id AND code.value=${zip})
    AND EXISTS(SELECT 1 FROM lg_events sent WHERE sent.workspace_id=${alias}.workspace_id AND sent.lead_id=${alias}.lead_id
      AND sent.type='lead.partner-sent' AND json_extract(sent.data_json,'$.memberId')=${alias}.worker_member_id
      AND json_extract(sent.data_json,'$.sendId')=${request} AND json_extract(sent.data_json,'$.zip')=${zip}
      AND json_extract(sent.data_json,'$.territoryRevision')=${revision}))`;
  const authorized=`CASE WHEN ${revision} IS NULL THEN (${recipients} OR ${priorMoranAssignment}) ELSE ${snapshot} END`;
  return `(${alias}.project_id<>'${aduPartnerDesk}' OR
    (${alias}.created_by='service:sales-training' AND ${alias}.lead_id LIKE 'sales-practice/%') OR
    (json_extract(${alias}.order_json,'$.aduPartner.memberId')=${alias}.worker_member_id AND (${authorized})))`;
}

function savedAnswers(lead: LeadRow): Record<string, unknown> {
  return JSON.parse(String(lead.answers_json ?? '{}')) ?? {};
}

function qualifiedOrder(lead: LeadRow, project: ProjectRow, zip: string): {location: string; order: FieldOrder}|null {
  if (!project.active || lead.is_test || lead.quality_reason==='review_required' ||
      lead.confirmation_status!=='confirmed' || !manualContactAllowed(lead) ||
      !String(lead.first_name ?? '').trim() || !normalizeWorkerPhone(String(lead.phone ?? ''))) return null;
  const answers = savedAnswers(lead);
  const startsAt = aduAppointmentStart(answers[aduAppointmentKey]);
  const fields: QualificationField[] = JSON.parse(String(project.qualification_json ?? '[]'));
  const valid = (field: QualificationField) => {
    const value = answers[field.key];
    if (field.type==='boolean') return typeof value==='boolean';
    if (field.type==='number') return typeof value==='number' && Number.isFinite(value);
    return typeof value==='string' && !!value.trim() && (field.type!=='select' || !!field.options?.includes(value));
  };
  if (normalizeAduZip(answers.property_zip)!==zip || fields.some(field=>field.required&&!valid(field))) return null;
  const address = typeof answers.property_address==='string' ? answers.property_address.trim() : '';
  if (!address) return null;
  const embeddedZip = /\b(\d{5})(?:-\d{4})?(?:[\s,]+(?:USA|US|United States))?$/i.exec(address)?.[1];
  const location = embeddedZip ? address : address+', '+zip;
  if ((embeddedZip && embeddedZip!==zip) || !garageZipAddress(embeddedZip ? address.replace(/[\s,]+(?:USA|US|United States)$/i,'') : location)) return null;
  const notes = fields.filter(field=>valid(field)&&!['property_address','property_zip'].includes(field.key)).map(field=>{
    const value = answers[field.key];
    return field.label+': '+(typeof value==='boolean' ? (value?'Yes':'No') : String(value).trim());
  }).join('\n');
  return {location, order:{company:'ADU',pdl:'',workType:'Consultation',notes,startsAt,endsAt:null,timeZone:aduAppointmentZone}};
}

function readJob(db: D1Database, lead: LeadRow) {
  return db.prepare(`SELECT j.id,j.status,j.report,j.worker_member_id AS worker,
    json_extract(j.order_json,'$.aduPartner.memberId') AS sentTo,json_extract(j.order_json,'$.aduPartner.zip') AS zip,
    ${aduWorkerOrderSql('j')} AS routed,
    EXISTS(SELECT 1 FROM lg_members m WHERE m.workspace_id=j.workspace_id AND m.id=j.worker_member_id AND ${memberScope('m')}) AS workerActive
    FROM lg_field_jobs j WHERE j.workspace_id=? AND j.lead_id=? AND j.project_id=?`)
    .bind(lead.workspace_id,lead.id,aduPartnerDesk).first<Job>();
}

export async function previewAduPartner(db: D1Database, lead: LeadRow, project: ProjectRow, rawZip: string|null): Promise<AduPartnerPreview> {
  const zip = normalizeAduZip(rawZip ?? savedAnswers(lead).property_zip);
  const area = zip ? (await readAreas(db,String(lead.workspace_id))).areas.find(a=>a.zips.includes(zip)) : undefined;
  const [job, active] = await Promise.all([readJob(db,lead),area ? db.prepare(`SELECT m.id FROM lg_members m
    WHERE m.workspace_id=? AND m.id=? AND ${memberScope('m')}`).bind(lead.workspace_id,area.memberId).first() : null]);
  const sent = job?.sentTo ? aduPartnerAreas.find(a=>a.memberId===job.sentTo) : undefined;
  if (sent && job?.worker===sent.memberId && job.routed) {
    return {zip:job.zip,partner:{id:sent.memberId,name:sent.name},available:!!job.workerActive,state:'sent'};
  }
  const legacy = !!job && !job.sentTo && job.status==='assigned' && !job.report;
  const ready = !!(zip && area && active && qualifiedOrder(lead,project,zip)?.order.startsAt);
  return {zip,partner:area?{id:area.memberId,name:area.name}:null,available:!!active,
    state:job&&!legacy?'locked':ready?'ready':legacy?'legacy':'draft'};
}

export async function sendAduPartner(db: D1Database, actor: Actor, lead: LeadRow, project: ProjectRow, scope: Scope, input: AduPartnerSend) {
  const zip = normalizeAduZip(savedAnswers(lead).property_zip);
  if (!zip || input.zip!==zip)
    throw new RequestDenied(409,'adu_partner_zip_mismatch','Партнёр или ZIP изменился. Проверьте сохранённую квалификацию.');
  const ticket = qualifiedOrder(lead,project,zip);
  if (!ticket) throw new RequestDenied(422,'adu_partner_incomplete','Проверьте статус и обязательные данные квалификации.');
  const [existing,coverage]=await Promise.all([readJob(db,lead),readAreas(db,actor.workspaceId)]);
  const matches = (job: Job|null) => job?.sentTo===input.partnerId && job.worker===input.partnerId && job.zip===zip && !!job.routed;
  if (matches(existing)) return {sent:true,replayed:true};
  const area = coverage.areas.find(a=>a.zips.includes(zip));
  if (!area || area.memberId!==input.partnerId)
    throw new RequestDenied(409,'adu_partner_zip_mismatch','Партнёр или ZIP изменился. Проверьте сохранённую квалификацию.');
  if (!ticket.order.startsAt) throw new RequestDenied(422,'adu_partner_incomplete','Укажите корректную дату и время встречи по Лос-Анджелесу.');
  if (input.revision!==lead.revision) throw new RequestDenied(409,'leadgen_revision_conflict','Карточка изменилась. Обновите данные.');
  const sendId=crypto.randomUUID(),at=new Date().toISOString();
  const assignment = {memberId:area.memberId,zip,sendId,...(coverage.revision?{territoryRevision:coverage.revision}:{})};
  const order = JSON.stringify({...ticket.order,aduPartner:assignment});
  const written = `EXISTS(SELECT 1 FROM lg_field_jobs j WHERE j.workspace_id=lg_leads.workspace_id AND j.lead_id=lg_leads.id
    AND json_extract(j.order_json,'$.aduPartner.sendId')=?)`;
  const params = [actor.workspaceId,String(lead.id),sendId];
  const [change] = await db.batch([
    db.prepare(`INSERT INTO lg_field_jobs (id,workspace_id,lead_id,project_id,worker_member_id,order_json,title,location,status,report,revision,created_by,created_at,updated_at)
      SELECT ?,l.workspace_id,l.id,l.project_id,m.id,?,'ADU consultation',?,'assigned','',1,?,?,?
      FROM lg_leads l JOIN lg_projects p ON p.workspace_id=l.workspace_id AND p.id=l.project_id AND p.active=1 AND p.revision=?
      JOIN lg_members m ON m.workspace_id=l.workspace_id AND m.id=? AND ${memberScope('m')}
      WHERE l.workspace_id=? AND l.id=? AND l.project_id=? AND l.revision=? AND l.is_test=0 AND l.quality_reason IS NOT 'review_required'
        AND l.confirmation_status='confirmed' AND ${manualContactSql('l')} AND ${scope.sql}
        AND ${territoryRevisionSql}=?
      ON CONFLICT(workspace_id,lead_id) DO UPDATE SET worker_member_id=excluded.worker_member_id,external_worker_name=NULL,
        order_json=excluded.order_json,title=excluded.title,location=excluded.location,revision=lg_field_jobs.revision+1,updated_at=excluded.updated_at
      WHERE lg_field_jobs.project_id=excluded.project_id AND lg_field_jobs.status='assigned' AND lg_field_jobs.report=''
        AND json_extract(lg_field_jobs.order_json,'$.aduPartner') IS NULL`)
      .bind(crypto.randomUUID(),order,ticket.location,actor.userId,at,at,project.revision,area.memberId,
        actor.workspaceId,lead.id,aduPartnerDesk,input.revision,...scope.args,actor.workspaceId,aduPartnerDesk,coverage.revision),
    db.prepare(`UPDATE lg_leads SET revision=revision+1,updated_at=? WHERE workspace_id=? AND id=? AND ${written}`).bind(at,...params),
    db.prepare(`INSERT INTO lg_events(id,workspace_id,lead_id,type,data_json,actor_id,occurred_at)
      SELECT ?,workspace_id,id,'lead.partner-sent',?,?,? FROM lg_leads WHERE workspace_id=? AND id=? AND ${written}`)
      .bind(crypto.randomUUID(),JSON.stringify({partner:area.name,...assignment}),actor.userId,at,...params),
  ]);
  if (change.meta.changes) return {sent:true,replayed:false};
  if (matches(await readJob(db,lead))) return {sent:true,replayed:true};
  throw new RequestDenied(409,'adu_partner_unavailable','Заявка изменилась или партнёр недоступен. Обновите карточку.');
}
