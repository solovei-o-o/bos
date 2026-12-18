// This bundle has no server transport, filesystem, login or external connector.
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {database} from './database.mjs'
import ddl from '../../engine/runtime/schema.sql'
import {seed,copy} from '../../engine/src/demo-seed.mjs'
import {handleSiteApi,resolveSiteActor,handleOfficeApi,reviewActor,handleUsability,observeWorkflow,isMeasuredWrite} from '../../engine/dist/runtime/core.mjs'
import {productSchema,startSales,productHome,marketingLinks} from '../../engine/runtime/suite.mjs'
import {customerApi} from '../../engine/runtime/rooms/handler.mjs'
import {workApi,append,planEvent,crmWrite} from '../../engine/runtime/work/events.mjs'
import {studio} from '../../engine/runtime/studio.mjs'
import {crewApi} from '../../engine/runtime/crew.mjs'
import {financeApi} from '../../engine/runtime/finance/index.mjs'

const origin='https://work.example.test',workspace='leadgen-sites-v1'
const random=()=>randomBytes(32).toString('hex')
const check=test=>{if(!test)throw Error('Demo setup')}
const offline=()=>{throw Error('No outbound connection in a rehearsal')}
globalThis.fetch=offline
const stop=(code='demo_scope',status=403)=>Response.json({code},{status})

// Browsers strip Set-Cookie even from constructed responses. These request and
// response objects are internal messages in a worker, never network cookies.
const requestClass=globalThis.Request,responseClass=globalThis.Response
class InternalRequest extends requestClass{
  constructor(input,init){
    super(input,init)
    const headers=new Headers(init?.headers??input.headers)
    Object.defineProperty(this,'headers',{value:headers})
  }
  clone(){
    return new InternalRequest(super.clone(),{headers:this.headers})
  }
}
class InternalResponse extends responseClass{
  constructor(body,init){
    super(body,init)
    const headers=new Headers(init?.headers)
    if(!headers.getSetCookie)headers.getSetCookie=()=>[headers.get('set-cookie')].filter(Boolean)
    Object.defineProperty(this,'headers',{value:headers})
  }
  static json(data,init={}){
    const headers=new Headers(init.headers)
    headers.set('content-type','application/json')
    return new InternalResponse(JSON.stringify(data),{...init,headers})
  }
}
globalThis.Request=InternalRequest
globalThis.Response=InternalResponse

async function boot(lang){
  check(Object.hasOwn(copy,lang))
  const DB=await database(),db=DB.handle
  const account={company:'Money Station · DEMO',email:'employee@company.example',origin}
  const created=new Date().toISOString(),subject='bos.'+randomUUID()
  db.exec(ddl)
  db.exec('CREATE TABLE bos_documents(revision INTEGER PRIMARY KEY,author TEXT NOT NULL,at TEXT NOT NULL,content TEXT NOT NULL);')
  db.prepare('INSERT INTO lg_owner_chatgpt_identity VALUES(?,?,?)').run(workspace,account.email,subject)
  db.prepare("INSERT INTO lg_core_nodes(workspace_id,id,title) VALUES(?,'core',?)").run(workspace,account.company)
  db.prepare('INSERT INTO bos_documents VALUES(1,?,?,?)').run(subject,created,JSON.stringify({company:account.company}))
  productSchema(db)
  startSales(db,workspace,account.company,created)
  const env={LEADGEN_OWNER_EMAIL:account.email,LEADGEN_SITE_ORIGIN:origin,LEADGEN_PUBLIC_INTAKE_URL:origin+'/v1/leads',
    ASTRA_TEAM_GATEWAY:'6.5.0',TEAM_GOOGLE_DOMAIN:'company.example',TEAM_GOOGLE_OWNER_EMAIL:account.email,
    BOS_LOCAL_REHEARSAL:true,ASTRA_DATA_KEY:random(),TEAM_GOOGLE_KEY:random(),TEAM_ICLOUD_KEY:random(),
    DB,BUCKET:{get:async()=>null,put:offline,delete:offline},ASTRA_CHAT:{fetch:async()=>stop()}}
  const issue=(id,email)=>{
    const secret=random(),version=randomUUID()
    db.prepare('INSERT INTO lg_password_credentials(workspace_id,member_id,login,salt,verifier,version,owner_email,owner_user_id) VALUES(?,?,?,?,?,?,?,?)')
      .run(workspace,id,email,'disabled','disabled',version,id==='owner'?email:null,id==='owner'?subject:null)
    db.prepare('INSERT INTO lg_password_sessions VALUES(?,?,?,?,?)').run(createHash('sha256').update(secret).digest('hex'),workspace,id,version,Date.now()+86400000)
    return '__Host-leadgen_session='+secret+'; Secure; HttpOnly; Path=/'
  }
  const credentials={
    login:async()=>issue('owner',account.email),
    add:async(key,name,role)=>{
      const id=randomUUID(),email=key+'@company.example'
      const projects=['manager','buying_head'].includes(role)?[db.prepare('SELECT id FROM lg_projects LIMIT 1').get().id]:[]
      db.prepare(`INSERT INTO lg_members(id,workspace_id,email,name,app_role,status,user_id,project_ids_json,
        created_by,created_at,updated_at) VALUES(?,?,?,?,?,'active',?,?,?,?,?)`)
        .run(id,workspace,email,name,role,'bos.'+randomUUID(),JSON.stringify(projects),subject,created,created)
      return {id,jar:issue(id,email)}
    }
  }
  async function route(req){
    const p=new URL(req.url).pathname
    if(['/api/bos/clients','/api/bos/client','/api/bos/visit'].includes(p))return customerApi(req,env,workspace)
    if(p==='/api/bos/crew')return crewApi(req,env)
    if(p==='/api/bos/finance')return financeApi(req,env)
    if(p==='/api/bos/work')return workApi(req,env)
    if(p==='/api/bos/core')return productHome(req,env)
    if(p==='/api/bos/studio')return studio(req,env)
    if(p==='/api/leadgen/buying/campaigns')return marketingLinks(req,env)
    if(p.startsWith('/api/office/')){
      const actor=await resolveSiteActor(req,env),actorId=await reviewActor(actor.workspaceId,actor.userId)
      await actor.validate(DB)
      return handleOfficeApi(req,{DB,PLATINUM_PRINCIPAL:{actorId,owner:actor.appRole==='owner'}})
    }
    if(p.startsWith('/api/usability/'))return await handleUsability(req,env)??stop('not_available',404)
    if(p.startsWith('/api/bos/'))return stop()
    const crm=crmWrite(p,req),plan=p==='/api/core/planning'&&req.method==='POST'?req.clone():null
    const result=await handleSiteApi(req,env)
    if(crm&&result.ok)await crm(env).catch(()=>{})
    if(plan&&result.status===201)await planEvent(plan,env).catch(()=>{})
    if(isMeasuredWrite(req))await observeWorkflow(req,env,result.status).catch(()=>{})
    return result
  }
  const state=await seed({env,c:{origin}},account,lang,route,{handleSiteApi,append,check,credentials})
  setInterval(()=>state.presence().catch(()=>{}),30000)
  async function service({role,path,method,body,headers},signal){
    check(['employee','colleague','buyer','finance','customer'].includes(role))
    const url=new URL(path,origin),p=url.pathname
    if(url.origin!==origin||!p.startsWith('/api/')||url.username||url.password||url.hash)return stop()
    const read=method==='GET',who=state.identity[role]
    if(!read&&!['POST','PATCH','PUT','DELETE'].includes(method)||body?.length>900000||p.endsWith('/upload'))return stop()
    if(p==='/api/bos/visit'){
      if(role!=='customer'||JSON.parse(body)?.action!=='welcome')return stop()
    }else if((role==='customer')!==(p==='/api/bos/client'))return stop()
    if(!read&&/^\/api\/(?:leadgen\/(auth|access|phone|mail)|admin\/|worker-order|bos\/(connectors|company|locker)|team\/(login-keys|frontier|connections|external|oauth|model|send-mail|telegram|google|slack|push))/.test(p))return stop()
    if(!read&&['/api/bos/client','/api/bos/clients'].includes(p)){
      const payload=JSON.parse(body)
      if(payload.room&&payload.room!==state.identity.room||['signOut','invite','recover','recovery','configure','assign','access','link'].includes(payload.action))return stop()
    }
    return route(new Request(url,{signal,method,headers:{...headers,origin,'cf-connecting-ip':'127.0.0.1',
      cookie:who.split(';',1)[0]},body:read?undefined:body}))
  }
  return {service,state}
}

let startup
const requests=new Map()
self.onmessage=async({data:m})=>{
  const {id}=m
  if(m.op==='cancel'){requests.get(id)?.abort();return}
  const controller=new AbortController()
  requests.set(id,controller)
  try{
    if(m.op==='boot'){
      startup??=boot(m.lang)
      const {state}=await startup
      self.postMessage({id,ok:true,room:state.identity.room})
    }else if(m.op==='assign'){
      const {state}=await startup
      await state.assign()
      self.postMessage({id,ok:true})
    }else{
      const {service}=await startup
      const result=await service(m,controller.signal)??stop('not_available',404)
      self.postMessage({id,status:result.status,headers:{'content-type':result.headers.get('content-type')??'application/json'},text:await result.text()})
    }
  }catch(e){
    if(__LOCAL_QA__)console.warn('demo',m.op,m.path?.split('?')[0],String(e).slice(0,170),String(e.stack).split('\n').slice(0,6).join('\n').slice(0,800))
    self.postMessage({id,status:Number.isInteger(e.status)?e.status:500,text:JSON.stringify({code:e.code??'demo_failed'})})
  }finally{requests.delete(id)}
}
