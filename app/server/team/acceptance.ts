import {forbidden,invalid,type Team} from './access.ts'

// The work acceptance ledger predates lg_members and identifies people by
// workspace + account. Reuse this identity across API, assignments and cards.
export async function reviewActor(workspace:string,user:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([workspace,user])))
  return 'u_'+Array.from(new Uint8Array(bytes).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('')
}

export async function reviewAccess(t:Team){
  if(t.owner)return 'founder'
  const actor=await reviewActor(t.workspace,t.actor.userId)
  const {results}=await t.db.prepare(`SELECT project_id,role,revision FROM platinum_members
    WHERE actor_id=? AND role IN ('lead','staff','reviewer') ORDER BY project_id`).bind(actor).all()
  return results.length?JSON.stringify(results):''
}

// A lead sees only eligible assignees in the selected project. The owner
// can additionally choose active accounts when granting or revoking access.
export async function reviewRoster(req:Request,t:Team){
  if(req.method!=='GET')throw forbidden()
  const project=new URL(req.url).searchParams.get('project')||''
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/.test(project))throw invalid()
  const actor=await reviewActor(t.workspace,t.actor.userId)
  async function grants(){
    const {results}=await t.db.prepare(`SELECT actor_id AS id,role,revision FROM platinum_members WHERE project_id=?
      AND role!='disabled' ORDER BY actor_id`).bind(project).all<{id:string;role:string;revision:number}>()
    if(!t.owner&&!results.some(r=>r.id===actor&&r.role==='lead'))throw forbidden()
    return results
  }
  const initial=await grants()
  const current=new Map(initial.map(g=>[g.id,g.role]))
  const {results}=await t.db.prepare(`SELECT user_id AS user,name FROM lg_members WHERE workspace_id=?
    AND user_id IS NOT NULL AND status='active' AND app_role NOT IN ('supervisor','shift_lead') ORDER BY name,id`)
    .bind(t.workspace).all<{user:string;name:string}>()
  const members=await Promise.all(results.map(async r=>{
    const id=await reviewActor(t.workspace,r.user)
    return {id,name:r.name,role:current.get(id)||'disabled'}
  }))
  if(JSON.stringify(initial)!==JSON.stringify(await grants()))throw forbidden()
  return members.filter(m=>t.owner||m.role==='lead'||m.role==='staff')
}
