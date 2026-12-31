// Invoked only by the native entry sheet. The app verifies the signed CLI
// before starting this bundled helper. No open-ended CLI or chat requests.
import {execFileSync} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,realpathSync,readdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {openServer} from './app-server.mjs'

const release='8.0.0'
const catalogs=new Map([
  ['6.4.2','724c3d29a01524dbc69f57025f7ee482d4167a6ec8a0791571ae0898cbbc4287'],
  ['6.5.0','715ced53170031cc3d526d7f52043b79d4c43d5961d60e9b180bdf0dd3cda327']
])
const knownGuides=new Set([
  '9c0dbe91f7f994646dbb49826b61bb60051c4538456d617f5effd05484d6b32c',
  '880c3659837400105c0c4d600980edcaa5091654ec2e0c5f6e6a1f2d332d838f'
])
const marketplace='bos-suite'
const pluginIds=['bos-work','bos-connect']
export const section='bOS · Workspace'
export const topics=['bOS · Installation','Мій день','Робочі матеріали','Рішення й перевірки']
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const script=import.meta.dirname
const fail=code=>{throw new Error(code)}
const check=(ok,code='invalid')=>{if(!ok)fail(code)}
const hash=x=>createHash('sha256').update(x).digest('hex')
const allow=['invalid','profile','conflict','permission','client','changed','verify','policy','duplicate','running','lost','network','thread','catalog','uncertain','timeout']
const protocolError=e=>allow.includes(e.message)?e.message:'client'
const phaseError=(e,stage)=>allow.includes(e.message)?e:Error(stage)
const canonical=p=>realpathSync(p).normalize('NFC')===resolve(p).normalize('NFC')
const directory=path=>{
  if(!existsSync(path))mkdirSync(path,{mode:0o700,recursive:true})
  const s=lstatSync(path)
  check(s.isDirectory()&&!s.isSymbolicLink()&&canonical(path)&&
     (process.platform==='win32'||(s.uid===process.getuid()&&!(s.mode&0o077))),'permission')
  return realpathSync(path)
}
function catalog(path){
  const entries=readdirSync(path,{recursive:true}).sort()
  const records=[]
  for(const p of entries){
    const full=join(path,p),s=lstatSync(full)
    if(s.isDirectory())continue
    check(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&s.size<512*1024,'conflict')
    records.push([p,hash(readFileSync(full))])
  }
  return hash(JSON.stringify(records))
}

export function installPlugins(binary,base,checkOnly=false) {
  const store=join(directory(base),release)
  const source=join(script,'marketplace')
  const expected=catalog(source)
  if(checkOnly)check(existsSync(store),'catalog')
  if(!existsSync(store)){
    const tmp=mkdtempSync(join(base,'.store-'))
    cpSync(source,tmp,{recursive:true})
    check(catalog(tmp)===expected,'verify')
    renameSync(tmp,store)
  }
  check(canonical(store)&&catalog(store)===expected,'conflict')
  const cli=(...args)=>{
    const raw=execFileSync(binary,['plugin',...args,'--json'],{
      cwd:base,encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:1024*1024,timeout:20000,windowsHide:true})
    return JSON.parse(raw)
  }
  const known=cli('marketplace','list').marketplaces.filter(row=>row.name===marketplace)
  const prior=known[0]?.root
  const previous=[...catalogs.keys()].find(version=>prior===join(base,version))
  const old=previous?join(base,previous):null
  check(!known.length||known.length===1&&(prior===store||previous),'conflict')
  const active=()=>cli('list','--marketplace',marketplace).installed
  const before=prior?active():[]
  const owned=id=>pluginIds.some(name=>name+'@'+marketplace===id)
  const validOld=()=>!!old&&existsSync(old)&&canonical(old)&&catalog(old)===catalogs.get(previous)
  if(old)check(validOld(),'conflict')
  for(const p of before){
    check(owned(p.pluginId)&&p.installed&&(p.version===release||previous&&p.version===previous),'conflict')
    check(p.enabled,'policy')
  }
  // Returning to setup must never re-install a removed plugin or grant access.
  if(checkOnly){
    check(prior===store,'catalog')
    return pluginIds.filter(name=>before.some(p=>p.pluginId===name+'@'+marketplace&&p.version===release&&p.enabled))
  }
  const register=path=>{
    const added=cli('marketplace','add',path)
    check(added.marketplaceName===marketplace&&added.installedRoot===path,'verify')
  }
  // Only the original, hash-matched local kit can be migrated. Never replace
  // an operator-managed catalog or override a disabled plugin.
  const moved=!!old
  if(moved)cli('marketplace','remove',marketplace)
  try{
    if(prior!==store)register(store)
    const current=active()
    for(const name of pluginIds){
      const id=name+'@'+marketplace
      const found=current.find(v=>v.pluginId===id)
      if(found){
        check(found.enabled,'policy')
        check(found.installed,'conflict')
        if(found.version===release)continue
        check(found.version===previous&&validOld(),'conflict')
      }
      const item=cli('add',id)
      check(item.pluginId===id&&item.version===release,'verify')
    }
    const result=active()
    check(pluginIds.every(name=>result.some(v=>v.pluginId===name+'@'+marketplace&&v.version===release&&v.installed&&v.enabled)),'verify')
  }catch(e){
    if(moved&&validOld()){
      const entries=cli('marketplace','list').marketplaces.filter(m=>m.name===marketplace)
      if(entries.length===1&&entries[0].root===store)cli('marketplace','remove',marketplace)
      if(!entries.length||entries.length===1&&entries[0].root===store){
        register(old)
        for(const p of before)cli('add',p.pluginId)
      }
    }
    throw e
  }
  return [...pluginIds]
}

// Product entry points, never company roles. A paid personal ChatGPT account
// does not sign into someone else's office. Unknown plans fail closed.
export function planAccess(plan) {
  switch(plan){
    case 'free': return 'demo'
    case 'prolite':case 'pro':case 'promax':case 'self_serve_business_prolite':
    case 'enterprise':case 'enterprise_cbp_automation':case 'enterprise_cbp_usage_based':
    case 'ent26':case 'edu_pro': return 'create'
    case 'go':case 'plus':case 'team':case 'self_serve_business_usage_based':case 'business':
    case 'edu':case 'edu_plus':case 'sci':case 'sci_plus':case 'law':case 'finserv':case 'hc_consumption': return 'join'
    default:return 'unknown'
  }
}
export function identity({account,userId}){
  if(!account||account.type!=='chatgpt')return null
  const email=account.email?.trim().toLowerCase()
  check(email?.length<=100&&/^[a-z\d._+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(email),'profile')
  // This fingerprint selects only a local setup directory. Never confer
  // membership in any existing organisation using account/read or an email.
  const owner=hash(JSON.stringify(['bos:profile:1',userId||account.email,account.workspaceId||account.accountId||account.workspaceName||''])).slice(0,24)
  const title=account.workspaceName?.trim().slice(0,90)??''
  const organization=title&&!/personal|individual|^my workspace$/i.test(title)&&!/[\p{C}<>]/u.test(title)?title:''
  return {email,owner,organization,access:planAccess(account.planType)}
}
async function list(call,name,params){
  const data=[]
  let cursor
  for(let i=0;i<200;i++){
    const page=await call(name,{...params,cursor,limit:50})
    check(Array.isArray(page.data),'verify')
    data.push(...page.data)
    if(!page.nextCursor)return data
    check(cursor!==page.nextCursor,'verify')
    cursor=page.nextCursor
  }
  fail('verify')
}
export async function workThreads(call,folder,create,guard=async()=>{}){
  const sections=(await list(call,'threadSection/list',{})).filter(s=>s.name===section)
  check(sections.length<2,'duplicate')
  let selected=sections[0]
  if(!selected&&create){await guard();selected=(await call('threadSection/create',{name:section})).section}
  check(selected&&typeof selected.id==='string'&&!!selected.id,'verify')
  const rows=await list(call,'thread/list',{sectionId:selected.id,cwd:folder,archived:false})
  const ids=[]
  for(const name of topics){
    const matches=rows.filter(t=>t.name===name&&t.cwd===folder&&!t.ephemeral&&!t.forkedFromId&&!t.archived)
    check(matches.length<=1,'duplicate')
    let id=matches[0]?.id
    if(!id&&create){
      await guard()
      const params={cwd:folder,approvalPolicy:'on-request',sandbox:'read-only',ephemeral:false,modelProvider:'openai'}
      if(name===topics[0])params.developerInstructions=readFileSync(join(script,'guide.md'),'utf8')
      const {thread}=await call('thread/start',params)
      check(thread?.cwd===folder&&uuid.test(thread.id)&&!thread.ephemeral,'thread')
      id=thread.id
      await guard()
      await call('thread/name/set',{threadId:id,name})
      await call('thread/section/move',{threadId:id,sectionId:selected.id})
    }
    check(uuid.test(id)&&!ids.includes(id),'verify')
    ids.push(id)
  }
  return ids
}
// A launch can be retried, a model request with an unknown outcome cannot.
// Persist only an opaque claim per installation thread. No messages, app names,
// secrets or account details are copied into the installer state.
export function firstMessage(lang,team=false){
  const greetings={
    uk:'Почнімо налаштування bOS. Покажи перший крок для підключення робочих інструментів.',
    en:'Start bOS setup. Show me the first step to connect my work tools.',
    ru:'Начнём настройку bOS. Покажи первый шаг для подключения рабочих инструментов.',
    he:'נתחיל בהגדרת bOS. מה הצעד הראשון לחיבור כלי העבודה שלי?'
  }
  check(Object.hasOwn(greetings,lang),'invalid')
  if(team)return {
    uk:'Я вже приєднався до команди bOS. Як підключити особисті інструменти в ChatGPT?',
    en:'I joined an existing bOS team. How do I connect my personal tools in ChatGPT?',
    ru:'Я уже в команде bOS. Как подключить личные инструменты в ChatGPT?',
    he:'כבר הצטרפתי לצוות ב־bOS. איך מחברים את הכלים האישיים שלי ב־ChatGPT?'
  }[lang]
  return greetings[lang]
}
const greetingPolicy='You are the bOS onboarding assistant. Give a brief welcome and one clear next step in the language of the user. Work and Connections plugins, four work chats and the local bos-company bridge have already been verified. No tools in this first turn. No claims of account or data access. For someone already in a team, skip company creation and domain registration. Only ask a new owner whether to register a new domain, use an existing one or stay local in the bOS setup window. Then point them to the Gmail, Calendar and Drive cards for individual ChatGPT permissions. Company services handles GitHub, Cloudflare Workers and DNS separately. Never claim a domain has been bought or linked. Never ask for secrets, identifiers or links in chat.'
export async function startIntro({binary,open,folder,owner,thread,lang,team=false,options,safe,timeout=75000}){
  check(uuid.test(thread)&&/^[a-f0-9]{24}$/.test(owner))
  const prompt=firstMessage(lang,team)
  const {config,flags}=options(binary,folder)
  let active,changed=false,answer,waiting,complete
  const done=new Promise(resolve=>{complete=resolve})
  const notify=(method,p)=>{
    if(method==='account/updated'&&p?.authMode!=='chatgpt'){changed=true;complete('changed');return}
    if(p?.threadId!==thread)return
    const id=p.turnId??p.turn?.id
    if(!id||active&&id!==active)return
    if(method==='item/completed'&&p.item?.type==='agentMessage'&&p.item.text?.trim())answer=id
    if(method==='turn/completed'){
      const replied=answer===id||p.turn.items?.some(i=>i.type==='agentMessage'&&i.text?.trim())
      waiting={id,status:p.turn.status==='completed'&&replied?'answered':'uncertain'}
      if(active===id)complete(waiting.status)
    }
  }
  const client=await open(binary,folder,{flags,notify})
  const {call}=client
  let timer
  const guard=async()=>{
    const actual=identity(await call('account/read',{refreshToken:false}))
    check(!changed&&actual?.owner===owner&&['create','join'].includes(actual.access),'changed')
  }
  const hasTurns=async()=>{
    const page=await call('thread/turns/list',{threadId:thread,limit:1,itemsView:'summary',sortDirection:'desc'})
    check(Array.isArray(page.data),'verify')
    return page.data.length>0||!!page.nextCursor
  }
  try{
    await guard()
    const ids=await workThreads(call,folder,false)
    check(thread===ids[0],'changed')
    if(await hasTurns())return 'existing'
    const claim=join(folder,'.intro-'+thread)
    if(existsSync(claim))return 'uncertain'
    await safe(call,config)
    const r=await call('thread/resume',{threadId:thread,excludeTurns:true,cwd:folder,approvalPolicy:'never',sandbox:'read-only',
      modelProvider:'openai',developerInstructions:greetingPolicy,config:{...config,'features.shell_tool':false,
        'features.apps':false,'features.plugins':false,'features.computer_use':false,'features.hooks':false,
        'features.memories':false,web_search:'disabled'}})
    check(r.thread?.id===thread&&r.thread.cwd===folder&&!r.thread.ephemeral&&!r.thread.forkedFromId&&r.cwd===folder,'thread')
    check(r.approvalPolicy==='never'&&r.sandbox?.type==='readOnly'&&r.sandbox.networkAccess===false&&r.modelProvider==='openai','policy')
    await safe(call,config)
    if(await hasTurns())return 'existing'
    await guard()
    const nonce=randomUUID()
    try{writeFileSync(claim,nonce,{mode:0o600,flag:'wx',flush:true})}catch(e){if(e.code==='EEXIST')return 'uncertain';throw e}
    try{
      const result=await call('turn/start',{threadId:thread,clientUserMessageId:nonce,input:[{type:'text',text:prompt,text_elements:[]}],
        cwd:folder,approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false}})
      active=result.turn?.id
      check(active,'uncertain')
      if(waiting?.id===active)complete(waiting.status)
      timer=setTimeout(()=>complete('uncertain'),timeout)
      const resultState=await done
      await guard()
      return resultState
    }catch(e){if(e.message==='changed')throw e;return 'uncertain'}
  }finally{clearTimeout(timer);await client.close()}
}

export function connectorSummary(result){
  check(Array.isArray(result?.apps),'verify')
  const appSpec=JSON.parse(readFileSync(join(script,'marketplace','plugins','bos-connect','.app.json'),'utf8')).apps
  return Object.fromEntries(Object.entries(appSpec).map(([name,{id}])=>{
    const current=result.apps.find(a=>a.id===id)
    return [name,!current?'unknown':!current.enabled?'disabled':current.callable?'available':'limited']
  }))
}
export async function bootstrap(binary,op,expected,home=homedir(),open=openServer,intro={}){
  check(op==='inspect'||(['setup','welcome','connections'].includes(op)&&/^[a-f0-9]{24}$/.test(expected)))
  const base=join(home,'Library','Application Support','bOS','Standalone')
  const catalogRoot=join(base,'Suite')
  const initial=directory(catalogRoot)
  let client=await open(binary,initial)
  const releaseClient=async()=>{
    const current=client
    client=undefined
    await current?.close()
  }
  try{
    const account=async()=>identity(await client.call('account/read',{refreshToken:false}))
    const start=await account()
    if(!start)return {signedIn:false}
    if(op==='inspect')return {signedIn:true,...start}
    check(['create','join'].includes(start.access),'policy')
    const guard=async()=>{
      const now=await account()
      check(now&&now.owner===expected&&now.email===start.email&&now.access===start.access,'changed')
    }
    check(start.owner===expected,'changed')
    if(op==='connections'){
      // The catalog and conversation readback are independent of OAuth availability.
      // Never emit raw app or thread objects, tools, tokens or other conversations.
      let installed=[],thread,count=0,issue,connectors,offline=false
      try{installed=installPlugins(binary,initial,true)}catch(e){issue=protocolError(phaseError(e,'catalog'))}
      const folder=join(base,'Work','bos',expected)
      try{
        check(existsSync(folder)&&canonical(folder),'permission')
        const ids=await workThreads(client.call,folder,false)
        thread=ids[0]
        count=ids.length
      }catch(e){issue??=protocolError(phaseError(e,'thread'))}
      await guard()
      try{connectors=connectorSummary(await client.call('app/installed',{forceRefresh:true}))}
      catch{offline=true}
      await guard()
      return {signedIn:true,owner:expected,installed,count,thread,issue,connectors,offline}
    }
    const work=directory(join(base,'Work','bos'))
    const folder=directory(join(work,expected))
    const file=join(folder,'AGENTS.md'),guide=readFileSync(join(script,'guide.md'),'utf8')
    if(!existsSync(file))writeFileSync(file,guide,{flag:'wx',mode:0o600})
    check(lstatSync(file).isFile()&&lstatSync(file).nlink===1&&canonical(file),'permission')
    if(op==='welcome'){
      await releaseClient()
      const relay=existsSync(join(script,'..','work-chat.mjs'))?'../work-chat.mjs':'../macOS/work-chat.mjs'
      const {options,safe}=await import(relay)
      const result=await startIntro({binary,open,folder,owner:expected,thread:intro.thread,lang:intro.lang,team:intro.team===true,options,safe})
      if(['answered','existing'].includes(result)){
        const flag=join(folder,'.workspace-'+release)
        if(!existsSync(flag))writeFileSync(flag,release,{flag:'wx',mode:0o600})
      }
      return {signedIn:true,owner:expected,thread:intro.thread,greeting:result}
    }
    const original=hash(readFileSync(file))
    if(knownGuides.has(original)){
      const tmp=join(folder,'.guide-'+randomUUID())
      writeFileSync(tmp,guide,{flag:'wx',mode:0o600})
      if(hash(readFileSync(file))===original)renameSync(tmp,file)
    }
    let installed
    try{installed=installPlugins(binary,initial)}catch(e){throw phaseError(e,'catalog')}
    await guard()
    let ids
    try{ids=await workThreads(client.call,folder,true,guard)}catch(e){throw phaseError(e,'thread')}
    await releaseClient()
    client=await open(binary,initial)
    await guard()
    const confirmed=await workThreads(client.call,folder,false)
    await guard()
    check(ids.every((id,n)=>id===confirmed[n]),'verify')
    return {signedIn:true,owner:expected,installed,section,thread:ids[0],count:ids.length}
  }finally{await releaseClient()}
}

async function run(){
  process.umask(0o077)
  const [binary,op]=process.argv.slice(2)
  check(process.platform==='darwin'&&binary&&canonical(binary)&&!process.stdin.isTTY)
  const app='Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
  check(binary==='/'+app||binary===join(homedir(),app),'client')
  execFileSync('/usr/bin/codesign',['--verify','--strict','-R','=anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex"',binary],{stdio:'ignore',timeout:10000})
  const [expected,thread,lang,route]=readFileSync(0,'utf8').trim().split('\n')
  return bootstrap(binary,op,expected,homedir(),openServer,{thread,lang,team:route==='team'})
}
if(process.argv[1]&&existsSync(process.argv[1])&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
  run().catch(e=>({error:protocolError(e)})).then(message=>process.stdout.write(JSON.stringify(message)+'\n'))
}
