// Local-only delivery. Never publish the target directory as a website.
import {fileSha256 as digest} from './file-digest.mjs'
import {cpSync,copyFileSync,readFileSync,writeFileSync,existsSync,mkdirSync,readdirSync,realpathSync,
  lstatSync,mkdtempSync,rmSync,renameSync,symlinkSync,readlinkSync} from 'node:fs'
import {isAbsolute,dirname,resolve,join,basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'
import {tmpdir} from 'node:os'
import {inspect} from '../engine/verify.mjs'
import {sceneBytes} from '../site/prepare.mjs'
import {download,version,publicPaths} from '../site/src/worker.mjs'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'

process.umask(0o077)
const repo=realpathSync(resolve(import.meta.dirname,'..'))
const engine=join(repo,'engine'), server=join(engine,'node_modules/release')
const read=path=>readFileSync(path,'utf8')
const exec=(name,args,cwd=repo,show=false)=>execFileSync(name,args,{cwd,encoding:'utf8',
  env:{...process.env,COPYFILE_DISABLE:'1'},stdio:show?'inherit':['ignore','pipe','inherit']})?.trim()
const call=(name,...args)=>exec(name,args,repo,true)
const git=(...args)=>exec('git',args)
const folder=p=>{mkdirSync(p,{mode:0o700});return p}
const write=(path,data)=>writeFileSync(path,data,{flag:'wx'})
const record=(path,data)=>write(path,JSON.stringify(data,null,2)+'\n')
const fileTree=base=>{
  const files=[]
  for(const path of readdirSync(base,{recursive:true}).sort()){
    const full=join(base,path),s=lstatSync(full)
    assert.ok(!s.isSymbolicLink()&&!/[\x00-\x1f]/.test(path),'Unexpected release path')
    if(s.isDirectory())continue
    assert.ok(s.isFile()&&s.nlink===1)
    files.push(digest(full)+'  '+path)
  }
  return files
}
// Check links at the boundary of each handoff, even when the parent delivery is absent.
const guideLinks=(base,relative)=>{
  const path=join(base,relative)
  for(const [,url] of read(path).matchAll(/\]\(([^)\s]+)\)/g)){
    if(/^(?:https?:|#)/.test(url))continue
    const file=resolve(dirname(path),decodeURIComponent(url.split('#')[0]))
    assert.ok(file.startsWith(base+'/')&&existsSync(file)&&lstatSync(file).isFile(),relative+' points outside its handoff or to a missing file: '+url)
  }
}
const sums=base=>{
  const files=fileTree(base)
  write(join(base,'SHA256SUMS'),files.join('\n')+'\n')
  exec('/usr/bin/shasum',['-a','256','-c','SHA256SUMS'],base)
  console.log(basename(base),files.length,'files checked',digest(join(base,'SHA256SUMS')))
}
const ensureClean=()=>{
  assert.equal(git('status','--porcelain=v1','--untracked-files=all'),'','Commit the reviewed product before packaging')
  return git('rev-parse','HEAD')
}
const [target,...flags]=process.argv.slice(2)
assert.ok(target&&isAbsolute(target)&&!existsSync(target)&&!flags.length,'node tools/release.mjs /absolute/new-directory')
const parent=realpathSync(dirname(target))
assert.equal(join(parent,basename(target)),target)
assert.ok(parent!==repo&&!parent.startsWith(repo+'/')&&git('rev-parse','--show-toplevel')===repo)
assert.equal(process.arch,'arm64')
assert.equal(process.platform,'darwin')
assert.equal(process.versions.node,'24.24.0')
exec('bash',['tools/node-mac.sh','--verify',process.execPath])
assert.equal(workspaceVersion,JSON.parse(read(join(engine,'package.json'))).version)
assert.equal(git('branch','--show-current'),'main')
const sha=ensureClean()
const name='Workspace-bOS-'+workspaceVersion
const app='Workspace bOS.app'
const scratch=mkdtempSync(join(tmpdir(),'bos-package-'))
const delivery=mkdtempSync(join(parent,'.bos-build-'))
console.log('Local build',sha)
try{
  exec(process.execPath,['build.mjs'],engine,true)
  exec(process.execPath,['pack.mjs','--built'],engine,true)
  exec('bash',['build-mac.sh','release'],engine,true)
  exec('bash',['build-showcase.sh','release'],engine,true)
  const company=folder(join(delivery,'Company')),site=folder(join(delivery,'Website'))
  const developer=folder(join(delivery,'Developer'))
  const mac=folder(join(delivery,'Mac'))
  const source=join(engine,'node_modules/mac-release',app)
  const stage=folder(join(scratch,'volume')),mount=folder(join(scratch,'mount'))
  const disk=join(folder(join(site,'downloads')),basename(download))
  const signed=where=>exec('/usr/bin/codesign',['--verify','--deep','--strict',where])
  signed(source)
  const rehearsal='bOS Demo.app'
  const sample=join(engine,'node_modules/showcase-release',rehearsal)
  const offline=join(mac,rehearsal)
  signed(sample)
  const demoInfo=join(sample,'Contents/Info.plist')
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw',demoInfo]),version)
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw',demoInfo]),'app.workspace.bos.demo.release')
  exec('/usr/bin/ditto',['--norsrc',sample,offline])
  signed(offline)
  assert.deepEqual(fileTree(offline),fileTree(sample))
  const contents=fileTree(source)
  const plist=join(source,'Contents/Info.plist')
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw',plist]),version)
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw',plist]),'app.workspace.bos.standalone')
  const build=exec('/usr/bin/plutil',['-extract','CFBundleVersion','raw',plist])
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleVersion','raw',demoInfo]),build)
  assert.equal(exec('/usr/bin/plutil',['-extract','CFBundleURLTypes.1.CFBundleURLSchemes.0','raw',plist]),'bosworkspace')
  function profileReadable(path){
    for(const part of ['',...readdirSync(path,{recursive:true})]){
      const item=lstatSync(join(path,part)),bits=item.mode&0o777
      assert.equal(bits&0o022,0,'Writable by other users: '+part)
      assert.ok((bits&4)&&(!(item.isDirectory()||bits&0o100)||(bits&1)),'Unreadable in a new Mac account: '+part)
    }
  }
  profileReadable(offline)
  profileReadable(source)
  for(const path of [mac,stage]){
    const to=join(path,app)
    exec('/usr/bin/ditto',['--norsrc',source,to])
    signed(to)
    assert.deepEqual(fileTree(to),contents)
  }
  symlinkSync('/Applications',join(stage,'Applications'))
  call('/usr/bin/hdiutil','create','-volname','Workspace bOS','-srcfolder',stage,'-format','UDZO','-fs','HFS+',disk)
  call('/usr/bin/hdiutil','verify',disk)
  call('/usr/bin/hdiutil','attach','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,disk)
  try{
    const installed=join(mount,app)
    assert.equal(readlinkSync(join(mount,'Applications')),'/Applications')
    signed(installed)
    assert.deepEqual(fileTree(installed),contents)
  }finally{call('/usr/bin/hdiutil','detach',mount)}


  const metadata={version,channel:'local',mac:{href:download.slice(1),sha256:digest(disk),bytes:lstatSync(disk).size}}
  folder(join(site,'images'))
  for(const key of publicPaths){
    if(key==='/'||key==='/release.js')continue
    if(key==='/spatial.js'){
      write(join(site,key),await sceneBytes())
      continue
    }
    const from=join('site/public',key)
    git('ls-files','--error-unmatch','--',from)
    copyFileSync(join(repo,from),join(site,key))
  }
  exec(process.execPath,['rehearsal/build.mjs','--self-hosted'],join(repo,'site'),true)
  cpSync(join(repo,'site/public/demo'),join(site,'demo'),{recursive:true})
  record(join(site,'local-release.json'),metadata)
  write(join(site,'release.js'),'window.bosLocal='+JSON.stringify(metadata)+'\n')
  const pack=name+'-server.tar.gz'
  const pin=read(join(server,'release-key.sha256')).trim()
  const agents=JSON.parse(read(join(server,'agents.json')))
  assert.equal(agents.version,workspaceVersion)
  assert.deepEqual(agents.files.map(x=>x.agent).sort(),['codex','hermes','openclaw','qwencode'])
  for(const entry of agents.files){
    assert.equal(entry.file,'bOS-'+workspaceVersion+'-'+entry.agent+'.tar.gz')
    assert.equal(digest(join(server,entry.file)),entry.sha256)
    assert.equal(lstatSync(join(server,entry.file)).size,entry.bytes)
  }
  for(const f of [pack,'server.sha256','release-key.sha256','agents.json','agents.sha256',...agents.files.map(x=>x.file)])
    copyFileSync(join(server,f),join(company,f))
  assert.equal(read(join(company,'server.sha256')).trim(),digest(join(company,pack))+'  '+pack)
  exec('/usr/bin/tar',['-xzf',join(company,pack),'-C',scratch])
  const extracted=join(scratch,name)
  const proof=inspect(pin,extracted)
  assert.ok(proof.verifiedPin)
  for(const root of [delivery,company]){
    copyFileSync(join(extracted,'DEPLOY-WITH-AGENT.md'),join(root,'DEPLOY-WITH-AGENT.md'))
    folder(join(root,'instructions'))
    for(const file of readdirSync(join(extracted,'instructions'))){
      copyFileSync(join(extracted,'instructions',file),join(root,'instructions',file))
    }
    guideLinks(root,'DEPLOY-WITH-AGENT.md')
    for(const file of readdirSync(join(root,'instructions'))){
      if(file.endsWith('.md'))guideLinks(root,'instructions/'+file)
    }
  }
  sums(company)
  copyFileSync(join(extracted,'README.md'),join(delivery,'README.md'))
  copyFileSync(join(repo,'INSTALL-WITH-CHATGPT.md'),join(delivery,'INSTALL-WITH-CHATGPT.md'))
  const guides=folder(join(delivery,'docs'))
  const included=['INFINITY.md','MANAGED.md','DEVELOPMENT.md','AGENT-DEVELOPMENT.md']
  for(const name of included)copyFileSync(join(repo,'docs',name),join(guides,name))
  for(const name of included)guideLinks(delivery,'docs/'+name)
  guideLinks(delivery,'README.md')
  guideLinks(delivery,'INSTALL-WITH-CHATGPT.md')
  const bundle=join(developer,'bOS.bundle')
  git('bundle','create',bundle,'refs/heads/main','HEAD')
  git('bundle','verify',bundle)
  const kit=join(developer,'bOS-'+workspaceVersion+'-source.tar.gz')
  git('archive','--format=tar.gz','--prefix=bOS-'+workspaceVersion+'/','--output='+kit,sha)
  copyFileSync(join(repo,'docs/DEVELOPMENT.md'),join(developer,'DEVELOPMENT.md'))
  copyFileSync(join(repo,'docs/PRODUCT.md'),join(developer,'PRODUCT.md'))
  copyFileSync(join(repo,'docs/AGENT-DEVELOPMENT.md'),join(developer,'AGENT-DEVELOPMENT.md'))
  // Toolchain is intentionally private to the developer delivery.
  const walletHome=folder(join(developer,'toolchains'))
  const upstream=join(process.env.ASTRA_TOOLS||join(repo,'.cache/toolchains'),'wallet-4.11.2/twc.tar.xz')
  const vendor=folder(join(walletHome,'wallet-4.11.2'))
  assert.equal(digest(upstream),'3aee3bb57e2ba639b67161de4eed0041669f72b43a9e2b560eb748ef61a133b9')
  copyFileSync(upstream,join(vendor,'twc.tar.xz'))
  copyFileSync(join(source,'Contents/Resources/WalletCore-LICENSE.txt'),join(vendor,'LICENSE'))
  write(join(developer,'SOURCE_COMMIT'),sha+'\n')
  for(const file of ['DEVELOPMENT.md','PRODUCT.md','AGENT-DEVELOPMENT.md'])guideLinks(developer,file)
  sums(developer)
  assert.equal(sha,ensureClean())
  record(join(delivery,'BUILD.json'),{version:workspaceVersion,channel:'local',commit:sha,node:process.versions.node,
    macOS:{version,...metadata.mac,build,path:'Website/'+metadata.mac.href,arch:'arm64',minimum:'14.0',signature:'ad hoc',notarized:false},
    demo:{path:'Mac/'+rehearsal,standalone:true,network:'loopback',data:'synthetic'},
    agents,server:{file:'Company/'+pack,sha256:digest(join(company,pack)),pin,algorithm:'ML-DSA-65'},
    developer:{source:digest(kit),history:digest(bundle)},website:'Website/index.html'})
  sums(delivery)
  assert.ok(!existsSync(target))
  renameSync(delivery,target)
  console.log('Verified',target)
  console.log(read(join(target,'BUILD.json')))
  console.log('SHA256SUMS',digest(join(target,'SHA256SUMS')))
}finally{
  if(existsSync(delivery))rmSync(delivery,{recursive:true,force:true})
  // Do not recurse through a mounted volume if detach unexpectedly failed.
  const mount=join(scratch,'mount')
  if(!existsSync(mount)||lstatSync(mount).dev===lstatSync(scratch).dev)rmSync(scratch,{recursive:true,force:true})
}
