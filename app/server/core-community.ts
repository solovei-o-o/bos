import {z} from 'zod';
import type {ResolvedSiteActor} from './accounts.ts';
import {communityProjectScope} from './core-community-scope.ts';
import {campaignAttribution,publicPagesOrigin} from './core-publishing.ts';
import {RequestDenied} from './identity.ts';

type Actor=ResolvedSiteActor;
const projectId=z.string().trim().min(1).max(160);
const uuid=z.guid();
const content=(limit:number)=>z.string().trim().min(1).max(limit).refine(s=>!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s));
const writes=z.discriminatedUnion('action',[
  z.object({action:z.literal('share_page'),projectId,id:uuid,pageId:uuid,attribution:campaignAttribution.optional(),body:z.union([content(2400),z.literal('')])}).strict(),
  z.object({action:z.literal('post'),projectId,id:uuid,body:content(2400)}).strict(),
  z.object({action:z.literal('reply'),projectId,postId:uuid,id:uuid,body:content(1200)}).strict(),
  z.object({action:z.literal('like'),projectId,postId:uuid,liked:z.boolean()}).strict(),
]);
const params=z.object({projectId:projectId.optional(),postId:uuid.optional(),focus:uuid.optional(),page:z.coerce.number().int().min(1).max(100000).default(1)}).strict();
const missing=()=>new RequestDenied(404,'community_missing','Project or post unavailable.');
const pageSize=20;
export async function handleCommunity(req:Request,db:D1Database,a:Actor,intakeUrl?:string){
  const url=new URL(req.url);if(url.pathname!=='/api/core/community')return null;
  if(a.appRole==='affiliate')throw new RequestDenied(403,'community_internal','This space is for internal project staff.');
  await a.validate(db);
  const scope=communityProjectScope(a);
  const catalog=' FROM lg_projects p WHERE p.workspace_id=? AND p.active=1 AND '+scope.sql;
  const projectsQuery=db.prepare('SELECT p.id,p.name'+catalog+' ORDER BY p.name,p.id').bind(a.workspaceId,...scope.values);
  try{
    if(req.method==='GET'){
      const q=params.parse(Object.fromEntries(url.searchParams));
      const projects=(await projectsQuery.all<{id:string;name:string}>()).results;
      const selected=q.projectId??projects[0]?.id??null;
      if(selected&&!projects.some(p=>p.id===selected))throw missing();
      const offset=(q.page-1)*pageSize;
      const where=' FROM lg_core_posts t WHERE t.workspace_id=? AND t.project_id=? AND EXISTS(SELECT 1'+catalog+' AND p.id=t.project_id)';
      const values=[a.workspaceId,selected,a.workspaceId,...scope.values];
      if(q.postId){
        if(!selected||!await db.prepare('SELECT 1'+where+' AND t.id=? AND t.parent_id IS NULL').bind(...values,q.postId).first())throw missing();
        const rows=(await db.prepare('SELECT t.id,t.author,t.body,t.at'+where+' AND t.parent_id=? ORDER BY t.at,t.id LIMIT 21 OFFSET ?').bind(...values,q.postId,offset).all()).results;
        await a.validate(db);return Response.json({items:rows.slice(0,pageSize),more:rows.length>pageSize,page:q.page});
      }
      const rows=selected?(await db.prepare(`SELECT t.id,t.author,t.body,t.at,t.page_id AS linkedPage,t.campaign_json AS tags,
        (SELECT json_extract(q.live,'$.title') FROM lg_core_pages q WHERE q.workspace_id=t.workspace_id AND q.project_id=t.project_id AND q.id=t.page_id) AS pageTitle,
        (SELECT q.slug FROM lg_core_pages q WHERE q.workspace_id=t.workspace_id AND q.project_id=t.project_id AND q.id=t.page_id AND q.live IS NOT NULL) AS slug,
        (SELECT count(*) FROM lg_core_likes l WHERE l.workspace_id=t.workspace_id AND l.post_id=t.id) likes,
        EXISTS(SELECT 1 FROM lg_core_likes l WHERE l.workspace_id=t.workspace_id AND l.post_id=t.id AND l.user_id=?) liked,
        (SELECT count(*) FROM lg_core_posts r WHERE r.workspace_id=t.workspace_id AND r.project_id=t.project_id AND r.parent_id=t.id) replies`
        +where+' AND t.parent_id IS NULL'+(q.focus?' AND t.id=?':'')+' ORDER BY t.at DESC,t.id DESC LIMIT 21 OFFSET ?').bind(a.userId,...values,...(q.focus?[q.focus]:[]),offset).all()).results:[];
      if(q.focus&&!rows.length)throw missing();
      const base=publicPagesOrigin(intakeUrl);
      const items=rows.slice(0,pageSize).map(({linkedPage,pageTitle,slug,tags,...post})=>{
        if(!linkedPage)return {...post,liked:!!post.liked};
        let sharedPage:null|{title:string;url:string}=null;
        if(typeof slug==='string'&&typeof pageTitle==='string'&&base){
          const url=new URL('/p/'+slug,base);
          if(typeof tags==='string')for(const [k,v] of Object.entries(campaignAttribution.parse(JSON.parse(tags))))if(v)url.searchParams.set(k,v);
          sharedPage={title:pageTitle,url:url.href};
        }
        return {...post,liked:!!post.liked,sharedPage};
      });
      await a.validate(db);return Response.json({projects,projectId:selected,page:q.page,more:rows.length>pageSize,items});
    }
    if(req.method!=='POST')throw new RequestDenied(405,'community_method','Use GET or POST.');
    const v=writes.parse(await req.json());
    let fence='EXISTS(SELECT 1'+catalog+' AND p.id=?)';
    const values=[a.workspaceId,...scope.values,v.projectId];
    if(v.action==='share_page'){
      if(!['owner','admin'].includes(a.appRole))throw new RequestDenied(403,'publishing_role','Only publishing staff can share a campaign.');
      fence+=' AND EXISTS(SELECT 1 FROM lg_core_pages pg WHERE pg.workspace_id=? AND pg.id=? AND pg.project_id=? AND pg.live IS NOT NULL)';
      values.push(a.workspaceId,v.pageId,v.projectId);
    }
    if('postId' in v){
      fence+=' AND EXISTS(SELECT 1 FROM lg_core_posts t WHERE t.workspace_id=? AND t.project_id=? AND t.id=? AND t.parent_id IS NULL)';
      values.push(a.workspaceId,v.projectId,v.postId);
    }
    if(!await db.prepare('SELECT 1 WHERE '+fence).bind(...values).first())throw missing();
    if(v.action==='like'){
      const statement=v.liked?'INSERT INTO lg_core_likes(workspace_id,post_id,user_id) SELECT ?,?,? WHERE '+fence+' ON CONFLICT DO NOTHING':
        'DELETE FROM lg_core_likes WHERE workspace_id=? AND post_id=? AND user_id=? AND '+fence;
      await db.prepare(statement).bind(a.workspaceId,v.postId,a.userId,...values).run();
    }else{
      const parent=v.action==='reply'?v.postId:null;
      const pageId=v.action==='share_page'?v.pageId:null;
      const tags=v.action==='share_page'&&v.attribution?JSON.stringify(v.attribution):null;
      await db.prepare('INSERT INTO lg_core_posts(id,workspace_id,project_id,parent_id,page_id,campaign_json,author_id,author,body,at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+fence+' ON CONFLICT(id) DO NOTHING')
        .bind(v.id,a.workspaceId,v.projectId,parent,pageId,tags,a.userId,a.label,v.body,new Date().toISOString(),...values).run();
      const saved=await db.prepare('SELECT 1 FROM lg_core_posts WHERE workspace_id=? AND project_id=? AND id=? AND parent_id IS ? AND page_id IS ? AND campaign_json IS ? AND author_id=? AND body=? AND '+fence)
        .bind(a.workspaceId,v.projectId,v.id,parent,pageId,tags,a.userId,v.body,...values).first();
      if(!saved)throw new RequestDenied(409,'community_conflict','This post changed. Refresh the project feed.');
    }
    await a.validate(db);return Response.json({ok:true});
  }catch(e){if(e instanceof z.ZodError||e instanceof SyntaxError)throw new RequestDenied(422,'community_invalid','Check the project and message.');throw e;}
}
