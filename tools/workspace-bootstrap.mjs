// Run from the trusted bOS release. A downloaded plugin archive is data only.
// This file never requests, receives or stores user sessions or service keys.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {parseArgs} from 'node:util'
import {existsSync,realpathSync,lstatSync,readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs'
import {isAbsolute,resolve,dirname,join} from 'node:path'
import {workspaceKit} from '../engine/edge/workspace-plugin.mjs'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {companySettings,prepare,initialHosting} from './company-release.mjs'
const source=resolve(import.meta.dirname,'..')
function location(path){
  assert(typeof path==='string'&&isAbsolute(path)&&resolve(path)===path&&path!==source&&!path.startsWith(source+'/'),'Use a separate absolute directory')
  assert(realpathSync(path)===path&&lstatSync(path).isDirectory(),'Use a local directory without links')
  return path
}
function plain(root,name){
  const path=join(root,name)
  const st=lstatSync(path)
  assert(st.isFile()&&st.size<=100000&&st.nlink===1&&realpathSync(path)===path,'Unexpected file or link')
  return readFileSync(path,'utf8')
}
export function initialProfile({company,origin,sites,edge,account,project},hosting){
  assert(typeof edge==='string','Missing Worker origin')
  const worker=new URL(edge).hostname.split('.')[0]
  assert(typeof company==='string'&&company.trim()===company&&company.length,'Missing company name')
  const profile={project,account,company,origin:origin===undefined?sites:origin,sites,worker,edge,dotLink:'first-owner'}
  companySettings(profile,initialHosting(hosting))
  return profile
}
export function launchWorkspace(input){
  process.umask(0o077)
  const site=location(input.site),out=input.output
  assert(isAbsolute(out)&&resolve(out)===out&&!existsSync(out)&&out!==site&&!out.startsWith(site+'/'),'Use a new private destination')
  location(dirname(out))
  const hosting=JSON.parse(plain(site,'.openai/hosting.json'))
  const profile=initialProfile(input,hosting)
  // Never reuse an installed company's state or existing connector settings.
  assert(!existsSync(join(site,'drizzle'))||!readdirSync(location(join(site,'drizzle'))).length,'Use company-release to update a running workspace')
  assert(!existsSync(join(site,'worker/index.js'))||!plain(site,'worker/index.js').includes('BOS_EDGE_LINK'),'This site already has a gateway')
  mkdirSync(out,{mode:0o700})
  const file=join(out,'company.json')
  writeFileSync(file,JSON.stringify(profile,null,2)+'\n',{mode:0o600,flag:'wx'})
  const result=prepare(file,site,join(out,'release'),{initial:true})
  return {version:workspaceVersion,firstOwner:profile.dotLink,revision:result.revision,plugins:Object.keys(result.plugins).length,
    worker:profile.worker,site:result.site.project,needsProviderSetup:true}
}
export function verifyPackage(folder,origin,edge){
  const dir=location(folder)
  const launch=JSON.parse(plain(dir,'workspace/launch.json'))
  // Rebuild every file from this trusted revision and operator-confirmed URLs.
  // Never execute code from the archive, or trust a self-supplied checksum.
  const allowed=workspaceKit(launch.workspace,origin,edge)
  const entries=readdirSync(dir)
  for(const name of entries){
    const part=lstatSync(join(dir,name))
    if(part.isDirectory()){
      assert(Object.keys(allowed).some(k=>k.startsWith(name+'/')),'Unexpected folder')
      entries.push(...readdirSync(join(dir,name)).map(sub=>name+'/'+sub))
    }else assert(part.isFile()&&Object.hasOwn(allowed,name),'Unexpected file or link')
  }
  for(const [name,value] of Object.entries(allowed))assert(plain(dir,name)===value,'Plugin files must match the verified release and selected domains')
  return {dir,launch}
}

// The explicit connect command installs only the named company's local
// catalog. Honor an existing admin policy, disabled plugin and foreign path.
export function connectCodex({folder,origin,edge},run){
  const {dir,launch}=verifyPackage(folder,origin,edge)
  const {name,market,version}=launch
  const id=name+'@'+market
  const cli=run||((...args)=>JSON.parse(execFileSync('codex',['plugin',...args,'--json'],{
    cwd:dir,stdio:['ignore','pipe','ignore'],encoding:'utf8',timeout:30000,maxBuffer:2**20,windowsHide:true})))
  const list=()=>cli('list','--marketplace',market).installed
  const prior=cli('marketplace','list').marketplaces.filter(m=>m.name===market)
  assert(!prior.length||prior.length===1&&prior[0].root===dir,'A different catalog uses this name')
  const rows=list()
  const matching=rows.filter(v=>v.pluginId===id)
  assert(rows.length===matching.length&&matching.length<=1,'Conflicting marketplace entries')
  const valid=v=>v?.version===version&&v.installed&&v.enabled&&v.source?.source==='local'&&
    v.source.path===join(dir,'plugins',name)&&v.marketplaceName===market&&v.installPolicy==='INSTALLED_BY_DEFAULT'&&v.authPolicy==='ON_INSTALL'
  if(matching.length)assert(valid(matching[0]),'Check policy, existing plugin version and installation source')
  else {
    let registered=false
    try{
      if(!prior.length){
        const result=cli('marketplace','add',dir)
        assert(result.marketplaceName===market&&result.installedRoot===dir,'Could not verify local catalog')
        registered=result.alreadyAdded===false
      }
      verifyPackage(dir,origin,edge)
      const added=cli('add',id)
      assert(added.pluginId===id&&added.version===version,'Codex did not accept the requested package')
      const after=list()
      assert(after.length===1&&after[0].pluginId===id&&valid(after[0]),'Check the Codex installation result')
    }catch(error){
      if(registered){
        try{
          const now=cli('marketplace','list').marketplaces.filter(m=>m.name===market)
          if(now.length===1&&now[0].root===dir&&list().length===0)cli('marketplace','remove',market)
        }catch{}
      }
      throw error
    }
  }
  return {installed:true,changed:!matching.length,plugin:name,version,url:launch.launch,authorization:'verify-in-chatgpt'}
}
if(import.meta.main){
  const [command,...args]=process.argv.slice(2)
  try{
    assert(['create','verify','connect'].includes(command),'Use create, verify or connect')
    const names=command==='create'?['project','site','account','company','origin','edge','sites','output']:['folder','origin','edge']
    const options=Object.fromEntries(names.map(name=>[name,{type:'string'}]))
    const input=parseArgs({args,options,strict:true,allowPositionals:false}).values
    for(const name of names){
      if(command==='create'&&name==='origin'&&input.origin===undefined)continue
      assert(input[name],'Missing --'+name)
    }
    if(command==='create')console.log(JSON.stringify(launchWorkspace(input)))
    else if(command==='verify'){
      const {launch}=verifyPackage(input.folder,input.origin,input.edge)
      console.log(JSON.stringify({version:launch.version,workspace:launch.workspace,verified:true}))
    }else console.log(JSON.stringify(connectCodex(input)))
  }catch(e){
    console.error(e instanceof assert.AssertionError?e.message.split('\n')[0]:'Check the approved configuration, clean directories, package and Codex availability.')
    process.exitCode=1
  }
}
