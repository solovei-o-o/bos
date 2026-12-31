import {check,uid,uuid,constant,Problem,one} from './secure.mjs'

import {roles} from './seats.mjs'
export {roles}
export const visible=p=>({id:p.id,role:p.role,name:p.name,since:p.since})
export const member=(s,id)=>s.people.find(p=>p.id===id)
export function participant(s,id){
  const p=member(s,uid(id))
  check(p&&p.active,'inactive',409)
  return p
}
export function account(s,identity){
  if(!identity)return null
  return s.people.find(p=>p.active&&constant(p.sub,identity.sub))||null
}
export function allow(p,...grants){
  check(p&&p.active,'membership',403)
  check(grants.length===0||grants.includes(p.role),'denied',403)
}
export function issue(s,role,now){
  one(role,roles)
  check(!s.people.some(p=>p.active&&p.role===role),'occupied',409)
  s.invites[role]={nonce:uuid(),until:now+7*86400000}
}
export const token=(key,role,inv)=>key.tag('admission',role,inv.nonce,inv.until)
export async function ticket(s,key,code,now){
  if(typeof code!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(code))return null
  for(const role of roles){
    const inv=s.invites[role]
    if(inv&&inv.until>now&&constant(code,await token(key,role,inv)))return role
  }
  return null
}
export const pair=(a,b)=>[a,b].sort().join('/')
export function scopes(s,p,kind){
  const others=s.people.filter(m=>m.id!==p.id)
  switch(kind){
    case 'chat':return ['team',...others.map(m=>pair(p.id,m.id))]
    case 'brief':return [p.id]
    case 'event':return p.role==='owner'?['team','owner',...s.people.map(m=>'activity/'+m.id)]:['team','activity/'+p.id]
    default:throw new Problem('invalid')
  }
}
function canSee(s,p,kind,scope){
  const filter=scopes(s,p,kind)
  return filter===null||filter.includes(scope)
}
const rowMeta=r=>['object',r.id,r.kind,r.scope,r.active,r.seq]
const eventMeta=r=>['change',r.seq,r.op,r.scope]
export async function load(db,key){
  const row=await db.prepare('SELECT seq,box FROM bos_core WHERE id=1').first()
  if(!row)return {seq:0,head:'',people:[],invites:{}}
  const data=await key.open(['core',row.seq],row.box)
  check(row.seq===data.seq,'integrity',503)
  return data
}
export async function item(ctx,id,kind){
  const {db,key,s,p}=ctx
  const row=await db.prepare('SELECT * FROM bos_item WHERE id=? AND kind=?').bind(uid(id),kind).first()
  check(row&&canSee(s,p,kind,row.scope),'missing',404)
  return key.open(rowMeta(row),row.box)
}
export async function query(ctx,kind,opts={}){
  const {db,key,s,p}=ctx
  const history=kind==='event'
  const filter=scopes(s,p,kind)
  const where=[],args=[]
  if(!history){where.push('kind=?');args.push(kind)}
  if(opts.scope!==undefined){
    check(canSee(s,p,kind,opts.scope),'denied',403)
    where.push('scope=?');args.push(opts.scope)
  }else if(filter){
    where.push('scope IN ('+filter.map(()=>'?').join(',')+')');args.push(...filter)
  }
  if(opts.active!==undefined){where.push('active=?');args.push(opts.active?1:0)}
  where.push('seq<=?')
  args.push(Math.min(s.seq,(opts.before||Number.MAX_SAFE_INTEGER)-1))
  const limit=opts.limit||40
  const rows=(await db.prepare('SELECT * FROM '+(history?'bos_change':'bos_item')+' WHERE '+where.join(' AND ')+' ORDER BY seq DESC LIMIT ?').bind(...args,limit+1).all()).results
  const list=await Promise.all(rows.slice(0,limit).map(async r=>{
    const data=await key.open(history?eventMeta(r):rowMeta(r),r.box)
    if(history){
      const {prev,...entry}=data
      return entry
    }
    return data
  }))
  return {list,more:rows.length>limit}
}
// Count open private requests independently of the visible history page.
// The same scope as query('brief') is used even for an office owner.
export async function waiting(ctx){
  allow(ctx.p)
  const row=await ctx.db.prepare("SELECT COUNT(*) AS n FROM bos_item WHERE kind='brief' AND active=1 AND scope=? AND seq<=?")
    .bind(ctx.p.id,ctx.s.seq).first()
  return row.n
}
export async function view(ctx){
  const {s,p}=ctx
  allow(p)
  const [brief,events,history]=await Promise.all([
    query(ctx,'brief',{limit:26}),query(ctx,'event',{limit:50}),
    dbArchive(ctx)
  ])
  const inv=p.role==='owner'?Object.fromEntries(roles.map(r=>[r,s.invites[r]?.until||0])):undefined
  return {seq:s.seq,me:visible(p),prefs:p.prefs||{},people:s.people.map(m=>({...visible(m),active:m.active})),invites:inv,
    briefs:brief.list,waiting:brief.more?await waiting(ctx):brief.list.filter(q=>q.status==='open').length,
    events:events.list,hasArchive:history,more:{brief:brief.more,event:events.more}}
}
// Only older installations can have correspondence in this store. Keep
// the original room boundaries. Archive text is never part of a work summary.
async function dbArchive({db,s,p}){
  const rooms=scopes(s,p,'chat')
  const found=await db.prepare("SELECT 1 FROM bos_item WHERE kind='chat' AND scope IN ("+rooms.map(()=>'?').join(',')+") LIMIT 1").bind(...rooms).first()
  return !!found
}
// Every change reserves the next journal revision in a UNIQUE insert. D1
// batches are transactional. A concurrent winner rolls back the entire loser,
// including the membership and object updates. Re-evaluate grants on retry.
export async function commit(ctx,change,op,now){
  const {db,key,s,p}=ctx
  const seq=s.seq+1
  const {object,kind,scope,active,audience='team',action,target,detail=''}=change
  const entry={seq,actor:p.id,action,target:target||object?.id||'',at:now,detail,prev:s.head}
  const box=await key.seal(eventMeta({seq,op,scope:audience}),entry)
  const batch=[db.prepare('INSERT INTO bos_change(seq,op,scope,box) VALUES(?,?,?,?)').bind(seq,op,audience,box)]
  if(object){
    const row={id:object.id,kind,scope,active:active?1:0,seq}
    check(kind==='brief'&&scope===p.id,'denied',403)
    if(['reply','paste'].includes(action))object.answeredSeq=seq
    const encrypted=await key.seal(rowMeta(row),{...object,seq})
    batch.push(db.prepare('INSERT INTO bos_item(id,kind,scope,active,seq,box) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET scope=excluded.scope,active=excluded.active,seq=excluded.seq,box=excluded.box').bind(row.id,kind,scope,row.active,seq,encrypted))
  }
  if(change.brief){
    const row={id:change.brief.id,kind:'brief',scope:p.id,active:0,seq}
    const prompt=await key.seal(rowMeta(row),{...change.brief,seq})
    batch.push(db.prepare("UPDATE bos_item SET seq=?,box=? WHERE id=? AND kind='brief' AND scope=?").bind(seq,prompt,row.id,p.id))
  }
  s.head=await key.tag('chain',seq,op,audience,box)
  s.seq=seq
  const sealed=await key.seal(['core',seq],s)
  batch.push(db.prepare('INSERT INTO bos_core(id,seq,box) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET seq=excluded.seq,box=excluded.box').bind(seq,sealed))
  try{await db.batch(batch)}catch(e){
    if(/UNIQUE constraint failed: bos_change\.|SQLITE_CONSTRAINT_(?:PRIMARYKEY|UNIQUE)/.test(String(e)))throw new Problem('stale',409)
    throw e
  }
  return {seq,id:entry.target}
}
export async function verify(ctx){
  const {db,key,s,p}=ctx
  allow(p,'owner')
  let seq=s.seq,head=s.head
  // Validate sealed history without returning another person's messages.
  const until=Math.max(0,seq-250)
  while(seq>until){
    const rows=(await db.prepare('SELECT * FROM bos_change WHERE seq<=? AND seq>? ORDER BY seq DESC LIMIT 50').bind(seq,until).all()).results
    check(rows.length,'integrity',503)
    for(const r of rows){
      check(r.seq===seq&&constant(head,await key.tag('chain',seq,r.op,r.scope,r.box)),'integrity',503)
      head=(await key.open(eventMeta(r),r.box)).prev
      seq--
    }
  }
  check(seq>0||head==='','integrity',503)
  return {count:s.seq-seq,from:seq+1,to:s.seq}
}
