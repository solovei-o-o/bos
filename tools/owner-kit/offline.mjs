// Make an isolated, transferable office. Use the reviewed sources and the
// public release directory only. Never copy a home directory or running DB.
import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {writeFileSync,readFileSync,existsSync,mkdirSync,renameSync,mkdtempSync,rmSync,lstatSync,copyFileSync,constants} from 'node:fs'
import {resolve,dirname,join,basename} from 'node:path'
import {verifiedFiles,supported} from '../../engine/verify.mjs'
import {pack as makeArchive} from './archive.mjs'
import {fileSha256} from '../file-digest.mjs'
import {tree} from '../verify-kit.mjs'

const [pack,nodes,assets,licenses,output,history,...rest]=process.argv.slice(2).map(p=>resolve(p))
const pin=process.env.BOS_RELEASE_PIN
assert.ok(!rest.length&&output&&/^[a-f0-9]{64}$/.test(pin)&&supported(process.versions.node),
  'Set BOS_RELEASE_PIN. Pass a signed release, Node archives, AI cache, notices, new output, optional reviewed public bundle.')
assert.ok(!existsSync(output)&&!process.env.BOS_OWNER_STARTER)
const here=import.meta.dirname,repo=resolve(here,'../..')
const version=JSON.parse(readFileSync(join(repo,'engine/package.json'))).version
assert.match(version,/^\d+\.\d+\.\d+$/)
const server=join(pack,'Workspace-bOS-'+version)
assert.equal(verifiedFiles(pin,server).status.release,version)
process.umask(0o077)
const env={PATH:'/usr/bin:/bin:/usr/sbin:/sbin',HOME:'/var/empty',BOS_RELEASE_PIN:pin,COPYFILE_DISABLE:'1',COPY_EXTENDED_ATTRIBUTES_DISABLE:'1',
  GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0'}
const call=(app,argv,cwd=repo)=>execFileSync(app,argv,{env,cwd,timeout:600000,encoding:'utf8',maxBuffer:16777216}).trim()
const node=(...argv)=>call(process.execPath,argv)
const git=(cwd,...argv)=>call('git',['-c','core.hooksPath=/dev/null',...argv],cwd)
const copy=(from,to)=>{
  const stat=lstatSync(from)
  assert.ok(stat.isFile()&&stat.nlink===1)
  mkdirSync(dirname(to),{recursive:true})
  copyFileSync(from,to,constants.COPYFILE_EXCL|constants.COPYFILE_FICLONE)
}
const put=(to,s)=>writeFileSync(to,s,{flag:'wx'})
const tmp=mkdtempSync(join(dirname(output),'.bos-dist-'))
const release=join(tmp,'release'),root=join(release,'bOS-X'),office=join(root,'Company'),dev=join(root,'Developer')
try{
  const source=join(tmp,'snapshot')
  node('tools/public.mjs',source)
  mkdirSync(dev,{recursive:true})
  const bundle=join(dev,'bOS.bundle')
  if(history){
    assert.ok(process.env.BOS_PUBLIC_BUNDLE_SHA256&&fileSha256(history)===process.env.BOS_PUBLIC_BUNDLE_SHA256,'Approve the clean public history independently')
    copy(history,bundle)
    assert.equal(fileSha256(bundle),process.env.BOS_PUBLIC_BUNDLE_SHA256)
    const refs=git(tmp,'bundle','list-heads',bundle).split('\n').map(s=>s.split(' ')[1])
    const expected=['refs/heads/main','refs/heads/release/X']
    // Older explicitly pinned bundles may have no HEAD. When present it
    // must resolve to one of the reviewed branches, never a third history.
    if(refs.includes('HEAD')){
      const ids=git(tmp,'bundle','list-heads',bundle).split('\n').map(line=>line.split(' '))
      const ref=name=>ids.find(([,key])=>key===name)?.[0]
      assert.ok(expected.some(branch=>ref(branch)===ref('HEAD')))
      expected.unshift('HEAD')
    }
    assert.deepEqual(refs.sort(),expected)
  }else{
    git(source,'branch','release/X','main')
    assert.equal(git(source,'symbolic-ref','HEAD'),'refs/heads/main')
    git(source,'bundle','create',bundle,'refs/heads/release/X','refs/heads/main','HEAD')
  }
  const clean=join(tmp,'developer')
  git(tmp,'clone','-q','--bare',bundle,clean)
  git(clean,'fsck','--strict')
  const commit=git(clean,'rev-parse','refs/heads/release/X')
  if(!history)assert.equal(git(clean,'rev-parse','HEAD'),commit)
  assert.equal(git(clean,'rev-parse',commit+':'),git(source,'rev-parse','main:'),'Public bundle and export disagree')
  console.log('Clean sources verified.')
  const notices=JSON.parse(readFileSync(join(here,'notices.json')))
  for(const [name,sha] of Object.entries(notices)){
    const input=join(licenses,name)
    assert.equal(fileSha256(input),sha,name)
  }
  const assembled=JSON.parse(node(join(here,'assemble.mjs'),server,nodes,assets,office))
  assert.equal(assembled.version,version)
  assert.equal(assembled.targets.length,3)
  for(const [name,sha] of Object.entries(notices)){
    const dest=join(office,'Notices',name)
    copy(join(licenses,name),dest)
    assert.equal(fileSha256(dest),sha)
  }
  put(join(office,'release-key.sha256'),pin+'\n')
  for(const name of ['LICENSE','NOTICE'])copy(join(repo,name),join(root,name))
  copy(join(here,'START.html'),join(root,'START.html'))
  for(const path of ['public/logo.svg','install/public/office-x.webp','launch/assets/manrope-license.txt',
    'launch/assets/manrope-latin-wght-normal.woff2','launch/assets/manrope-cyrillic-wght-normal.woff2']){
    copy(join(repo,'site',path),join(root,'Website',basename(path)))
  }
  const kits=join(root,'Agents'),index=JSON.parse(readFileSync(join(pack,'agents.json')))
  const names=['codex','openclaw','hermes','qwencode']
  mkdirSync(kits)
  const rows=[]
  for(const agent of names){
    const base='bOS-'+version+'-'+agent,file=base+'.tar.gz'
    const checked=verifiedFiles(pin,join(pack,base))
    assert.equal(checked.status.release,version)
    const listed=index.files.find(entry=>entry.agent===agent)
    assert.equal(listed.file,file)
    const archive=join(kits,file)
    copy(join(pack,file),archive)
    assert.equal(fileSha256(archive),listed.sha256)
    assert.equal(lstatSync(archive).size,listed.bytes)
    const inventory=call('tar',['-tzf',archive]).split('\n')
    assert.ok(inventory.every(name=>name.startsWith(base+'/')&&!name.includes('/../')))
    assert.deepEqual(inventory.filter(name=>!name.endsWith('/')).sort(),checked.names.map(name=>base+'/'+name).sort())
    for(const name of checked.names){
      const data=execFileSync('tar',['-xOzf',archive,base+'/'+name],{cwd:tmp,env,maxBuffer:64*1024*1024})
      assert.ok(checked.read(name).equals(data),name)
    }
    put(join(kits,agent+'.md'),checked.read('START.md'))
    rows.push({agent,title:({codex:'Codex',openclaw:'OpenClaw',hermes:'Hermes Agent',qwencode:'Qwen Code'})[agent],file,bytes:listed.bytes,sha256:listed.sha256})
  }
  put(join(kits,'agents.json'),JSON.stringify({version,files:rows},null,2)+'\n')
  put(join(kits,'agents.sha256'),rows.map(a=>a.sha256+'  '+a.file+'\n').join(''))
  const metadata={channel:'local',version,commit,server:{file:'Company/Server/launch.mjs',pin},macOS:{path:'Company/Open bOS.command',notarized:false},
    website:'START.html',profile:assembled.profile,platforms:assembled.targets}
  put(join(root,'BUILD.json'),JSON.stringify(metadata,null,2)+'\n')
  const sums=tree(root).map(([name])=>fileSha256(join(root,name))+'  '+name+'\n').join('')
  put(join(root,'SHA256SUMS'),sums)
  const sha=fileSha256(join(root,'SHA256SUMS'))
  const archive=join(release,'bOS-'+version+'-local.tar.gz')
  console.log('Signed server, four agent kits and offline model verified. Building portable archive.')
  makeArchive(root,archive)
  const proof=join(release,'OFFLINE-PROOF.json')
  const deliveryPin=node('tools/attest.mjs',root,archive,proof,sha)
  assert.match(deliveryPin,/^[a-f0-9]{64}$/)
  put(join(release,'OFFLINE-PIN.txt'),deliveryPin+'\n')
  for(const f of ['tools/verify-kit.mjs','engine/verify.mjs'])copy(join(repo,f),join(release,f))
  const list=[basename(archive),'OFFLINE-PROOF.json','OFFLINE-PIN.txt','engine/verify.mjs','tools/verify-kit.mjs']
  put(join(release,'SHA256SUMS'),list.map(name=>fileSha256(join(release,name))+'  '+name+'\n').join(''))
  assert.ok(!existsSync(output))
  renameSync(release,output)
  console.log(JSON.stringify({version,commit,deliveryPin,archive:basename(archive),hashes:fileSha256(join(output,'SHA256SUMS'))}))
}finally{rmSync(tmp,{recursive:true,force:true})}
