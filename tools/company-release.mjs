// Produce the private office, its signed-in gateway and the matching Cloud
// skill from one revision. Never publish credentials or change membership.
import {strict as assert} from 'node:assert'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,realpathSync,lstatSync,readdirSync} from 'node:fs'
import {resolve,dirname,join,basename,isAbsolute} from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileSha256} from './file-digest.mjs'
import {cloudSkill} from './cloud-skill.mjs'
import {isWorkspacePlugin} from '../app/lib/chatgpt-workspace.mjs'
import {workspaceKit} from '../engine/edge/workspace-plugin.mjs'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {officeProtocol,version} from '../engine/managed/seats.mjs'
import {rulebookVersion} from '../app/lib/operating-model.mjs'
const root=resolve(import.meta.dirname,'..')
const json=path=>JSON.parse(read(path,'utf8'))
const exact=(s,pat)=>typeof s==='string'&&pat.test(s)
const label=/^[a-z][a-z0-9-]{2,57}$/
const known=['project','company','origin','sites','account','worker','edge','office','codexPoint','telegram','flexcard','destinations','mail','dotLink','dotCallback','chatgptPlugin']
export function companySettings(c,hosting){
  assert(c&&typeof c==='object'&&Object.keys(c).every(k=>known.includes(k)),'Unexpected field. Keep secrets in provider bindings.')
  assert(exact(c.project,/^appgprj_[a-f0-9]{32}$/)&&hosting.project_id===c.project,'Wrong Sites project')
  assert(hosting.d1==='DB'&&!hosting.r2&&!hosting.static&&hosting.capabilities?.length===1&&hosting.capabilities[0]==='mcp','Unexpected storage')
  assert(exact(c.account,/^[a-f0-9]{32}$/)&&exact(c.worker,label),'Select a Cloudflare account and Worker')
  assert(exact(c.edge,/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/)&&new URL(c.edge).hostname.split('.')[0]===c.worker,'Unexpected Worker origin')
  assert(exact(c.sites,/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.chatgpt\.site$/),'Confirm the Sites origin')
  const hosted=c.dotLink==='first-owner'&&c.origin===c.sites
  assert(hosted||new Set([c.edge,c.origin,c.sites]).size===3,'Confirm both site domains')
  if(c.dotLink==='first-owner'&&!hosted){
    assert(!/\.(?:chatgpt\.site|workers\.dev)$/.test(new URL(c.origin).hostname),'Use the assigned Sites address or a custom domain')
  }
  const skill=cloudSkill(c.company,c.origin)
  assert((!Object.hasOwn(c,'telegram')||exact(c.telegram,label)&&c.telegram!==c.worker)&&[undefined,'worker','gateway','relay'].includes(c.flexcard),'Invalid connector')
  if(Object.hasOwn(c,'destinations')){
    const names=c.destinations
    assert(c.office&&Array.isArray(names)&&names.length===1&&
      names.every(x=>exact(x,label)&&![c.telegram,c.worker].includes(x))&&new Set(names).size===names.length,
      'Select a single AIO intake and a bound office')
  }
  if(Object.hasOwn(c,'mail')){
    assert(c.office&&exact(c.mail,label)&&![c.worker,c.telegram,...(c.destinations||[])].includes(c.mail),'Invalid mail service')
  }
  const vars={BOS_PUBLIC_URL:c.origin,BOS_SITES_URL:c.sites}
  const required=['BOS_EDGE_LINK','BOS_INSTANCE']
  const firstOwner=c.dotLink==='first-owner'
  if(firstOwner){
    assert(!Object.hasOwn(c,'office'),'Automatic binding cannot replace a bound office')
    Object.assign(vars,{BOS_MACHINE_ORIGIN:c.edge,BOS_DOT_AUTO:c.dotLink})
  }else{
    if(Object.hasOwn(c,'dotLink'))assert(typeof c.dotLink==='boolean'&&(c.office||!c.dotLink),'Dot needs a bound office')
    if(c.dotLink)vars.BOS_DOT_OFFICE=c.office
  }
  if(Object.hasOwn(c,'chatgptPlugin')){
    assert(c.dotLink&&isWorkspacePlugin(c.chatgptPlugin),'Use the plugin ID from your company’s ChatGPT settings')
    vars.BOS_CHATGPT_PLUGIN_ID=c.chatgptPlugin
  }
  if(Object.hasOwn(c,'dotCallback')){
    assert(c.dotLink&&exact(c.dotCallback,/^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{10,100}$/),'Use the exact callback shown by ChatGPT for this client')
    vars.BOS_DOT_CALLBACK=c.dotCallback
  }
  if(Object.hasOwn(c,'office')||c.flexcard||c.codexPoint){
    assert(exact(c.office,/^[0-9a-f]{64}$/),'A bound company object is required')
    Object.assign(vars,{BOS_MACHINE_ORIGIN:c.edge,BOS_INTAKE_OFFICE:c.office})
    if(c.codexPoint){
      const raw=Buffer.from(c.codexPoint,'base64')
      assert(raw.length===65&&raw[0]===4&&raw.toString('base64')===c.codexPoint,'Provide only the registered public device key')
      Object.assign(vars,{BOS_CODEX_DEVICE:c.codexPoint,BOS_CODEX_OFFICE:c.office})
    }
    if(c.flexcard){
      vars.BOS_FLEXCARD_OFFICE=c.office
      required.push('BOS_FLEXCARD_KEY')
      if(c.flexcard==='relay')required.push('BOS_FLEXCARD_EGRESS')
    }
  }
  return {vars,skill,required:required.sort(),env:{BOS_DOT_LINK:c.dotLink?'1':'',BOS_OFFICE_NAME:c.worker,BOS_MAIL_SERVICE:c.mail||'',BOS_TELEGRAM_SERVICE:c.telegram||'',BOS_DESTINATION_SERVICES:c.destinations?.join(',')||'',BOS_FLEXCARD_ROUTE:c.flexcard||''}}
}
const run=(bin,args,cwd=root,env=process.env)=>execFileSync(bin,args,{cwd,encoding:'utf8',env,stdio:['ignore','pipe','inherit']}).trim()
const git=(cwd,...args)=>run('git',['-c','core.hooksPath=/dev/null',...args],cwd)
const clean=where=>{assert.equal(git(where,'rev-parse','--show-toplevel'),where);assert(!git(where,'status','--porcelain','--untracked-files=all'),'Release requires clean checkouts');return git(where,'rev-parse','HEAD')}
export function inventory(dir){
  return Object.fromEntries(readdirSync(dir,{recursive:true}).sort().flatMap(name=>{
    const f=join(dir,name),s=lstatSync(f)
    assert(!s.isSymbolicLink()&&(s.isFile()||s.isDirectory()))
    return s.isFile()?[[name,fileSha256(f)]]:[]
  }))
}
// A new private Sites template can start without D1 and MCP. Only the
// explicit initial install may add them. Updates require a matching manifest.
export function initialHosting(h){
  assert(h&&typeof h==='object'&&(!h.d1||h.d1==='DB')&&!h.static&&!h.r2&&
    (!h.capabilities||Array.isArray(h.capabilities)&&h.capabilities.every(c=>c==='mcp')),'Existing Sites capabilities are incompatible')
  return {...h,d1:'DB',capabilities:['mcp']}
}
export function prepare(profile,site,out,{initial=false}={}){
  process.umask(0o077)
  for(const d of [profile,site,out])assert(d&&isAbsolute(d)&&resolve(d)===d&&!d.startsWith(root+'/')&&d!==root)
  assert(realpathSync(profile)===profile&&lstatSync(profile).isFile()&&!(lstatSync(profile).mode&0o077),'Keep the local profile private (0600)')
  assert(realpathSync(site)===site&&!existsSync(out)&&realpathSync(dirname(out))===dirname(out)&&basename(out)!=='.')
  assert(!out.startsWith(site+'/')&&!profile.startsWith(site+'/'),'Use a separate output directory')
  const c=json(profile),hosting=json(join(site,'.openai/hosting.json'))
  if(initial)assert(c.dotLink==='first-owner'&&!c.office,'Use a new unbound office')
  const {vars,required,skill,env}=companySettings(c,initial?initialHosting(hosting):hosting)
  const revision=clean(root),base=clean(site)
  assert.equal(json(join(root,'engine/dist/package.json')).version,workspaceVersion,'Build the current app before packaging')
  mkdirSync(out,{mode:0o700})
  const worker=join(out,'office'),assistant=join(out,'bos-workspace')
  run(process.execPath,['engine/edge/build.mjs',worker],root,{...process.env,...env})
  const file=join(worker,'wrangler.jsonc'),config=json(file)
  assert.equal(config.name,c.worker)
  assert(config.workers_dev&&!config.preview_urls&&config.durable_objects.bindings.length===1&&config.durable_objects.bindings[0].class_name==='Office')
  assert.equal(config.services?.find(x=>x.binding==='BOT_MANAGER')?.service,c.telegram)
  assert.deepEqual((config.services||[]).filter(s=>s.entrypoint==='DestinationStatus'),
    (c.destinations||[]).map((service,i)=>({binding:'AIO_DESTINATION_'+i,service,entrypoint:'DestinationStatus'})))
  assert.equal(existsSync(join(worker,'bos_flex_tls.wasm')),c.flexcard==='relay')
  assert.deepEqual(config.services?.find(x=>x.binding==='MAIL_SERVICE'),c.mail?{binding:'MAIL_SERVICE',service:c.mail,entrypoint:'OfficeMail'}:undefined)
  assert.equal(!!config.vpc_networks,c.flexcard==='gateway')
  write(file,JSON.stringify({...config,account_id:c.account,vars},null,2)+'\n')
  mkdirSync(assistant,{mode:0o700})
  write(join(assistant,'SKILL.md'),skill,{flag:'wx'})
  const plugin=join(out,'chatgpt-workspace')
  if(c.dotLink){
    const files=workspaceKit(c.company,c.origin,c.edge)
    for(const [path,value] of Object.entries(files)){
      const dest=join(plugin,path)
      assert(dest.startsWith(plugin+'/'))
      mkdirSync(dirname(dest),{recursive:true,mode:0o700})
      write(dest,value,{flag:'wx',mode:0o600})
    }
  }
  assert.equal(clean(site),base)
  assert.equal(clean(root),revision)
  const compiled=JSON.parse(run(process.execPath,['tools/managed.mjs',site]))
  assert.equal(compiled.sha256,fileSha256(join(site,'worker/index.js')))
  companySettings(c,json(join(site,'.openai/hosting.json')))
  assert.equal(clean(root),revision)
  const changes=git(site,'status','--porcelain','--untracked-files=all').split('\n').filter(Boolean)
  assert(changes.every(l=>/^(?:M |\?\? )(?:worker\/index\.js|\.openai\/hosting\.json|drizzle\/[a-zA-Z0-9_.-]+\.sql)$/.test(l.trimStart())),'Review Sites changes')
  const receipt={version,protocol:officeProtocol,rulebookVersion,revision,site:{project:c.project,base,sha256:compiled.sha256,migrations:inventory(join(site,'drizzle'))},worker:c.worker,
    plugins:c.dotLink?inventory(plugin):{},office:inventory(worker),skill:fileSha256(join(assistant,'SKILL.md')),requiredSecrets:required}
  write(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'})
  return receipt
}
if(import.meta.main){
  const args=process.argv.slice(2)
  assert(args.length===3,'Provide a private company profile, the current clean Sites checkout and a new private output path')
  const r=prepare(...args)
  console.log('Prepared bOS',r.version,'protocol',r.protocol,'at',r.revision,'for existing Sites and Worker. No network changes.')
}
