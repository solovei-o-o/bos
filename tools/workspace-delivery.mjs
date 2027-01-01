// Only for the first release of a blank private office. Existing companies
// continue to use company-release. No DNS, invitation or sharing operations.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {parseArgs} from 'node:util'
import {lstatSync,readFileSync,realpathSync,existsSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {companySettings,initialHosting,inventory} from './company-release.mjs'
import {verifyPackage,initialProfile} from './workspace-bootstrap.mjs'
import {workerOrigin} from './worker-origin.mjs'
import {fileSha256} from './file-digest.mjs'
import {officeProtocol,version} from '../engine/managed/seats.mjs'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {rulebookVersion} from '../app/lib/operating-model.mjs'
const root=resolve(import.meta.dirname,'..')
const digest=s=>createHash('sha256').update(s).digest('hex')
const git=(cwd,...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
function dir(path){
  assert(path&&realpathSync(path)===path&&lstatSync(path).isDirectory(),'Select a real absolute path')
  return path
}
function checked(path){
  const s=lstatSync(path)
  assert(realpathSync(path)===path&&s.nlink===1&&s.isFile(),'Links and missing files are not allowed')
  return path
}
const json=path=>JSON.parse(readFileSync(checked(path),'utf8'))

// The approval digest binds both providers and the complete reviewed release.
// It is not a signature. Always run this from the trusted, clean checkout.
export function preflight({site,output}){
  dir(site);dir(output)
  assert(!(lstatSync(output).mode&0o077),'Keep the first release directory private')
  const release=dir(join(output,'release')),office=dir(join(release,'office'))
  const kit=dir(join(release,'chatgpt-workspace'))
  const conf=json(join(output,'company.json')),r=json(join(release,'receipt.json'))
  assert(git(root,'rev-parse','--show-toplevel')===root&&git(root,'rev-parse','HEAD')===r.revision&&!git(root,'status','--porcelain','--untracked-files=all'),'Use the clean release revision')
  assert(git(site,'rev-parse','--show-toplevel')===site&&git(site,'rev-parse','HEAD')===r.site.base,'Sites base changed')
  assert(!git(site,'diff','--cached','--name-only'),'Review staged files first')
  assert(r.version===version&&r.protocol===officeProtocol&&r.rulebookVersion===rulebookVersion,'Release mismatch')
  const before=JSON.parse(git(site,'show','HEAD:.openai/hosting.json'))
  const hosting=json(join(site,'.openai/hosting.json'))
  assert.deepEqual(hosting,initialHosting(before),'Unexpected hosting change')
  assert.deepEqual(conf,initialProfile(conf,hosting),'A new install cannot reuse an office or its connectors')
  assert(conf.project===r.site.project&&conf.worker===r.worker,'Review selected providers')
  assert.deepEqual(inventory(dir(join(site,'drizzle'))),r.site.migrations,'Migration changes')
  assert(fileSha256(checked(join(site,'worker/index.js')))===r.site.sha256,'Gateway changes')
  assert(git(site,'status','--porcelain','--untracked-files=all').split('\n').every(row=>
    /^(?:M |\?\? )(?:worker\/index\.js|\.openai\/hosting\.json|drizzle\/[a-zA-Z0-9_.-]+\.sql)$/.test(row.trimStart())),'Unexpected Sites files')
  assert.deepEqual(inventory(office),r.office,'Worker files changed')
  assert.deepEqual(inventory(kit),r.plugins,'Plugin files changed')
  const {launch}=verifyPackage(kit,conf.origin,conf.edge)
  const {vars,required,skill}=companySettings(conf,hosting)
  assert(digest(skill)===r.skill&&fileSha256(checked(join(release,'bos-workspace/SKILL.md')))===r.skill,'Skill changes')
  const config=json(join(office,'wrangler.jsonc'))
  assert.deepEqual(config.vars,vars,'Check Worker settings')
  assert.deepEqual(r.requiredSecrets,required,'Check provider secrets')
  assert(config.account_id===conf.account&&config.name===conf.worker&&config.workers_dev===true&&config.preview_urls===false&&
    config.main==='worker.mjs'&&config.assets?.directory==='./files'&&config.assets.run_worker_first===true&&
    !['env','build','routes','route','triggers','services','vpc_networks','d1_databases','kv_namespaces','dispatch_namespaces'].some(k=>k in config),
    'Unexpected deployment target')
  const plan=digest(JSON.stringify([conf,r,hosting]))
  return {version:workspaceVersion,revision:r.revision,plan,company:conf.company,
    office:{account:conf.account,name:conf.worker,origin:conf.edge,secrets:required},
    site:{project:conf.project,audience:'private',gateway:r.site.sha256,
      values:{BOS_COMPANY:conf.company,BOS_EDGE_HOST:conf.edge,BOS_PUBLIC_URL:conf.origin,BOS_SITES_URL:conf.sites,
        BOS_TENANT:'bos-'+digest('private-site/'+conf.project).slice(0,32)},
      secrets:['BOS_MASTER','BOS_EDGE_LINK','BOS_OWNER_LOGIN'],removeAfterOwnerLogin:['BOS_OWNER_LOGIN']},
    plugin:launch.name,workspace:launch.launch}
}

// Keep secrets in the operator's secret store and anonymous pipes only.
// POSIX cat uses a normal pipe for /dev/stdin even when Node uses a socket.
function upload({output},token,secrets,simulation){
  const wrangler=join(root,'site/node_modules/wrangler/bin/wrangler.js')
  const options=['deploy','--config',join(output,'release/office/wrangler.jsonc'),'--secrets-file','/dev/stdin','--keep-vars']
  if(simulation)options.push('--dry-run')
  const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'1',WRANGLER_SEND_METRICS:'false',
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false',...(simulation?{}:{CLOUDFLARE_API_TOKEN:token})}
  const input=Object.entries(secrets).map(([k,v])=>k+'='+v+'\n').join('')
  let status
  try{
    status=execFileSync('/bin/sh',['-c','/bin/cat | "$@"','bos',process.execPath,wrangler,...options],
      {input,cwd:output,stdio:['pipe','pipe','pipe'],env,timeout:180000,maxBuffer:512000,encoding:'utf8'})
  }catch{throw Error('Wrangler could not confirm the requested operation')}
  if(simulation)assert(status.includes('dry-run')&&Object.keys(secrets).every(key=>status.includes(key)),'Update Wrangler before deploying')
}
export function rehearsal(input){
  const context=preflight(input)
  upload(input,undefined,{BOS_INSTANCE:'placeholder',BOS_EDGE_LINK:'placeholder'},true)
  assert(preflight(input).plan===context.plan,'Files changed during rehearsal')
  return {...context,dryRun:true}
}

const validId=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)
async function cloud(account,token,path,body){
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/'+path,{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(25000)})
  if(!res.ok)throw Error('Cloudflare did not confirm the requested operation')
  const payload=await res.json()
  assert(payload.success===true,'Cloudflare operation failed')
  return payload.result
}
const strong=s=>typeof s==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(s)&&Buffer.from(s,'base64').toString('base64')===s

export async function provision(plan,expected,credentials,adapters){
  assert(typeof expected==='string'&&expected===plan.plan&&/^[a-f0-9]{64}$/.test(expected),'Review the current plan before publishing')
  const {name,origin}=plan.office
  const {BOS_INSTANCE:instance,BOS_EDGE_LINK:link}=credentials
  assert(strong(instance)&&strong(link)&&instance!==link,'Provide distinct operator-managed keys')
  const {request,bind,previous,upload,validate}=adapters
  const {subdomain}=await request('subdomain')
  assert(subdomain&&origin===workerOrigin(name,subdomain),'Check the account and assigned subdomain')
  function match(w){
    assert(validId(w?.id)&&w.name===name,'Unconfirmed Worker name and identifier')
  }
  let worker=previous?.()
  if(worker){
    match(worker)
    assert(worker.plan===expected,'Reservation belongs to a different plan')
  }else{
    // POST is create-only. Never pass an arbitrary pre-existing worker name
    // directly to a command that can update a live deployment.
    worker=await request('workers',{name})
    match(worker)
    bind({id:worker.id,name,plan:expected})
  }
  const route='workers/'+worker.id
  const check=async()=>{
    const item=await request(route)
    match(item)
    assert(item.id===worker.id,'Reservation changed')
  }
  await check()
  const versions=await request(route+'/versions')
  assert(Array.isArray(versions)&&!versions.length,'Worker already has a version. Review this office separately.')
  await validate()
  await check()
  await upload({BOS_INSTANCE:instance,BOS_EDGE_LINK:link})
  await check()
  const published=await request(route+'/versions')
  assert(Array.isArray(published)&&published.length===1&&typeof published[0]?.id==='string','Verify the published Worker version')
  const info=await request('scripts/'+name+'/deployments')
  const deployments=Array.isArray(info)?info:info?.deployments
  const versionsLive=deployments?.[0]?.versions
  assert(deployments?.length===1&&versionsLive?.length===1&&versionsLive[0].version_id===published[0].id&&versionsLive[0].percentage===100,'Check Worker traffic before Sites delivery')
  return {version:plan.version,worker:name,workerVersion:published[0].id,office:'deployed',site:'needs-private-delivery',workspace:plan.workspace}
}

if(import.meta.main){
  const [cmd,...args]=process.argv.slice(2)
  try{
    process.umask(0o077)
    const input=parseArgs({args,options:{site:{type:'string'},output:{type:'string'},plan:{type:'string'}}}).values
    assert(['preview','publish-office'].includes(cmd),'Use preview or publish-office')
    const plan=rehearsal(input)
    if(cmd==='preview')console.log(JSON.stringify(plan))
    else{
      const token=process.env.CLOUDFLARE_API_TOKEN
      assert(!!token,'Use a scoped Cloudflare credential')
      const file=join(input.output,'office-reservation.json')
      const state=await provision(plan,input.plan,process.env,{
        previous:()=>existsSync(file)?json(file):null,
        bind:data=>writeFileSync(file,JSON.stringify(data)+'\n',{mode:0o600,flag:'wx'}),
        request:(path,body)=>cloud(plan.office.account,token,path,body),
        validate:()=>assert(preflight(input).plan===plan.plan,'Reviewed files changed'),
        upload:values=>upload(input,token,values,false)
      })
      console.log(JSON.stringify(state))
    }
  }catch(e){
    // No API response bodies, bindings, command arguments or provider logs.
    const msg=e instanceof assert.AssertionError?e.message.split('\n')[0]:'Check the private release, provider permissions and office reservation.'
    console.error(msg)
    process.exitCode=1
  }
}
