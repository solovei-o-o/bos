import edition from '../package.json' with {type:'json'}
import {canUse} from './market/policy.mjs'
import {leadBrief} from './lead-brief.mjs'
import {crewSchema} from './crew.mjs'
import {agentSchema} from './agents/schema.mjs'
import {accessSchema} from './identity/schema.mjs'
import {enterpriseSchema} from './erp/schema.mjs'
import {financeSchema} from './finance/schema.mjs'
import {pulse} from './finance/read.mjs'
import {funnelSchema} from './funnels.mjs'
import {lockerSchema} from './work/locker.mjs'
import {workSchema} from './work/events.mjs'
import {roomSchema} from './rooms/schema.mjs'
import {randomUUID} from 'node:crypto'
import {handleBuyerIngress,ingressActor,resolveSiteActor,resolveBuyerCabinet,buyerSources,buyerCampaignScope,buyerChannels,readAudit} from './core.mjs'

const fail=(status,code,message=code)=>Response.json({code,message},{status})
const id=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const text=(s,length)=>typeof s==='string'&&s.length<=length&&s.trim()===s&&!/[\p{C}<>]/u.test(s)
const only=(item,fields)=>item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).every(key=>fields.includes(key))
const defaults={tone:'violet',mark:'',revision:0}
const tones=['violet','mint','sky','rose','amber']
const getBrand=db=>db.prepare('SELECT tone,mark,revision FROM bos_identity WHERE singleton=1').get()??defaults
const now=()=>new Date().toISOString()
export function productSchema(db){
  roomSchema(db)
  financeSchema(db)
  enterpriseSchema(db)
  accessSchema(db)
  agentSchema(db)
  crewSchema(db)
  workSchema(db)
  lockerSchema(db)
  db.exec(`CREATE TABLE IF NOT EXISTS bos_link_checks(
    provider TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, checked_at TEXT NOT NULL, resources TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bos_identity(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL,
      tone TEXT NOT NULL, mark TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_link_targets(
      workspace_id TEXT NOT NULL, campaign_id TEXT NOT NULL PRIMARY KEY,
      original_url TEXT NOT NULL, destination TEXT NOT NULL, name TEXT NOT NULL,
      request_id TEXT NOT NULL, created_at TEXT NOT NULL, actor TEXT NOT NULL,
      UNIQUE(workspace_id,actor,request_id),
      FOREIGN KEY (campaign_id) REFERENCES lg_garage_campaigns(id));
    CREATE INDEX IF NOT EXISTS bos_link_workspace ON bos_link_targets(workspace_id,campaign_id);
    CREATE TRIGGER IF NOT EXISTS bos_on_received AFTER INSERT ON lg_leads
      WHEN NEW.is_test=0 AND length(NEW.campaign)=36 BEGIN
      INSERT OR IGNORE INTO lg_garage_campaign_leads(workspace_id,lead_id,campaign_id,submitted_at,confirmed_at,landing_variant)
      SELECT NEW.workspace_id,NEW.id,c.id,NEW.created_at,CASE WHEN NEW.confirmation_status='confirmed' THEN NEW.created_at END,NULL
      FROM lg_garage_campaigns c JOIN bos_link_targets t ON c.workspace_id=t.workspace_id AND t.campaign_id=c.id
      WHERE c.workspace_id=NEW.workspace_id AND c.source_id=NEW.source_id AND c.id=NEW.campaign AND c.archived_at IS NULL;
    END;
    CREATE TRIGGER IF NOT EXISTS bos_on_confirm AFTER UPDATE OF confirmation_status ON lg_leads
      WHEN NEW.is_test=0 AND NEW.confirmation_status='confirmed' AND OLD.confirmation_status!='confirmed' BEGIN
      UPDATE lg_garage_campaign_leads SET confirmed_at=NEW.updated_at
      WHERE workspace_id=NEW.workspace_id AND lead_id=NEW.id AND confirmed_at IS NULL
        AND campaign_id IN (SELECT campaign_id FROM bos_link_targets WHERE workspace_id=NEW.workspace_id);
    END;`)
  funnelSchema(db)
}

// One blank operating structure. No member is enrolled and no external
// traffic, billing, ad account or web form is activated by this step.
export function startSales(db,workspace,name,at){
  const exists=db.prepare('SELECT id FROM lg_projects WHERE workspace_id=? LIMIT 1').get(workspace)
  if(exists)return false
  const project=randomUUID(),team=randomUUID()
  db.prepare(`INSERT INTO lg_projects(id,workspace_id,name,niche,active,qualification_json,duplicate_window_days,created_at,updated_at)
        VALUES(?,?,?,'general',1,'[]',30,?,?)`).run(project,workspace,name,at,at)
  db.prepare('INSERT INTO lg_core_node_projects(workspace_id,project_id,node_id) VALUES(?,?,?)').run(workspace,project,'core')
  db.prepare('INSERT INTO lg_teams(id,workspace_id,name,active,created_at,updated_at) VALUES(?,?,?,1,?,?)').run(team,workspace,'Sales',at,at)
  for(const item of [{id:'',name:'Direct'},...buyerChannels]){
    const source=randomUUID()
    db.prepare(`INSERT INTO lg_sources(id,workspace_id,project_id,team_id,name,mode,zip_codes_json,active,created_at,updated_at)
        VALUES(?,?,?,?,?,'confirmation','[]',1,?,?)`).run(source,workspace,project,team,item.name,at,at)
    if(item.id)db.prepare('INSERT INTO lg_buyer_channel_sources(workspace_id,project_id,channel_id,source_id) VALUES(?,?,?,?)')
        .run(workspace,project,item.id,source)
  }
  return true
}

export function logOperation(db,actor,operation,stamp=now()){
  const add=db.prepare(`INSERT INTO lg_core_action_log
    (workspace_id,run_id,phase,actor_id,actor_name,app_role,channel,operation,http_status,created_at)
    VALUES(?,?,?,?,?,?,'site',?,?,?)`)
  const run=randomUUID()
  for(const phase of ['started','ok'])add.run(actor.workspaceId,run,phase,actor.userId,actor.label||'Owner',actor.appRole,operation,phase==='ok'?200:null,stamp)
}
export async function productHome(req,env){
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  const db=env.DB.handle,owner=actor.appRole==='owner',workspace=actor.workspaceId
  const doc=()=>db.prepare('SELECT at,revision,content FROM bos_documents ORDER BY revision DESC LIMIT 1').get()
  const snapshot=()=>{
    const row=doc(),d=JSON.parse(row.content)
    return {owner,demo:env.BOS_LOCAL_REHEARSAL||undefined,company:d.company,release:edition.version,brand:getBrand(db),
      documentRevision:row.revision,updatedAt:row.at,standards:['charter','policies','principles'].filter(key=>d[key]?.trim()).length}
  }
  if(req.method==='GET'){
    const search=new URL(req.url).search
    if(search==='?identity')return Response.json(snapshot())
    if(search==='?lead-brief'){
      if(!owner||actor.mobileGrant)return fail(403,'owner_only')
      if(!canUse(env,'leads'))return fail(404,'package_inactive')
      return Response.json(leadBrief(db,workspace),{headers:{'Cache-Control':'private, no-store'}})
    }
    // The spatial map uses only aggregates, never audit rows or provider names.
    const compact=new URL(req.url).search==='?space'
    if(compact&&!owner)return Response.json(snapshot())
    const activity=compact?undefined:await readAudit(env.DB,actor,{})
    await actor.validate(env.DB)
    const counts=owner?db.prepare(`SELECT
      (SELECT count(*) FROM lg_projects WHERE workspace_id=? AND active=1) projects,
      (SELECT count(*) FROM lg_sources WHERE workspace_id=? AND active=1) sources,
      (SELECT count(*) FROM lg_members WHERE workspace_id=? AND status='active') members,
      (SELECT count(*) FROM lg_leads WHERE workspace_id=? AND is_test=0) leads,
      (SELECT count(*) FROM lg_garage_campaigns WHERE workspace_id=? AND archived_at IS NULL) campaigns,
      (SELECT count(*) FROM lg_sold_orders s JOIN lg_leads l ON l.id=s.lead_id AND l.workspace_id=s.workspace_id
        WHERE s.workspace_id=? AND l.is_test=0) sold`).get(...Array(6).fill(workspace)):undefined
    const configs={
      google:!!env.TEAM_GOOGLE_CLIENT_ID&&!!env.TEAM_GOOGLE_CLIENT_SECRET,
      bot:!!db.prepare("SELECT 1 FROM ym_native_inbox WHERE kind='bot' AND item='current' LIMIT 1").get(),
      slack:!!env.BOS_SLACK_CLIENT_ID&&!!env.BOS_SLACK_CLIENT_SECRET&&!!env.BOS_SLACK_TEAM_ID,
      openai:!!env.BOS_OPENAI_CLIENT_ID,apple:!!env.BOS_APPLE_SERVICE_ID,clickup:!!env.LEADGEN_CLICKUP_CONFIG,
      sharedMail:!!env.LEADGEN_MS_MAIL_CLIENT_ID,whatsapp:!!env.LEADGEN_WA_PHONE_ID,
      calls:!!env.BOS_TURN_URLS,phone:!!(env.LEADGEN_SIP_ROUTES||env.LEADGEN_WEBRTC_GATEWAY),
      shift:!!env.LEADGEN_SHIFT_PROVIDER_KEYS,monitor:!!env.LEADGEN_PHONE_MONITOR_KEYS,recordings:!!env.VOICEMOM_API_KEY,
      telnyx:!!env.LEADGEN_TELNYX,webhooks:!!env.LEADGEN_WEBHOOK_HOSTS,conversions:!!(env.GARAGE_CONVERSION_ROUTES||env.META_LEAD_ADS_ROUTES),
      leadAds:!!env.META_LEAD_ADS_ROUTES,push:!!env.TEAM_PUSH,watch:!!env.TEAM_TRONGRID_KEY,
      eventsAuto:env.BOS_EVENT_DELIVERY==='enabled',adsAuto:env.BOS_CONVERSION_DELIVERY==='enabled',
      clickupAuto:env.BOS_CLICKUP_SYNC==='enabled',
      wallet:!!env.TEAM_REOWN_PROJECT_ID,model:!!env.ASTRA_API_KEY,
      intake:!!db.prepare('SELECT 1 FROM lg_intake_keys WHERE workspace_id=? AND active=1 LIMIT 1').get(workspace),
    }
    if(compact)return Response.json({...snapshot(),counts,configured:Object.values(configs).filter(Boolean).length})
    return Response.json({...snapshot(),counts,activity,finance:owner&&!actor.mobileGrant&&canUse(env,'finance')?pulse(db,workspace):undefined,configs:owner?configs:undefined})
  }
  if(!owner||req.method!=='POST')return fail(403,'owner_required')
  const body=await req.json().catch(()=>null)
  if(!only(body,['action','tone','mark','revision'])||!Number.isInteger(body.revision))return fail(422,'invalid_settings')
  await actor.validate(env.DB)
  return db.transaction(()=>{
    if(body.revision!==getBrand(db).revision)return fail(409,'stale')
    if(body.action==='identity'){
      if(!tones.includes(body.tone)||!text(body.mark,3)||!/^[\p{L}\p{N}]{0,3}$/u.test(body.mark))return fail(422,'invalid_identity')
      db.prepare(`INSERT INTO bos_identity(singleton,revision,tone,mark) VALUES(1,1,?,?) ON CONFLICT(singleton)
        DO UPDATE SET revision=revision+1,tone=excluded.tone,mark=excluded.mark`).run(body.tone,body.mark)
      logOperation(db,actor,'bos.identity')
    }else if(body.action==='prepare'){
      if(!canUse(env,'projects','leads','campaigns'))return fail(404,'package_inactive')
      if(!startSales(db,workspace,snapshot().company,now()))return fail(409,'already_prepared')
      logOperation(db,actor,'bos.setup')
    }else return fail(422,'invalid_settings')
    return Response.json(snapshot())
  }).immediate()
}

export function landingURL(input){
  if(!text(input,1536)||!input.startsWith('https://')||/\\|%0[ad]/i.test(input))return
  const url=URL.parse(input)
  if(!url||url.port||url.username||url.password||url.hash||url.protocol!=='https:'||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname)||
    /\.(?:internal|localhost|local|invalid|lan)$/.test(url.hostname))return
  // Marketing URLs can carry marketing dimensions, never contact details
  // or arbitrary OAuth query data. Caller-provided attribution is replaced.
  for(const [key,value] of url.searchParams){
    if(!/^(?:utm_(?:campaign|source|medium|term|content|id)|lang|ref|variant)$/i.test(key)||!text(value,140)||
       value.includes('@')||url.searchParams.getAll(key).length!==1)return
  }
  return url
}

export async function marketingLinks(req,env){
  const actor=await resolveSiteActor(req,env)
  const body=req.method==='GET'?null:await req.json().catch(()=>null)
  const buyer=await resolveBuyerCabinet(req,env.DB,actor)
  const db=env.DB.handle,sources=buyerSources(buyer),scope=buyerCampaignScope(buyer)
  await actor.validate(env.DB)
  const active=()=>db.prepare(`SELECT id,name,project FROM (${sources.sql}) WHERE active=1 ORDER BY project,name`).all(...sources.values)
  const links=()=>db.prepare(`SELECT c.id,c.source_id AS sourceId,c.hostname,c.name,c.revision,c.archived_at AS archivedAt,
            t.destination AS target,t.created_at AS createdAt,c.variant
      FROM lg_garage_campaigns c JOIN bos_link_targets t ON t.campaign_id=c.id AND t.workspace_id=c.workspace_id
      WHERE ${scope.sql} ORDER BY t.created_at DESC,c.id`).all(...scope.values)
  function view(){
    const campaigns=links()
    return {domains:[...new Set(campaigns.map(c=>c.hostname))],aduDomain:null,consultationDomain:null,
      campaigns,sources:active().map(source=>({...source,accepting:!!db.prepare('SELECT 1 FROM lg_intake_keys WHERE workspace_id=? AND source_id=? AND active=1').get(buyer.workspaceId,source.id)}))}
  }
  if(req.method==='GET')return Response.json(view())
  if(!['POST','PATCH'].includes(req.method))return fail(405,'method')
  return db.transaction(()=>{
    if(req.method==='PATCH'){
      if(!only(body,['id','revision','archived'])||!id.test(body.id)||typeof body.archived!=='boolean'||!Number.isInteger(body.revision))
        return fail(422,'bad_state')
      const found=links().find(row=>row.id===body.id)
      if(!found||found.revision!==body.revision)return fail(409,'stale')
      if(found.variant==='studio')return fail(409,'manage_in_studio')
      if(Boolean(found.archivedAt)!==body.archived){
        db.prepare('UPDATE lg_garage_campaigns SET archived_at=?,revision=revision+1 WHERE workspace_id=? AND id=? AND revision=?')
          .run(body.archived?now():null,buyer.workspaceId,found.id,body.revision)
        logOperation(db,actor,body.archived?'bos.tracker.pause':'bos.tracker.resume')
      }
      return Response.json(view())
    }
    if(!only(body,['name','sourceId','requestId','target'])||!id.test(body.requestId)||
       !text(body.name,110)||!body.name||!text(body.sourceId,160))return fail(422,'bad_campaign')
    const url=landingURL(body.target)
    if(!url)return fail(422,'invalid_landing')
    if(!active().some(s=>s.id===body.sourceId))return fail(403,'source_unavailable')
    const origin=url.href,existing=db.prepare('SELECT * FROM bos_link_targets WHERE workspace_id=? AND actor=? AND request_id=?')
      .get(buyer.workspaceId,actor.userId,body.requestId)
    if(existing){
      const match=links().find(c=>c.id===existing.campaign_id)
      if(existing.original_url!==origin||existing.name!==body.name||match?.sourceId!==body.sourceId)return fail(409,'reused_request')
      return Response.json(view())
    }
    const campaign=randomUUID()
    url.searchParams.set('cid',campaign)
    if(!url.searchParams.has('utm_source')&&buyer.channel)url.searchParams.set('utm_source',buyer.channel)
    if(!url.searchParams.has('utm_campaign'))url.searchParams.set('utm_campaign',body.name)
    db.prepare('INSERT INTO lg_garage_domains(hostname,workspace_id,active) VALUES(?,?,1) ON CONFLICT DO NOTHING')
      .run(url.hostname,buyer.workspaceId)
    if(!db.prepare('SELECT 1 FROM lg_garage_domains WHERE workspace_id=? AND hostname=? AND active=1').get(buyer.workspaceId,url.hostname))
      return fail(409,'domain_unavailable')
    db.prepare(`INSERT INTO lg_garage_campaigns(id,workspace_id,buyer_member_id,source_id,name,hostname,variant)
      VALUES(?,?,?,?,?,?,'external')`).run(campaign,buyer.workspaceId,buyer.membershipId,body.sourceId,body.name,url.hostname)
    db.prepare('INSERT INTO bos_link_targets VALUES(?,?,?,?,?,?,?,?)')
      .run(buyer.workspaceId,campaign,origin,url.href,body.name,body.requestId,now(),actor.userId)
    logOperation(db,actor,'bos.tracker.create')
    return Response.json(view(),{status:201})
  }).immediate()
}

// Private server integrations reuse the CRM's revocable, source-scoped
// bearer grants. The ad URL contains only cid and attribution fields.
export async function trafficIngress(req,env){
  if(req.method!=='POST'||req.headers.has('origin')||req.headers.has('cookie'))return fail(403,'server_only')
  const actor=await ingressActor(req,env.DB),grant=actor.sourceIntake
  const db=env.DB.handle,item=await req.json().catch(()=>null)
  if(!item||Array.isArray(item)||typeof item!=='object')return fail(422,'invalid_body')
  const visit=new URL(req.url).pathname==='/v1/visits'
  const cid=item.cid??(typeof item.campaign==='string'&&id.test(item.campaign)?item.campaign:null)
  const permitted=()=>db.prepare(`SELECT 1 FROM bos_link_targets t
      JOIN lg_garage_campaigns c ON c.workspace_id=t.workspace_id AND c.id=t.campaign_id
      JOIN lg_intake_keys k ON k.workspace_id=c.workspace_id AND k.source_id=c.source_id AND k.active=1
      JOIN lg_sources s ON s.workspace_id=c.workspace_id AND s.id=c.source_id AND s.active=1
      JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id AND p.active=1
      JOIN lg_teams g ON g.workspace_id=s.workspace_id AND g.id=s.team_id AND g.active=1
      WHERE t.workspace_id=? AND t.campaign_id=? AND c.archived_at IS NULL AND c.source_id=? AND c.variant!='studio'
        AND k.key_hash=? AND k.revision=?`).get(actor.workspaceId,cid,grant.sourceId,grant.keyHash,grant.revision)
  if(visit||'cid' in item||cid){
    if(typeof cid!=='string'||!id.test(cid)||!permitted())return fail(403,'campaign_unavailable')
  }
  if(!visit){
    if('cid' in item){
      if(item.campaign&&item.campaign!==cid)return fail(422,'ambiguous_campaign')
      item.campaign=cid
      delete item.cid
    }
    const body=JSON.stringify(item),headers=new Headers(req.headers)
    headers.set('content-length',String(Buffer.byteLength(body)))
    return handleBuyerIngress(new Request(new URL('/api/leadgen/ingress',req.url),{method:'POST',headers,body}),env.DB)
  }
  const dimensions=['utm_source','utm_medium','utm_content']
  if(!only(item,['cid','visitId','device','test',...dimensions])||typeof item.visitId!=='string'||!id.test(item.visitId)||
     !['mobile','desktop','tablet','unknown'].includes(item.device??'unknown')||
     ('test' in item&&typeof item.test!=='boolean')||
     dimensions.some(k=>k in item&&(!text(item[k],100)||!/^[\p{L}\p{N}.\/_ -]+$/u.test(item[k]))))
    return fail(422,'bad_visit')
  if(item.test)return Response.json({accepted:true,test:true,recorded:false})
  return db.transaction(()=>{
    if(!permitted())return fail(403,'campaign_unavailable')
    const at=now()
    const values=[actor.workspaceId,cid,item.visitId]
    const fields=[...dimensions.map(k=>item[k]??null),item.device??'unknown']
    const old=db.prepare('SELECT utm_source,utm_medium,utm_content,device FROM lg_garage_campaign_visits WHERE workspace_id=? AND campaign_id=? AND visit_id=?').get(...values)
    if(old){
      if(JSON.stringify(fields)!==JSON.stringify(Object.values(old)))return fail(409,'reused_visit')
      return Response.json({accepted:true,replayed:true})
    }
    db.prepare('INSERT INTO lg_garage_analytics_coverage(workspace_id,started_at) VALUES(?,?) ON CONFLICT DO NOTHING').run(actor.workspaceId,at)
    db.prepare(`INSERT INTO lg_garage_campaign_visits(workspace_id,campaign_id,visit_id,visited_at,utm_source,utm_medium,utm_content,device)
      VALUES(?,?,?,?,?,?,?,?)`).run(...values,at,...fields)
    return Response.json({accepted:true,replayed:false},{status:201})
  }).immediate()
}
