import {resolveSiteActor,resolveBuyerCabinet,buyerSources} from './core.mjs'
import {available,current,permit,requireThat,validates,single,paragraph,one,uid,isId,time,stamp,command,rate} from './rooms/base.mjs'
import {funnelActive} from './funnels.mjs'

// Only structured content. No script, custom URL, markup, contact input,
// uploaded file, outgoing form endpoint or pixel can be set by an author.
function validateForm(f){
  const clean=(s,n,m)=>single(s,n,m)&&!/[<>]/u.test(s)
  requireThat(validates(f,['lang','layout','tone','title','intro','prompt','answers','cta'])&&
    one(f.lang,['uk','ru','he','en'])&&one(f.layout,['note','choice','steps'])&&
    one(f.tone,['violet','mint','sky','rose','amber'])&&clean(f.title,92,3)&&clean(f.cta,48,2)&&
    paragraph(f.intro,440,3)&&!/[<>]/u.test(f.intro)&&clean(f.prompt,92,3)&&
    Array.isArray(f.answers)&&f.answers.every(x=>clean(x,56,1))&&
    (f.layout==='note'?f.answers.length===0:f.answers.length>=2&&f.answers.length<=4)&&
    new Set(f.answers.map(x=>x.normalize('NFKC').toLowerCase())).size===f.answers.length)
}
function install(ctx,row,at){
  const {db,workspace:w}=ctx
  const campaign=uid(),url=new URL('/visit',ctx.env.LEADGEN_SITE_ORIGIN)
  url.searchParams.set('utm_source',row.channel||'partner')
  url.searchParams.set('utm_medium',row.medium)
  url.searchParams.set('utm_campaign','bos-'+campaign.slice(0,12))
  const original=url.href
  url.searchParams.set('cid',campaign)
  db.prepare('INSERT INTO lg_garage_domains(hostname,workspace_id,active) VALUES(?,?,1) ON CONFLICT DO NOTHING').run(url.hostname,w)
  current(db.prepare('SELECT 1 FROM lg_garage_domains WHERE workspace_id=? AND hostname=? AND active=1').get(w,url.hostname))
  db.prepare(`INSERT INTO lg_garage_campaigns(id,workspace_id,buyer_member_id,source_id,name,hostname,variant)
    VALUES(?,?,?,?,?,?,'studio')`).run(campaign,w,row.member,row.source,row.name,url.hostname)
  db.prepare('INSERT INTO bos_link_targets VALUES(?,?,?,?,?,?,?,?)').run(w,campaign,original,url.href,row.name,uid(),at,row.author)
  return campaign
}
const cols=`SELECT f.*,c.archived_at,t.destination FROM bos_funnels f
  LEFT JOIN lg_garage_campaigns c ON c.id=f.campaign AND c.workspace_id=f.workspace
  LEFT JOIN bos_link_targets t ON t.campaign_id=f.campaign AND t.workspace_id=f.workspace`
const common=['action','id','revision','requestId']
const actions=['save','submit','withdraw','delete','return','publish','pause','resume']
const changed=(db,row,set,...values)=>current(db.prepare(`UPDATE bos_funnels SET revision=revision+1,updated=?,${set}
  WHERE id=? AND revision=?`).run(time(),...values,row.id,row.revision).changes===1)
function publicOn(ctx){
  return !!ctx.db.prepare(`SELECT 1 FROM bos_reception WHERE singleton=1 AND enabled=1
    AND source IN (SELECT s.id ${funnelActive})`).get(ctx.workspace)
}
function ready(ctx,row,author=false){
  requireThat(publicOn(ctx),409,'visitor_disabled')
  const {db,workspace:w}=ctx
  const s=available(db.prepare('SELECT s.id,s.project_id p,s.team_id t'+funnelActive+' AND s.id=?').get(w,row.source))
  // Approval cannot turn a revoked team's pending work into a new release.
  if(author&&row.member!=='@owner'&&row.author!==ctx.staff.userId){
    const member=db.prepare(`SELECT app_role role,project_ids_json grants FROM lg_members
      WHERE workspace_id=? AND id=? AND user_id=? AND status='active'`).get(w,row.member,row.author)
    current(member)
    if(member.role!=='admin'){
      current(['affiliate','buying_head'].includes(member.role)&&JSON.parse(member.grants).includes(s.p))
      if(row.channel)current(db.prepare(`SELECT 1 FROM lg_buyer_channel_members
        WHERE workspace_id=? AND channel_id=? AND member_id=?`).get(w,row.channel,row.member))
    }
  }
  if(row.channel)current(db.prepare(`SELECT 1 FROM lg_buyer_channel_sources
    WHERE workspace_id=? AND project_id=? AND source_id=? AND channel_id=?`).get(w,s.p,s.id,row.channel))
  else current(db.prepare(`SELECT 1 FROM lg_ops_partners WHERE workspace_id=? AND project_id=? AND team_id=? AND source_id=?
    AND affiliate_member_id=? AND NOT EXISTS(SELECT 1 FROM lg_buyer_channel_sources WHERE workspace_id=? AND source_id=?)`)
    .get(w,s.p,s.t,s.id,row.member,w,s.id))
  if(row.campaign){
    const url=URL.parse(row.destination)
    current(url?.origin===ctx.env.LEADGEN_SITE_ORIGIN&&url.searchParams.get('cid')===row.campaign&&url.pathname==='/visit')
    current(db.prepare('SELECT 1 FROM lg_garage_domains WHERE workspace_id=? AND hostname=? AND active=1').get(w,url.hostname))
  }
}
function change(ctx,b,row){
  const {db,workspace:w,staff:a,buyer,sources,review}=ctx
  const act=b.action,at=time()
  requireThat(one(act,actions))
  permit(review?one(act,['return','publish','pause','resume']):one(act,['save','submit','withdraw','delete']))
  if(act==='save'&&b.id===undefined){
    requireThat(validates(b,['action','requestId','sourceId','form','name','medium'])&&
      single(b.name,100,2)&&!/[<>]/.test(b.name)&&one(b.medium,['paid_social','cpc','email','referral','organic']))
    validateForm(b.form)
    permit(sources.some(x=>x.id===b.sourceId))
    const id=uid()
    db.prepare(`INSERT INTO bos_funnels(id,workspace,author,author_label,member,channel,source,medium,name,updated)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id,w,a.userId,a.label||'Owner',buyer.membershipId,buyer.channel||'',b.sourceId,b.medium,b.name,at)
    db.prepare('INSERT INTO bos_funnel_versions(page,version,body,saved) VALUES(?,1,?,?)').run(id,JSON.stringify(b.form),at)
    return {id}
  }
  requireThat(isId(b.id)&&Number.isSafeInteger(b.revision))
  available(row)
  current(row.revision===b.revision)
  if(act==='save'){
    requireThat(validates(b,[...common,'form']))
    current(!row.pending)
    validateForm(b.form)
    changed(db,row,"head=head+1,note=''")
    db.prepare('INSERT INTO bos_funnel_versions(page,version,body,saved) VALUES(?,?,?,?)').run(row.id,row.head+1,JSON.stringify(b.form),at)
  }else if(act==='return'){
    requireThat(validates(b,[...common,'note'])&&single(b.note,240,2))
    current(row.pending)
    changed(db,row,'pending=0,note=?',b.note)
  }else if(act==='publish'){
    requireThat(validates(b,[...common,'version','confirm'])&&b.confirm===true)
    current(row.pending&&row.head===b.version)
    ready(ctx,row,true)
    const v=available(db.prepare('SELECT body FROM bos_funnel_versions WHERE page=? AND version=? AND published IS NULL').get(row.id,row.head))
    validateForm(JSON.parse(v.body))
    const campaign=row.campaign||install(ctx,row,at)
    db.prepare('UPDATE bos_funnel_versions SET published=?,reviewer=? WHERE page=? AND version=?').run(at,a.userId,row.id,row.head)
    changed(db,row,"campaign=?,pending=0,live=head,note=''",campaign)
  }else if(act==='pause'||act==='resume'){
    requireThat(validates(b,[...common,'confirm'])&&b.confirm===true)
    current(row.campaign&&Boolean(row.archived_at)===(act==='resume'))
    if(act==='resume')ready(ctx,row)
    current(db.prepare(`UPDATE lg_garage_campaigns SET archived_at=?,revision=revision+1
      WHERE workspace_id=? AND id=? AND variant='studio'`).run(act==='pause'?at:null,w,row.campaign).changes===1)
    changed(db,row,'live=live')
  }else if(act==='delete'){
    requireThat(validates(b,[...common,'confirm'])&&b.confirm===true)
    current(!row.pending&&!row.campaign)
    db.prepare('DELETE FROM bos_funnels WHERE id=?').run(row.id)
  }else{
    requireThat(validates(b,common))
    current(act==='submit'?!row.pending&&row.live!==row.head:row.pending)
    changed(db,row,"pending=?,note=''",act==='submit'?1:0)
  }
  return {id:row.id}
}

function snapshot(ctx,row,history){
  const {db,review}=ctx
  const version=review&&!row.pending?row.live:row.head
  const copy=available(db.prepare('SELECT body FROM bos_funnel_versions WHERE page=? AND version=?').get(row.id,version))
  const versions=review?[]:db.prepare(`SELECT version,saved,published FROM bos_funnel_versions WHERE page=? ORDER BY version DESC LIMIT 100`).all(row.id)
  const results=!row.campaign?[]:db.prepare(`SELECT v.version,
    (SELECT count(*) FROM lg_garage_campaign_visits WHERE workspace_id=? AND campaign_id=? AND landing_variant='v'||v.version) visits,
    (SELECT count(*) FROM lg_garage_campaign_leads WHERE workspace_id=? AND campaign_id=? AND landing_variant='v'||v.version) leads
    FROM bos_funnel_versions v WHERE v.page=? AND v.published IS NOT NULL ORDER BY v.version DESC LIMIT 100`)
    .all(ctx.workspace,row.campaign,ctx.workspace,row.campaign,row.id)
  let previous
  if(!review&&history?.id===row.id){
    const saved=available(db.prepare('SELECT body FROM bos_funnel_versions WHERE page=? AND version=?').get(row.id,history.version))
    previous={version:history.version,form:JSON.parse(saved.body)}
  }
  return {id:row.id,name:row.name,author:row.author_label,version,revision:row.revision,live:row.live,
    ownerDraft:row.member==='@owner',buyerId:review&&!row.channel?row.member:undefined,
    url:row.destination,paused:!!row.archived_at,pending:!!row.pending,sourceId:row.source,channel:row.channel,medium:row.medium,
    form:JSON.parse(copy.body),note:review?'':row.note,versions,results,previous}
}
export async function studio(req,env){
  const a=await resolveSiteActor(req,env)
  permit(!a.mobileGrant)
  const q=new URL(req.url).searchParams,review=q.has('review'),db=env.DB.handle
  requireThat(one(req.method,['GET','POST']),405,'method')
  requireThat([...q.keys()].every(k=>['channel','review','history','version'].includes(k)&&q.getAll(k).length===1))
  if(review)permit(a.appRole==='owner'&&!q.has('channel'))
  const history=q.has('history')?{id:q.get('history'),version:Number(q.get('version'))}:null
  if(history)requireThat(!review&&req.method==='GET'&&isId(history.id)&&Number.isSafeInteger(history.version))
  const buyer=review?null:await resolveBuyerCabinet(req,env.DB,a)
  const b=req.method==='GET'?null:await req.json().catch(()=>null)
  requireThat(req.method==='GET'||b&&isId(b.requestId))
  await a.validate(env.DB)
  const w=a.workspaceId
  return db.transaction(()=>{
    const scope=buyer&&buyerSources(buyer)
    const sources=review?db.prepare('SELECT s.id,s.name,p.name project'+funnelActive).all(w):
      db.prepare(`SELECT id,name,project FROM (${scope.sql}) WHERE active=1 ORDER BY project,name`).all(...scope.values)
    const ctx={env,db,staff:a,workspace:w,buyer,person:'studio/'+a.userId,sources,review}
    const where=review?'f.workspace=? AND (f.pending=1 OR f.live IS NOT NULL)':
      'f.workspace=? AND f.author=? AND f.channel=? AND f.source IN (SELECT value FROM json_each(?))'
    const params=review?[w]:[w,a.userId,buyer.channel||'',JSON.stringify(sources.map(s=>s.id))]
    let receipt
    if(b){
      rate(ctx,'studio',90)
      const row=isId(b.id)&&db.prepare(cols+' WHERE '+where+' AND f.id=?').get(...params,b.id)
      receipt=command(ctx,b,'funnel/'+(review?'review':buyer.channel||'personal'),()=>{
        const result=change(ctx,b,row)
        stamp(db,a,'studio.'+b.action)
        return result
      })
    }
    const rows=db.prepare(cols+' WHERE '+where+' ORDER BY f.pending DESC,f.updated DESC,f.id').all(...params)
    if(history)available(rows.some(row=>row.id===history.id))
    // Shared samples are exactly the active versions on this buyer's own sources.
    const shared=review?[]:db.prepare(`SELECT f.name,f.source sourceId,f.live version,v.body FROM bos_funnels f
      JOIN bos_funnel_versions v ON v.page=f.id AND v.version=f.live AND v.published IS NOT NULL
      JOIN lg_garage_campaigns c ON c.workspace_id=f.workspace AND c.id=f.campaign AND c.archived_at IS NULL
      WHERE f.workspace=? AND f.source IN (SELECT value FROM json_each(?)) AND f.channel=?
      ORDER BY v.published DESC LIMIT 60`).all(w,JSON.stringify(sources.map(s=>s.id)),buyer.channel||'')
      .map(({body,...fields})=>({...fields,form:JSON.parse(body)}))
    return Response.json({owner:a.appRole==='owner',receiving:publicOn(ctx),shared,sources,receipt,
      pages:rows.map(row=>snapshot(ctx,row,history))})
  }).immediate()
}
