import {z} from 'zod';
import {maxQuestions,parseZapId} from '../lib/buyer-zapier.ts';
import {danFormReplacements} from './meta-lead-forms.ts';
import {RequestDenied} from './identity.ts';

const clean=(max:number)=>z.string().trim().min(1).max(max)
  .refine(text=>!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|cdk_[a-f0-9]{64}/i.test(text));

const settings=z.object({
  fullName:z.boolean(),lastName:z.boolean(),email:z.boolean(),zip:z.boolean(),
  attribution:z.boolean(),address:z.boolean(),questions:z.array(clean(256)).max(maxQuestions),
}).strict().refine(value=>new Set(value.questions.map(q=>q.toLowerCase())).size===value.questions.length);
const title=clean(120);
const ref={id:z.uuid(),revision:z.number().int().positive().safe()};
export const changeInput=z.discriminatedUnion('action',[
  z.object({action:z.literal('connect'),draft:z.object({title,settings,sourceId:clean(160),
    formId:z.string().regex(/^[1-9]\d{4,24}$/),zapId:z.string().max(512).transform(parseZapId).refine(Boolean)}).strict()}).strict(),
  z.object({action:z.literal('edit'),...ref,title,settings}).strict(),
  z.object({action:z.literal('remove'),...ref}).strict(),
  z.object({action:z.literal('clear'),...ref,receiptId:z.uuid()}).strict(),
]);
export const reviewInput=z.object({...ref,action:z.enum(['approve','pause'])}).strict();
export const failZap=(status:number,code:string,message:string):never=>{throw new RequestDenied(status,code,message)};
export const conflict=()=>failZap(409,'zap_changed','This Zap has changed. Refresh and try again.');
export const unavailable=()=>failZap(404,'zap_missing','This Zap is no longer available.');
export const selectedCabinet=(channel:string|null)=>channel??'personal';

// The caller cannot nominate a member or a target desk. Revalidate the stored
// relationship at receipt time, even when a Zap was copied into another account.
const predecessors=danFormReplacements.map(f=>
  "(z.form_id='"+f.id+"' AND z.project_id='"+f.projectId+"' AND z.intake_id='"+f.sourceId+
  "' AND r.form_id='"+f.previous+"' AND z.subid='the channel lead' AND z.workspace_id='leadgen-sites-v1' AND z.member_id='00000000-0000-4000-8000-68215698d875')").join(' OR ');

export const linkAccess=`EXISTS (
 SELECT 1 FROM lg_members m
 JOIN lg_sources s ON s.workspace_id=m.workspace_id AND s.id=z.source_id AND s.project_id=z.project_id AND s.active=1
 JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id AND p.active=1
 JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id AND t.active=1
 JOIN lg_sources target ON target.workspace_id=s.workspace_id AND target.project_id=p.id AND target.id=z.intake_id AND target.active=1
 JOIN lg_teams target_team ON target_team.workspace_id=s.workspace_id AND target_team.id=target.team_id AND target_team.active=1
 WHERE m.workspace_id=z.workspace_id AND m.id=z.member_id AND m.status='active' AND m.app_role IN ('affiliate','buying_head')
 AND s.project_id IN (SELECT value FROM json_each(m.project_ids_json))
 AND (
  (z.cabinet='personal' AND s.id=target.id
   AND EXISTS(SELECT 1 FROM lg_ops_partners b WHERE b.workspace_id=s.workspace_id AND b.project_id=p.id
     AND b.team_id=t.id AND b.source_id=s.id AND b.affiliate_member_id=m.id)
   AND NOT EXISTS(SELECT 1 FROM lg_buyer_channel_sources x WHERE x.workspace_id=s.workspace_id AND x.source_id=s.id))
  OR (z.cabinet='meta'
   AND EXISTS(SELECT 1 FROM lg_buyer_channel_members b WHERE b.workspace_id=s.workspace_id AND b.channel_id='meta' AND b.member_id=m.id)
   AND EXISTS(SELECT 1 FROM lg_buyer_channel_sources b WHERE b.workspace_id=s.workspace_id AND b.project_id=p.id
     AND b.channel_id='meta' AND b.source_id=s.id)
   AND (s.id=target.id OR (z.approval='registered' AND z.subid='the channel lead' AND z.workspace_id='leadgen-sites-v1' AND z.member_id='00000000-0000-4000-8000-68215698d875'
    AND NOT EXISTS(SELECT 1 FROM lg_buyer_channel_sources x WHERE x.workspace_id=s.workspace_id AND x.source_id=target.id)
    AND EXISTS(SELECT 1 FROM lg_buyer_report_sources r WHERE r.workspace_id=s.workspace_id AND r.project_id=p.id
     AND r.source_id=target.id AND r.channel_id='meta' AND r.subid=z.subid
     AND (r.form_id=z.form_id OR ${predecessors})))))
 ))`;

export const sourceKeyActive=`EXISTS (SELECT 1 FROM lg_intake_keys k WHERE k.workspace_id=z.workspace_id
  AND k.source_id=z.intake_id AND k.active=1)`;
