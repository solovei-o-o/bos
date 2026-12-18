import {z} from 'zod';
import {zapMappings, type ZapSettings} from '../lib/buyer-zapier.ts';
import {failZap,linkAccess} from './zapier-access.ts';
import {privateHeaders} from './identity.ts';
import type {LeadgenActor} from './leadgen.ts';

const envelope={
  zapierConnection:z.uuid(),config:z.number().int().positive().safe(),facebookFormId:z.string().regex(/^[1-9]\d{4,24}$/),
};
const sample=z.object({...envelope,test:z.literal(true),fields:z.array(z.string().max(40)).max(32)}).strict();
const live=z.object({...envelope,test:z.literal(false),reviewOnly:z.literal(true)}).passthrough();
type Route={approval:string;projectId:string;subid:string;config:number;settings:string};
const invalid=()=>failZap(422,'buyer_input_invalid','Invalid form inputs.');
const changed=()=>failZap(409,'zapier_changed','Copy the latest settings from CRM.');
const validKey=`EXISTS(SELECT 1 FROM lg_intake_keys k WHERE k.workspace_id=z.workspace_id AND k.source_id=z.intake_id
  AND k.active=1 AND k.key_hash=? AND k.revision=?)`;

export async function resolveZapDelivery(db:D1Database,actor:LeadgenActor,payload:unknown){
  const key=actor.sourceIntake;
  if(!key||!('keyHash' in key)||actor.role!=='integration')return invalid();
  const data=z.discriminatedUnion('test',[sample,live]).parse(payload);
  const fields=[actor.workspaceId,data.zapierConnection,key.sourceId,data.facebookFormId];
  const where=`z.workspace_id=? AND z.id=? AND z.intake_id=? AND z.form_id=? AND ${linkAccess}`;
  const route=await db.prepare(`SELECT z.project_id AS projectId,z.approval,z.config,z.settings_json AS settings,z.subid
    FROM lg_buyer_zap_checks z WHERE ${where}`).bind(...fields).first<Route>();
  if(!route)return failZap(422,'zapier_source','Connection, form or source does not match.');
  if(route.approval==='paused')return failZap(409,'zapier_paused','Connection is paused.');
  const settings:ZapSettings=JSON.parse(route.settings);
  if(data.test){
    // Strict allowlist. Do not retain input values, even from a manually crafted sample.
    if(data.config!==route.config)return changed();
    const ids=zapMappings(settings).map(m=>m.name).filter(k=>data.fields.includes(k));
    if(ids.length!==data.fields.length||!ids.includes('facebook_form_id'))return invalid();
    const receiptId=crypto.randomUUID();
    const result=await db.prepare(`UPDATE lg_buyer_zap_checks AS z SET receipt_id=?,received_at=?,fields_json=?,revision=revision+1
      WHERE ${where} AND z.config=? AND z.approval<>'paused' AND ${validKey}`)
      .bind(receiptId,new Date().toISOString(),JSON.stringify(ids),...fields,route.config,key.keyHash,key.revision).run();
    if(!result.meta.changes)return changed();
    return {test:true as const,response:Response.json({test:true,receiptId},
      {headers:{...privateHeaders,'X-CRM-Zap-Test':'1'}})};
  }
  if(!['approved','registered'].includes(route.approval))return failZap(409,'zapier_pending','Route pending review.');
  // Publishing a draft in CRM must not interrupt an older copy of the code in Zapier.
  // Routing stays immutable. No request parameter can change the buyer, desk or source.
  const {zapierConnection,config,...body}=data;
  if(config>route.config)return changed();
  const questions=body.questionnaire;
  if(config===route.config&&(
    settings.questions.length===0?questions!==undefined:
      !Array.isArray(questions)||questions.length!==settings.questions.length||
      questions.some((q,i)=>q?.question!==settings.questions[i])
  ))return changed();
  const guard={sql:`EXISTS(SELECT 1 FROM lg_buyer_zap_checks z WHERE ${where} AND z.approval IN ('approved','registered')
    AND z.project_id=? AND z.subid=?)`,values:[...fields,route.projectId,route.subid]};
  const form={id:data.facebookFormId,sourceId:key.sourceId,projectId:route.projectId,questionnaire:questions!==undefined};
  return {test:false as const,body:{...body,subid:route.subid},actor:{...actor,sourceIntake:{...key,managed:{form,guard}}},
    async record(createdAt:string){
      await db.prepare(`UPDATE lg_buyer_zap_checks SET last_live_at=? WHERE workspace_id=? AND id=?
        AND (last_live_at IS NULL OR last_live_at<?)`).bind(createdAt,actor.workspaceId,zapierConnection,createdAt).run();
    }};
}
