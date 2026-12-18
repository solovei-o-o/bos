import {manualContactSql} from './manual-contact.ts';
import type {SharedComment} from '../lib/lead-comments.ts';

// A source sees status notes. Keep the lead's known identity and contact details
// in the office or assigned worker's channel, even if pasted into a shared note.
export function containsLeadContact(body:string,lead:Record<string,unknown>) {
  const normalized=(v:unknown)=>String(v??'').normalize('NFKC').toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const content=' '+normalized(body)+' ';
  const fullName=lead.first_name&&lead.last_name?String(lead.first_name)+' '+String(lead.last_name):'';
  const known=[lead.address,fullName].map(normalized).some(value=>value.length>=5&&content.includes(' '+value+' '));
  const digits=String(lead.phone??'').replace(/\D/g,'').slice(-10);
  const hasPhone=digits.length>=7&&body.replace(/\D/g,'').includes(digits);
  return known||hasPhone||/[^\s@]+@[^\s@]+\.[^\s@]+/u.test(body);
}

// The caller selects a lead or job through its existing grant. Correlating the
// notes in that same query keeps reassignment and consent checks atomic.
export function scopedCommentColumn(scope:'buyer'|'worker', record:'job'|'lead'=scope==='worker'?'job':'lead') {
  const alias=record==='job'?'j':'l', lead=record==='job'?'j.lead_id':'l.id';
  const available=record==='job'?"j.status!='completed'":manualContactSql('l');
  return `CASE WHEN ${available} THEN (SELECT json_group_array(json_object('body',body,'createdAt',created_at))
    FROM (SELECT c.body,c.created_at FROM lg_lead_comments c WHERE c.workspace_id=${alias}.workspace_id
      AND c.lead_id=${lead} AND c.audience IN ('shared','${scope}') ORDER BY c.created_at DESC,c.id DESC LIMIT 20))
    ELSE '[]' END AS shared_comments`;
}
export async function readWorkerComments(db:D1Database,workspaceId:string,leadId:string):Promise<SharedComment[]> {
  return (await db.prepare(`SELECT c.body,c.created_at AS createdAt FROM lg_lead_comments c
    JOIN lg_leads l ON l.workspace_id=c.workspace_id AND l.id=c.lead_id AND ${manualContactSql('l')}
    WHERE c.workspace_id=? AND c.lead_id=? AND c.audience IN ('shared','worker')
    ORDER BY c.created_at DESC,c.id DESC LIMIT 20`).bind(workspaceId,leadId).all<SharedComment>()).results;
}
