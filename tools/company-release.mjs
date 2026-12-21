// Produce the private office, its signed-in gateway and the matching Cloud
// skill from one revision. Never publish credentials or change membership.
import {strict as assert} from 'node:assert'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync,realpathSync,lstatSync,readdirSync} from 'node:fs'
import {resolve,dirname,join,basename,isAbsolute} from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileSha256} from './file-digest.mjs'
import {cloudSkill} from './cloud-skill.mjs'
import {officeProtocol,version} from '../engine/managed/seats.mjs'
import {rulebookVersion} from '../app/lib/operating-model.mjs'
const root=resolve(import.meta.dirname,'..')
const json=path=>JSON.parse(read(path,'utf8'))
const exact=(s,pat)=>typeof s==='string'&&pat.test(s)
const label=/^[a-z][a-z0-9-]{2,57}$/
const known=['project','company','origin','sites','account','worker','edge','office','codexPoint','telegram','flexcard']
export function companySettings(c,hosting){
  assert(c&&typeof c==='object'&&Object.keys(c).every(k=>known.includes(k)),'Unexpected field. Keep secrets in provider bindings.')
  assert(exact(c.project,/^appgprj_[a-f0-9]{32}$/)&&hosting.project_id===c.project,'Wrong Sites project')
  assert(hosting.d1==='DB'&&!hosting.r2&&!hosting.static&&hosting.capabilities?.length===1&&hosting.capabilities[0]==='mcp','Unexpected storage')
  assert(exact(c.account,/^[a-f0-9]{32}$/)&&exact(c.worker,label),'Select a Cloudflare account and Worker')
  assert(exact(c.edge,/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/)&&new URL(c.edge).hostname.split('.')[0]===c.worker,'Unexpected Worker origin')
  assert(exact(c.sites,/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.chatgpt\.site$/)&&new Set([c.edge,c.origin,c.sites]).size===3,'Confirm both site domains')
  const skill=cloudSkill(c.company,c.origin)
  assert((!Object.hasOwn(c,'telegram')||exact(c.telegram,label)&&c.telegram!==c.worker)&&[undefined,'worker','gateway','relay'].includes(c.flexcard),'Invalid connector')
  const vars={BOS_PUBLIC_URL:c.origin,BOS_SITES_URL:c.sites}
  const required=['BOS_EDGE_LINK','BOS_INSTANCE']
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
  return {vars,skill,required:required.sort(),env:{BOS_OFFICE_NAME:c.worker,BOS_TELEGRAM_SERVICE:c.telegram||'',BOS_FLEXCARD_ROUTE:c.flexcard||''}}
}
const run=(bin,args,cwd=root,env=process.env)=>execFileSync(bin,args,{cwd,encoding:'utf8',env,stdio:['ignore','pipe','inherit']}).trim()
const git=(cwd,...args)=>run('git',['-c','core.hooksPath=/dev/null',...args],cwd)
const clean=where=>{assert.equal(git(where,'rev-parse','--show-toplevel'),where);assert(!git(where,'status','--porcelain','--untracked-files=all'),'Release requires clean checkouts');return git(where,'rev-parse','HEAD')}
function inventory(dir){
  return Object.fromEntries(readdirSync(dir,{recursive:true}).sort().flatMap(name=>{
    const f=join(dir,name),s=lstatSync(f)
    assert(!s.isSymbolicLink()&&(s.isFile()||s.isDirectory()))
    return s.isFile()?[[name,fileSha256(f)]]:[]
  }))
}
export function prepare(profile,site,out){
  process.umask(0o077)
  for(const d of [profile,site,out])assert(d&&isAbsolute(d)&&resolve(d)===d&&!d.startsWith(root+'/')&&d!==root)
  assert(realpathSync(profile)===profile&&lstatSync(profile).isFile()&&!(lstatSync(profile).mode&0o077),'Keep the local profile private (0600)')
  assert(realpathSync(site)===site&&!existsSync(out)&&realpathSync(dirname(out))===dirname(out)&&basename(out)!=='.')
  assert(!out.startsWith(site+'/')&&!profile.startsWith(site+'/'),'Use a separate output directory')
  const c=json(profile),hosting=json(join(site,'.openai/hosting.json'))
  const {vars,required,skill,env}=companySettings(c,hosting)
  const revision=clean(root),base=clean(site)
  assert.equal(json(join(root,'engine/dist/package.json')).version,version,'Build the current app before packaging')
  mkdirSync(out,{mode:0o700})
  const worker=join(out,'office'),assistant=join(out,'bos-workspace')
  run(process.execPath,['engine/edge/build.mjs',worker],root,{...process.env,...env})
  const file=join(worker,'wrangler.jsonc'),config=json(file)
  assert.equal(config.name,c.worker)
  assert(config.workers_dev&&!config.preview_urls&&config.durable_objects.bindings.length===1&&config.durable_objects.bindings[0].class_name==='Office')
  assert.equal(config.services?.[0]?.service,c.telegram)
  assert.equal(existsSync(join(worker,'bos_flex_tls.wasm')),c.flexcard==='relay')
  assert.equal(!!config.vpc_networks,c.flexcard==='gateway')
  write(file,JSON.stringify({...config,account_id:c.account,vars},null,2)+'\n')
  mkdirSync(assistant,{mode:0o700})
  write(join(assistant,'SKILL.md'),skill,{flag:'wx'})
  assert.equal(clean(site),base)
  assert.equal(clean(root),revision)
  const compiled=JSON.parse(run(process.execPath,['tools/managed.mjs',site]))
  assert.equal(compiled.sha256,fileSha256(join(site,'worker/index.js')))
  assert.equal(clean(root),revision)
  const changes=git(site,'status','--porcelain','--untracked-files=all').split('\n').filter(Boolean)
  assert(changes.every(l=>/^(?:M |\?\? )(?:worker\/index\.js|\.openai\/hosting\.json|drizzle\/[a-zA-Z0-9_.-]+\.sql)$/.test(l.trimStart())),'Review Sites changes')
  const receipt={version,protocol:officeProtocol,rulebookVersion,revision,site:{project:c.project,base,sha256:compiled.sha256,migrations:inventory(join(site,'drizzle'))},worker:c.worker,
    office:inventory(worker),skill:fileSha256(join(assistant,'SKILL.md')),requiredSecrets:required}
  write(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'})
  return receipt
}
if(import.meta.main){
  const args=process.argv.slice(2)
  assert(args.length===3,'Provide a private company profile, the current clean Sites checkout and a new private output path')
  const r=prepare(...args)
  console.log('Prepared bOS',r.version,'protocol',r.protocol,'at',r.revision,'for existing Sites and Worker. No network changes.')
}
