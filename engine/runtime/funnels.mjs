// A visitor can only read the active, reviewed copy. The author, notes,
// channel grants and private versions are never part of a public document.
import {available,current,isId,rate,requireThat,time} from './rooms/base.mjs'

export function funnelSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_funnels(
    id TEXT PRIMARY KEY, workspace TEXT NOT NULL, author TEXT NOT NULL, author_label TEXT NOT NULL,
    member TEXT NOT NULL, channel TEXT NOT NULL, source TEXT NOT NULL, medium TEXT NOT NULL, name TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1, head INTEGER NOT NULL DEFAULT 1,
    pending INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', live INTEGER,
    campaign TEXT UNIQUE REFERENCES lg_garage_campaigns(id), updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_funnel_versions(
      page TEXT NOT NULL REFERENCES bos_funnels(id) ON DELETE CASCADE,
      version INTEGER NOT NULL, body TEXT NOT NULL, saved TEXT NOT NULL, published TEXT, reviewer TEXT,
      PRIMARY KEY(page,version));
    CREATE INDEX IF NOT EXISTS bos_funnel_author ON bos_funnels(workspace,author,channel,source);
    CREATE INDEX IF NOT EXISTS bos_funnel_source ON bos_funnels(workspace,source,live);
    CREATE INDEX IF NOT EXISTS bos_funnel_visits ON lg_garage_campaign_visits(workspace_id,campaign_id,landing_variant);
    CREATE INDEX IF NOT EXISTS bos_funnel_metrics ON lg_garage_campaign_leads(workspace_id,campaign_id,landing_variant);`)
}
export const funnelActive=` FROM lg_sources s
  JOIN lg_teams t ON t.workspace_id=s.workspace_id AND t.id=s.team_id AND t.active=1
  JOIN lg_projects p ON p.workspace_id=s.workspace_id AND p.id=s.project_id AND p.active=1
  WHERE s.workspace_id=? AND s.active=1`

// Old links keep working for existing generic visits. Never substitute the
// default contact form when a specific campaign was retired or reassigned.
export function campaignAt(ctx,cid){
  if(!isId(cid))return
  const r=ctx.db.prepare(`SELECT l.destination,c.source_id source,c.variant,f.live version,f.channel,f.medium,v.body
    FROM bos_link_targets l JOIN lg_garage_campaigns c ON c.workspace_id=l.workspace_id AND c.id=l.campaign_id
    JOIN lg_garage_domains dom ON dom.hostname=c.hostname AND dom.workspace_id=c.workspace_id AND dom.active=1
    LEFT JOIN bos_funnels f ON f.workspace=c.workspace_id AND f.source=c.source_id AND f.campaign=c.id
    LEFT JOIN bos_funnel_versions v ON v.page=f.id AND v.version=f.live AND v.published IS NOT NULL
    WHERE c.workspace_id=? AND c.id=? AND c.archived_at IS NULL
    AND c.source_id IN (SELECT s.id ${funnelActive})`).get(ctx.workspace,cid,ctx.workspace)
  if(!r)return
  const url=URL.parse(r.destination)
  if(url?.origin!==ctx.env.LEADGEN_SITE_ORIGIN||url.pathname!=='/visit'||url.searchParams.get('cid')!==cid)return
  if(r.variant==='studio'&&!r.body)return
  return r
}
export function welcome(ctx,b,desk){
  if(!b.cid)return desk
  const row=desk.enabled&&campaignAt(ctx,b.cid)
  if(!row)return {enabled:false,unavailable:true}
  if(!row.body)return desk
  requireThat(isId(b.requestId))
  const form=JSON.parse(row.body),{version}=row,at=time()
  // Page-opening IDs are random in-memory values. No IP, fingerprint, query
  // text, cookie, or lead details are stored by this counter.
  rate(ctx,'arrival',120)
  ctx.db.prepare('INSERT OR IGNORE INTO lg_garage_analytics_coverage(workspace_id,started_at) VALUES(?,?)').run(ctx.workspace,at)
  ctx.db.prepare(`INSERT INTO lg_garage_campaign_visits
    (workspace_id,campaign_id,visit_id,visited_at,utm_source,utm_medium,utm_content,device,landing_variant)
    VALUES(?,?,?,?,?,?,?,'unknown',?) ON CONFLICT(workspace_id,campaign_id,visit_id) DO NOTHING`)
    .run(ctx.workspace,b.cid,b.requestId,at,row.channel||'partner',row.medium,'v'+version,'v'+version)
  return {...desk,form,version}
}
export function conversation(ctx,b){
  if(!b.cid){
    requireThat(b.version===undefined&&b.answer===undefined)
    return {text:b.intro}
  }
  const row=available(campaignAt(ctx,b.cid))
  const {source,version}=row
  if(!row.body){
    requireThat(b.version===undefined&&b.answer===undefined)
    return {source,text:b.intro}
  }
  current(b.version===version&&ctx.db.prepare(`SELECT 1 FROM lg_garage_campaign_visits
    WHERE workspace_id=? AND campaign_id=? AND visit_id=? AND landing_variant=?`)
    .get(ctx.workspace,b.cid,b.requestId,'v'+version))
  const form=JSON.parse(row.body)
  const answer=form.answers.length>0
  requireThat(answer?Number.isInteger(b.answer)&&b.answer>=0&&b.answer<form.answers.length:b.answer===undefined)
  const text=[...(answer?[form.prompt,form.answers[b.answer]]:[]),b.intro].join('\n')
  return {source,version,text}
}
