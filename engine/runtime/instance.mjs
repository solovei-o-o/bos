import {createHash,createHmac,randomBytes,randomUUID,createPrivateKey,X509Certificate,generateKeyPairSync} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync,mkdirSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {guard,read,save,Safe,Store,sealTo} from './secure.mjs'
import {connect} from './sql.mjs'
import {extraKeys,serviceKeys,validateExtra,webhookTransport} from './connectors.mjs'
import {teamSignals} from './team-signals.mjs'
import {productSchema,startSales} from './suite.mjs'
import {newPasswordVerifier} from './core.mjs'
export const workspace='leadgen-sites-v1'
const schema=JSON.parse(readFileSync(new URL('schema.json',import.meta.url)))
const random=()=>randomBytes(32).toString('hex')
function parse(b){
  try{return JSON.parse(b.toString('utf8'))}finally{b.fill(0)}
}
function checkHybrid(value){
  check(value===undefined||typeof value==='boolean','strictHybrid must be true or false')
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export function check(value,message='Invalid configuration'){
  if(!value)throw Object.assign(new Error(message),{safe:true})
}
export function site(origin){
  const u=URL.parse(origin)
  check(u?.protocol==='https:'&&u.origin===origin&&!u.username&&!u.password&&u.hostname!=='0.0.0.0','Expected exact HTTPS origin')
  check(['127.0.0.1','localhost'].includes(u.hostname)||/^(?:[a-z\d][a-z\d-]{0,62}\.)+[a-z]{2,63}$/.test(u.hostname),'Set the full company host name or localhost')
  return u
}
export const local=u=>['127.0.0.1','localhost'].includes(u.hostname)
export function certificate(){
  const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({type:'pkcs8',format:'pem'})
  for(const file of ['/dev/stdin','-']){
    const result=spawnSync('openssl',['req','-new','-x509','-key',file,'-subj','/CN=localhost','-sha256','-days','30',
      '-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-addext','basicConstraints=critical,CA:FALSE',
      '-addext','keyUsage=critical,digitalSignature','-addext','extendedKeyUsage=serverAuth'],{input:key,timeout:10000})
    if(result.status===0&&result.stdout?.length)return {key,cert:result.stdout.toString('ascii')}
  }
  throw Object.assign(new Error('Local TLS needs openssl or a supplied certificate'),{safe:true})
}
export function verifyCertificate(u,tls){
  check(tls?.cert&&tls?.key,'Provide the company TLS certificate and key before starting this installation')
  const cert=new X509Certificate(tls.cert)
  const valid=cert.checkPrivateKey(createPrivateKey(tls.key))&&cert.validFromDate<=Date.now()&&cert.validToDate>Date.now()&&
    (u.hostname==='127.0.0.1'?cert.checkIP(u.hostname):cert.checkHost(u.hostname,{subject:'never'}))
  check(valid,'TLS certificate, name, time or private key mismatch')
  return cert
}
const supported=new Set([
 ...extraKeys,
 'BOS_TURN_URLS','BOS_TURN_SECRET',
 'TEAM_GOOGLE_CLIENT_ID','TEAM_GOOGLE_CLIENT_SECRET','TEAM_GOOGLE_DOMAIN','TEAM_GOOGLE_OWNER_EMAIL',
 'TEAM_REOWN_PROJECT_ID','TEAM_PUSH','TEAM_TRONGRID_KEY','ASTRA_API_KEY','ASTRA_MODEL',
 'LEADGEN_CLICKUP_CONFIG','BOS_SLACK_CLIENT_ID','BOS_SLACK_CLIENT_SECRET','BOS_SLACK_TEAM_ID',
 'BOS_OPENAI_CLIENT_ID','BOS_OPENAI_CLIENT_SECRET','BOS_OPENAI_AUTH_METHOD',
 'BOS_APPLE_SERVICE_ID','BOS_APPLE_TEAM_ID','BOS_APPLE_KEY_ID','BOS_APPLE_KEY',
])
function connections(input={}){
  check(input&&typeof input==='object'&&!Array.isArray(input)&&Object.entries(input).every(([k,v])=>
    supported.has(k)&&typeof v==='string'&&v.trim().length>0&&v.length<64000),'Unrecognised connection or empty value')
  for(const group of [['TEAM_GOOGLE_CLIENT_ID','TEAM_GOOGLE_CLIENT_SECRET'],['ASTRA_API_KEY','ASTRA_MODEL'],
    ['BOS_SLACK_CLIENT_ID','BOS_SLACK_CLIENT_SECRET','BOS_SLACK_TEAM_ID'],['BOS_APPLE_SERVICE_ID','BOS_APPLE_TEAM_ID','BOS_APPLE_KEY_ID','BOS_APPLE_KEY']]){
    check(!group.some(k=>input[k])||group.every(k=>input[k]),'Incomplete connector credentials')
  }
  if(input.BOS_OPENAI_CLIENT_ID||input.BOS_OPENAI_CLIENT_SECRET||input.BOS_OPENAI_AUTH_METHOD){
    const method=input.BOS_OPENAI_AUTH_METHOD||(input.BOS_OPENAI_CLIENT_SECRET?'client_secret_basic':'none')
    check(input.BOS_OPENAI_CLIENT_ID&&['none','client_secret_basic','client_secret_post'].includes(method)&&
      (method==='none')===!input.BOS_OPENAI_CLIENT_SECRET,'Invalid OpenAI identity client')
  }
  if(input.BOS_TURN_URLS||input.BOS_TURN_SECRET){
    const urls=input.BOS_TURN_URLS?.split(',')
    check(urls?.length&&urls.length<=4&&urls.every(url=>/^turns?:[a-z\d-]+(?:\.[a-z\d-]+)+:[\d]{2,5}(?:\?transport=(?:tcp|udp))?$/i.test(url)
      &&+url.split(':')[2].split('?')[0]<=65535)&&input.BOS_TURN_SECRET?.length>=24,'Incomplete call relay')
  }
  if(input.TEAM_REOWN_PROJECT_ID)check(/^[a-f\d]{32}$/i.test(input.TEAM_REOWN_PROJECT_ID),'Invalid WalletConnect project ID')
  if(input.TEAM_GOOGLE_DOMAIN)check(/^[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(input.TEAM_GOOGLE_DOMAIN),'Invalid Google domain')
  validateExtra(input,workspace,check)
  return input
}
export function documentInput(value){
  const keys=['company','principles','charter','policies']
  check(value&&typeof value==='object'&&keys.every((k,i)=>typeof value[k]==='string'&&value[k].length<=(i?8000:100)&&
    !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value[k].replace(/\r\n/g,'\n')))&&value.company.trim().length>=2&&!/[\n\r\t]/.test(value.company),'Invalid company documents')
  return Object.fromEntries(keys.map(k=>[k,value[k].trim()]))
}
export function installationId(dir){
  guard(dir,true)
  const id=read(join(dir,'installation'),40).toString('ascii')
  check(uuid.test(id),'Invalid installation id')
  return id
}
export function status(dir,root){
  const id=installationId(dir),box=new Safe(root,id,'instance')
  try{
    const c=parse(box.unwrap('settings',read(join(dir,'settings.bos'))))
    check(c.id===id&&c.format===1,'Wrong installation')
    site(c.origin);connections(c.connectors);checkHybrid(c.strictHybrid)
    return c
  }finally{box.close()}
}
export function write(dir,root,c,replace=true){
  check(c.id===installationId(dir),'Wrong installation')
  checkHybrid(c.strictHybrid)
  const box=new Safe(root,c.id,'instance')
  try{save(join(dir,'settings.bos'),box.wrap('settings',JSON.stringify(c)),replace)}finally{box.close()}
}
export function configure(dir,root,change){
  const c=status(dir,root)
  check(change&&Object.keys(change).every(k=>['connectors','tls','strictHybrid','origin','clear'].includes(k)),'Unknown setting')
  if(change.clear!==undefined)check(Array.isArray(change.clear)&&change.clear.every(k=>supported.has(k)),'Unknown connection')
  const connectors={...c.connectors,...change.connectors}
  for(const key of change.clear??[])delete connectors[key]
  c.connectors=connections(connectors)
  const wasLocal=local(site(c.origin))
  if(change.origin)c.origin=change.origin
  const u=site(c.origin)
  if(wasLocal&&!local(u))c.strictHybrid=true
  if(change.tls)c.tls=change.tls
  else if(change.origin&&local(u))c.tls=certificate()
  verifyCertificate(u,c.tls)
  if(change.strictHybrid!==undefined){checkHybrid(change.strictHybrid);c.strictHybrid=change.strictHybrid}
  write(dir,root,c)
}
// Keep only the public recipient after opening the configuration. The
// owner can replace a named connection while the master key stays erased.
function linkEditor(dir,root,c,env){
  const file=join(dir,'settings.bos')
  const box=new Safe(root,c.id,'instance')
  const recipient=box.recipient,scope=box.origin+'settings'
  box.close()
  const digest=()=>createHash('sha256').update(read(file)).digest('base64url')
  let stamp=digest()
  return {
    revision:()=>stamp,
    prepare(clear,patch){
      const next={...c.connectors}
      for(const k of clear)delete next[k]
      connections(Object.assign(next,patch))
      const buffer=sealTo(recipient,scope,JSON.stringify({...c,connectors:next}))
      return ()=>{
        check(digest()===stamp,'Settings changed externally')
        save(file,buffer,true)
        stamp=createHash('sha256').update(buffer).digest('base64url')
        c.connectors=next
        for(const key of clear)delete env[key]
        Object.assign(env,{TEAM_GOOGLE_DOMAIN:c.email.split('@')[1]},next)
        env.BOS_WEBHOOK_FETCH=webhookTransport(next)
      }
    },
  }
}
export function open(dir,root){
  const c=status(dir,root)
  check(c.schema===schema.version,'This data folder requires a schema upgrade')
  const path=join(dir,'workspace.db')
  guard(path)
  const key=Buffer.from(c.db,'hex')
  let db,store
  try{db=connect(path,key)}finally{key.fill(0)}
  const objectKey=Buffer.from(c.files,'hex')
  try{
    const pin=db.handle.prepare("SELECT id FROM bos_instance WHERE id=?").get(c.id)
    check(pin?.id===c.id,'Wrong company database')
    // Add the private, empty agent ledger on upgrade without touching the
    // existing company, credentials or work records.
    if(!db.handle.prepare("SELECT 1 FROM sqlite_schema WHERE name='ym_frontier_grants'").get()){
      const schemaSql=readFileSync(new URL('schema.sql',import.meta.url),'utf8')
      const statements=schemaSql.split(/;\s*\n/).filter(sql=>/^CREATE (?:UNIQUE )?(?:INDEX|TABLE) [`"]?ym_frontier_/i.test(sql.trim()))
      check(statements.length>=4,'Missing agent schema')
      db.handle.transaction(()=>db.handle.exec(statements.join(';\n')+';')).immediate()
    }
    const current=db.handle.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('ym_native_returns','ym_native_inbox')").all()
    if(!current.length){
      const schemaSql=readFileSync(new URL('schema.sql',import.meta.url),'utf8')
      const statements=schemaSql.split(/;\s*\n/).filter(sql=>/^CREATE (?:UNIQUE )?(?:INDEX|TABLE) [`"]?ym_native_/i.test(sql.trim()))
      check(statements.length===3,'Missing native workspace schema')
      db.handle.transaction(()=>db.handle.exec(statements.join(';\n')+';')).immediate()
    }else check(current.length===2,'Incomplete native workspace schema')
    db.handle.transaction(()=>productSchema(db.handle)).immediate()
    store=new Store(join(dir,'objects'),objectKey,c.id)
    const env={
      LEADGEN_OWNER_EMAIL:c.email,LEADGEN_SITE_ORIGIN:c.origin,LEADGEN_PUBLIC_INTAKE_URL:c.origin+'/v1/leads',ASTRA_TEAM_GATEWAY:'6.5.0',
      TEAM_GOOGLE_DOMAIN:c.email.split('@')[1],TEAM_GOOGLE_OWNER_EMAIL:c.email,DB:db,BUCKET:store,
      ...c.service,...c.connectors,...serviceKeys(c),ASTRA_CHAT:teamSignals(),BOS_WEBHOOK_FETCH:webhookTransport(c.connectors),
      BOS_AGENT_STAMP:(role,id)=>createHmac('sha256',Buffer.from(c.service.ASTRA_DATA_KEY,'hex')).update(JSON.stringify(['bos/grant/1',c.id,role,id])).digest('hex'),
    }
    return {env,c,dir,settings:linkEditor(dir,root,c,env),close(){try{db.close()}finally{store.close()}}}
  }catch(e){store?.close();db.close();throw e}finally{objectKey.fill(0)}
}
export async function init(dir,root,input,id=randomUUID()){
  check(Buffer.isBuffer(root)&&root.length===32&&uuid.test(id),'Expected a unique installation id and a 32-byte key')
  if(existsSync(dir)){
    guard(dir,true)
    check(!readdirSync(dir).length,'Install in a new empty private directory')
  }
  checkHybrid(input.strictHybrid)
  const email=input.email?.trim().toLowerCase()
  check(email?.length<=100&&/^[a-z\d._+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(email),'Enter the owner’s full work email')
  check(typeof input.password==='string'&&input.password.length>=16&&input.password.length<=128&&input.password.trim().length>=16&&
    !/[\p{Cc}]/u.test(input.password)&&input.password.toLowerCase()!==email,'The owner password must have 16–128 characters')
  const company=documentInput({principles:'',policies:'',charter:'',...input})
  const u=site(input.origin??'https://localhost:8864')
  const tls=input.tls??(local(u)?certificate():null)
  check(tls,'Supply the TLS certificate chain and private key')
  verifyCertificate(u,tls)
  const c={id,format:1,schema:schema.version,email,origin:u.origin,tls,strictHybrid:input.strictHybrid??!local(u),created:new Date().toISOString(),
    files:random(),db:random(),connectors:connections(input.connectors),service:{ASTRA_DATA_KEY:random(),TEAM_GOOGLE_KEY:random(),TEAM_ICLOUD_KEY:random()}}
  const credential=await newPasswordVerifier(input.password),subject='bos.'+randomUUID()
  mkdirSync(dir,{recursive:true,mode:0o700})
  guard(dir,true)
  save(join(dir,'installation'),id)
  write(dir,root,c,false)
  const key=Buffer.from(c.db,'hex')
  let db
  try{db=connect(join(dir,'workspace.db'),key,true)}finally{key.fill(0)}
  try{
    db.handle.transaction(()=>{
      db.handle.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
      db.handle.exec(`CREATE TABLE bos_instance(id TEXT PRIMARY KEY,created TEXT NOT NULL);
        CREATE TABLE bos_documents(revision INTEGER PRIMARY KEY,author TEXT NOT NULL,at TEXT NOT NULL,content TEXT NOT NULL);`)
      db.handle.prepare('INSERT INTO bos_instance VALUES(?,?)').run(id,c.created)
      // Keeping the internal, opaque owner subject separate from any provider is mandatory.
      db.handle.prepare('INSERT INTO lg_owner_chatgpt_identity(workspace_id,email,subject) VALUES(?,?,?)').run(workspace,email,subject)
      db.handle.prepare("INSERT INTO lg_password_credentials(workspace_id,member_id,login,salt,verifier,version,owner_email,owner_user_id) VALUES(?,'owner',?,?,?,?,?,?)")
        .run(workspace,email,credential.salt,credential.verifier,credential.version,email,subject)
      db.handle.prepare("INSERT INTO lg_core_nodes(workspace_id,id,title) VALUES(?,'core',?)").run(workspace,company.company)
      db.handle.prepare('INSERT INTO bos_documents VALUES(1,?,?,?)').run(subject,c.created,JSON.stringify(company))
      productSchema(db.handle)
      if(input.preset!=='empty')startSales(db.handle,workspace,company.company,c.created)
    }).immediate()
    check(!db.handle.pragma('foreign_key_check').length,'Schema consistency check failed')
  }finally{db.close()}
  return id
}
