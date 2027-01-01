import {slack} from './slack/index.ts'
import {available as slackConfigured} from './slack/grant.ts'
import {loadSpaces} from './room-access.ts'
import {summary,careerPage,highlightChange} from './portrait.ts'
import {myMemory} from './privacy.ts'
import {outbox} from './outbox.ts'
import {polls} from './polls.ts'
import {folders} from './folders.ts'
import {spaces} from './spaces.ts'
import {readCommsUnread} from '../core-comms.ts'
import {watchChat} from './chat-events.ts'
import {orders} from './treasury/orders.ts'
import {accounts as treasury} from './treasury/accounts.ts'
import {file as apFile} from './payables/files.ts'
import {months} from './payables/months.ts'
import {processCase} from './payables/process.ts'
import {payables} from './payables/read.ts'
import {chatFile} from './messenger-file.ts'
import {messenger} from './messenger.ts'
import {control} from './control.ts'
import {arrival} from './return.ts'
import {googleDocuments} from './google-docs.ts'
import {chatSources} from './chat-sources.ts'
import {telegram} from './telegram.ts'
import {outcomes} from './outcomes.ts'
import {destinations} from '../../lib/team-navigation.ts';
import {tools,visibleTool,type Tool} from '../../lib/orbit-tools.ts';
import {devices} from './devices.ts';
import {routines} from './routines.ts';
import {companion,league} from './astra.ts';
import {requests as googleRequests,reviewGoogle} from './google-requests.ts'
import {identity} from './external-accounts.ts';
import {alertDevice,pushConfig} from './push.ts';
import {alerts} from './alerts.ts';
import {configuredLists} from '../clickup.ts';
import {workViews} from './work-views.ts';
import {workItems,workTime} from './work-items.ts';
import {workflows} from './workflows.ts'
import {taskDetails} from './task-details.ts';
import {reviewRoster} from './acceptance.ts';
import {garageChatStaffFence} from '../garage-chat-access.ts'
import {resume,revalidated} from './private-cache.ts'
import {deskRights} from './catalog.ts'
import {findRecords,getPreferences,savePreferences} from './navigation.ts';
import { z } from 'zod';
import type { ResolvedSiteActor } from '../accounts.ts';
import { daily } from './daily.ts';
import {nativeWindow,enterWindow} from './native-window.ts'
import {guide} from './guide.ts'
import {connectedAgent} from './connected-agent.ts'
import { hours } from './scores.ts';
import {frontier,frontierPulse} from './frontier.ts'
import { audit,context, forbidden,input,json,staff,unavailable,type Team,type TeamEnv } from './access.ts';
import {appleConfigured,icloud,icloudEvents} from './icloud.ts';
import {manageKeys} from './login-keys/webauthn.ts';
import {mirror} from './calendar-share/index.ts';
import { calendar,googleCalendar } from './calendar.ts';
import { connections } from './google.ts';
import { channels,messages,visibleRooms } from './messages.ts';
import { requestSummary,requests } from './requests.ts';
import { traffic } from './traffic.ts';
import { wallets } from './tron.ts';
import { directory,mail } from './workspace.ts';

async function desk(t:Team,env:TeamEnv){
  const {db,workspace,key}=t;
  const enabled=env.BOS_INSTALLED?.()
  const has=(id:string)=>!enabled||enabled.includes(id)
  const [rooms,finance,google,rights,preferences,direct,meetings,frontierStatus]=await Promise.all([
    has('chat')?channels(t):[],has('finance')?requestSummary(t):null,connections(t,env),
    deskRights(t,env),getPreferences(t),
    has('chat')&&t.actor.ownerMailboxKey?readCommsUnread(db,t.actor):undefined,
    !has('calendar')?{results:[]}:db.prepare(`SELECT id,title,starts,ends,link FROM lg_team_meetings
      WHERE workspace_id=? AND ends>? AND (member_id=? OR EXISTS(SELECT 1 FROM json_each(guests) WHERE value=?))
      ORDER BY starts ASC LIMIT 4`).bind(workspace,new Date().toISOString(),key,key)
      .all<{id:string;title:string;starts:string;ends:string;link:string|null}>(),
    frontierPulse(t,env),
  ]);
  // Resolve the same list allowlist as planning. Search never queries upstream or exposes importer configuration.
  const clickUpLists=has('plan')&&(t.actor.appRole==='owner'||t.actor.appRole==='admin')?
    configuredLists(env.LEADGEN_CLICKUP_CONFIG,workspace).map(({listId,name})=>({listId,name})):[];
  // A count for navigation only. Claiming and reading contact details are
  // separate operations and both revalidate the current project assignment.
  let consultations:number|undefined
  if(rights.garageInbox){
    const fence=garageChatStaffFence(t.actor,'project_id')
    consultations=await db.prepare(`SELECT count(*) AS pending FROM lg_doorway_callbacks
      WHERE workspace_id=? AND ${fence.sql} AND claimed_by IS NULL
      AND consent_at>strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')`)
      .bind(workspace,...fence.values).first<number>('pending')??0
  }
  // Interaction presets never grant access. The destination catalogue and
  // each service check the signed-in actor independently.
  const role=t.actor.membershipRole??t.actor.appRole
  const assistantTier=['owner','admin','devops','founder_assistant'].includes(role)?'control' as const:
    ['buying_head','sales_head','desk_supervisor','supervisor','shift_lead','project_manager','tech'].includes(role)?'lead' as const:'chat' as const
  const result={...rights,assistantTier,rehearsal:('BOS_LOCAL_REHEARSAL' in env&&env.BOS_LOCAL_REHEARSAL===true)||undefined,frontierStatus,consultations,key,grant:t.actor.membershipRevision??0,position:t.position,clickUpLists,name:t.name,department:t.department,approver:t.approver,
    rooms,finance,google,vault:false,icloud:appleConfigured(env),meetings:meetings.results,preferences,
    role:t.actor.appRole};
  // Native clients resolve named shortcuts using the browser's catalogue.
  // A link cannot grant a permission. The panel and each endpoint recheck it.
  const pages=destinations(t.actor,{...result,review:!!result.reviewScope})
  const toolLinks:Partial<Record<Tool,string>>={}
  for(const key of Object.keys(tools) as Tool[]){
    if(key==='clickup'&&!clickUpLists.length)continue
    const page=visibleTool(key,pages)
    if(page)toolLinks[key]=page.href
  }
  return {...result,...slackConfigured(env)&&!t.actor.mobileGrant?{slack:true}:null,toolLinks,chatEvents:has('chat')&&!!env.ASTRA_CHAT,dmUnread:direct?.chat}
}
import {spatial} from './spatial.ts'
export type Desk=Awaited<ReturnType<typeof desk>>;
export const redeemWindow=(req:Request,env:TeamEnv)=>enterWindow(req,env,desk)
export async function handleTeam(req:Request,db:D1Database,actor:ResolvedSiteActor,env:TeamEnv){
  const path=new URL(req.url).pathname.slice('/api/team/'.length);
  if(path==='login-keys')return json(await manageKeys(req,env,actor))
  if(path==='identity')return json(await identity(req,db,actor,env));
  const t=await context(db,actor,env);
  // Only the internal AP forms. Never grant the wallet, payment order, period or team permissions.
  if(t.assistantFinance&&(path==='payables'||path==='ap-document'))t.finance=true
  if(['desk','window','guide','chat-watch','chat-file','messenger','messages','spaces','poll','outbox','folders','chat-sources','portrait','timeline'].includes(path))
    await loadSpaces(t,path==='spaces'&&req.method==='POST')
  let data:unknown;
  switch(path){
    case 'frontier':return json(await frontier(req,t,env))
    case 'resume':return resume(req,t,env)
    case 'window':return nativeWindow(req,t,env,desk);
    case 'desk':if(req.method!=='GET')throw forbidden();data=await desk(t,env);break;
    case 'connected-agent':data=await connectedAgent(req,t,env);break;
    case 'arrival':data=await arrival(req,t,env);break;
    case 'chat-sources':data=await chatSources(req,t,env);break;
    case 'telegram':data=await telegram(req,t,env);break;
    case 'control':data=await control(req,t);break;
    case 'outcomes':data=await outcomes(req,t);break;
    case 'guide':data=await guide(req,t);break;
    case 'spatial':data=await spatial(req,t);break;
    case 'day':data=await daily(req,t,env);break;
    case 'hours':data=await hours(req,t);break;
    case 'devices':data=await devices(req,t,env);break;
    case 'routine':data=await routines(req,t);break;
    case 'companion':data=await companion(req,t);break;
    case 'league':data=await league(req,t);break;
    case 'alerts':data=await alerts(req,t,pushConfig(env)?.publicKey??null);break;
    case 'alert-device':data=await alertDevice(req,t,env);break;
    case 'preferences':data=await savePreferences(req,t);break;
    case 'work-views':data=await workViews(req,t);break;
    case 'work-items':data=await workItems(req,t);break;
    case 'work-time':data=await workTime(req,t);break;
    case 'workflows':data=await workflows(req,t,env);break;
    case 'task':data=await taskDetails(req,t);break;
    case 'find':data=await findRecords(req,t);break;
    case 'review-roster':data=await reviewRoster(req,t);break;
    case 'google-requests':data=await reviewGoogle(req,t,env);break;
    case 'staff':data=await staff(req,t,env);if(req.method==='GET')data={...data as object,googleRequests:await googleRequests(t,env)};break;
    case 'portrait':data=await summary(req,t);break;
    case 'timeline':data=await careerPage(req,t);break;
    case 'highlight':data=await highlightChange(req,t);break;
    case 'memory':data=await myMemory(req,t,!!env.BOS_AGENT_STAMP);break;
    case 'outbox':data=await outbox(req,t,env);break;
    case 'poll':data=await polls(req,t,env);break;
    case 'folders':data=await folders(req,t,env);break;
    case 'spaces':data=await spaces(req,t,env);break;
    case 'chat-watch':data=await watchChat(req,t,visibleRooms(t),env.ASTRA_CHAT);break;
    case 'chat-file':return await chatFile(req,t,env);
    case 'messenger':data=await messenger(req,t,env);break;
    case 'slack':data=await slack(req,t,env);break;
    case 'messages':data=await messages(req,t,env.ASTRA_CHAT);break;
    case 'ap-document':return apFile(req,t,env)
    case 'ap-period':data=await months(req,t);break
    case 'payables':data=req.method==='GET'?await payables(req,t):await processCase(req,t);break
    case 'finance':data=await requests(req,t);break;
    case 'payment-orders':data=await orders(req,t,env);break
    case 'treasury':data=await treasury(req,t,env);break
    case 'wallets':data=await wallets(req,t,env);break;
    case 'calendar':data=await calendar(req,t);break;
    case 'icloud':data=await icloud(req,t,env);break;
    case 'icloud-events':data=await icloudEvents(req,t,env);break;
    case 'google-mirror':data=await mirror(req,t,env);break;
    case 'google-docs':data=await googleDocuments(req,t,env);break;
    case 'google-events':data=await googleCalendar(req,t,env);break;
    case 'directory':data=await directory(req,t,env);break;
    case 'mail':data=await mail(req,t,env);break;
    case 'traffic':data=await traffic(req,t);break;
    case 'disconnect':{
      const p=await input(req,z.object({purpose:z.enum(['mail','calendar','mirror','directory','docs'])}).strict());
      await db.batch([
        db.prepare(`DELETE FROM lg_team_grants WHERE workspace_id=? AND member_id=? AND purpose=? AND ${t.fence.sql}`)
          .bind(t.workspace,t.key,p.purpose,...t.fence.values),
        audit(t,'google.disconnect',t.key,{purpose:p.purpose}),
        db.prepare(`DELETE FROM lg_team_login_state WHERE member_id=? AND purpose=? AND ${t.fence.sql}`)
          .bind(t.key,p.purpose,...t.fence.values),
      ]);
      data={ok:true};break;
    }
    default:throw unavailable();
  }
  await t.validate();
  return revalidated(req,t,env,data);
}
