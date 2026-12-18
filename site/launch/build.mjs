// Create a new static release from an approved local build and the public
// source export. Never copy an entire local handoff, Git directory or profile.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,lstatSync,mkdirSync,writeFileSync,realpathSync,mkdtempSync,readdirSync,rmSync,renameSync} from 'node:fs'
import {isAbsolute,resolve,dirname,join,basename} from 'node:path'
import {strict as assert} from 'node:assert'
import {issue} from '../../tools/catalog.mjs'
import {render} from './render.mjs'
import {exportBooks} from '../guide/build.mjs'
process.umask(0o077)
const repo=realpathSync(resolve(import.meta.dirname,'../..'))
const [input,proof,source,approved,origin,out,...args]=process.argv.slice(2)
assert(input&&source&&out&&origin&&!args.length&&isAbsolute(out)&&!existsSync(out),
  'node site/launch/build.mjs DELIVERY SUMS_SHA256 PUBLIC_BUNDLE BUNDLE_SHA256 https://example.org /new/public')
const delivery=realpathSync(input),parent=realpathSync(dirname(out))
assert(out===join(parent,basename(out))&&parent!==repo&&!parent.startsWith(repo+'/')&&!out.startsWith(delivery+'/'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes=(p,limit=25*1024*1024)=>{
  const f=lstatSync(p)
  assert.equal(realpathSync(p),p)
  assert(f.isFile()&&f.nlink===1&&f.size<=limit,basename(p))
  return readFileSync(p)
}
const git=(dir,...params)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...params],{
  cwd:dir,encoding:'utf8',maxBuffer:32*1024*1024,env:{HOME:'/var/empty',PATH:'/usr/bin:/bin',GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0'}}).trim()
const manifest=bytes(join(delivery,'SHA256SUMS'))
assert.equal(sha(manifest),proof)
const sums=new Map(manifest.toString().trim().split('\n').map(line=>{
  assert(/^[a-f0-9]{64}  [^/]/.test(line))
  return [line.slice(66),line.slice(0,64)]
}))
const inputBytes=(name,limit)=>{
  const p=join(delivery,name)
  assert(p.startsWith(delivery+'/'))
  const content=bytes(p,limit)
  assert.equal(sha(content),sums.get(name),name)
  return content
}
const b=JSON.parse(inputBytes('BUILD.json'))
assert.equal(git(repo,'status','--porcelain'),'','Commit changes before building a release')
assert.equal(git(repo,'rev-parse','HEAD'),b.commit)
assert(b.version==='7.7.7'&&b.channel==='local'&&b.macOS.notarized===false&&b.macOS.signature==='ad hoc')
const build=Number(b.macOS.build)
assert(Number.isSafeInteger(build)&&build>=7777)
const tmp=mkdtempSync(join(parent,'.bos-public-'))
try{
  const web=join(tmp,'web'),dl=join(web,'download')
  const write=(name,data)=>{
    const p=join(dl,name)
    assert(p.startsWith(dl+'/')&&data.length<=25*1024*1024)
    mkdirSync(dirname(p),{recursive:true})
    writeFileSync(p,data,{flag:'wx'})
    return {file:name,bytes:data.length,sha256:sha(data)}
  }
  const publicBundle=bytes(resolve(source))
  assert.equal(sha(publicBundle),approved)
  const bundle=write('bOS-7.7.7-source.bundle',publicBundle)
  const bundlePath=join(dl,bundle.file)
  assert.match(git(tmp,'bundle','list-heads',bundlePath),/^[a-f0-9]{40} refs\/heads\/main$/)
  git(tmp,'clone','-q','--bare',bundlePath,'review')
  const fork=join(tmp,'review')
  git(fork,'fsck','--full','--strict')
  assert.equal(git(fork,'rev-parse','main^{tree}'),git(repo,'rev-parse','HEAD^{tree}'))
  const internal=new Set(git(repo,'rev-list','--all').split('\n'))
  const publicCommits=git(fork,'rev-list','--all').split('\n')
  assert(!publicCommits.some(oid=>internal.has(oid)),'Public bundle includes private history')
  assert.equal(publicCommits.length,1,'Use the independent export from tools/public.mjs')
  const server='Workspace-bOS-7.7.7-server.tar.gz'
  const company=name=>write(name,inputBytes('Company/'+name))
  const downloads={
    server:{...company(server),fingerprint:b.server.pin},pin:company('release-key.sha256'),
    agent:company('DEPLOY-WITH-AGENT.md'),onboarding:write('INSTALL-WITH-CHATGPT.md',inputBytes('INSTALL-WITH-CHATGPT.md')),source:bundle
  }
  assert.equal(downloads.server.sha256,b.server.sha256)
  assert.equal(inputBytes('Company/release-key.sha256').toString().trim(),b.server.pin)
  for(const name of ['check-receipt.mjs','connectors.md','cooperation.md','finance.md','playback.md','traffic.md'])company('instructions/'+name)
  write('server.sha256',Buffer.from(b.server.sha256+'  '+server+'\n'))
  const image=inputBytes(b.macOS.path,256*1024*1024)
  assert(b.macOS.path.startsWith('Website/downloads/')&&b.macOS.path.endsWith('.dmg'))
  assert.equal(sha(image),b.macOS.sha256)
  assert.equal(image.length,b.macOS.bytes)
  const parts=[],step=22500000
  for(let at=0;at<image.length;at+=step){
    const {file,bytes}=write('bos-'+build+'-'+parts.length+'.bin',image.subarray(at,at+step))
    parts.push({file,bytes})
  }
  const mac={build,distribution:'preview',open:'bosworkspace://open',notarized:false,parts,bytes:image.length,
    sha256:sha(image),file:'Workspace-bOS-'+b.version+'-'+build+'-macOS-arm64.dmg'}
  write('manifest.json',Buffer.from(JSON.stringify({release:b.version,edition:'bos',downloads,mac},null,2)+'\n'))
  exportBooks(dl)
  const sumsText=readdirSync(dl,{recursive:true}).sort().filter(n=>lstatSync(join(dl,n)).isFile()).map(n=>sha(bytes(join(dl,n)))+'  '+n+'\n').join('')
  write('SHA256SUMS.txt',Buffer.from(sumsText))
  const result=issue(dl)
  await render(web,result.pin,origin)
  assert(!existsSync(out))
  renameSync(web,out)
  console.log(JSON.stringify({...result,build,mac:mac.sha256,source:bundle.sha256,tree:git(fork,'rev-parse','main^{tree}')}))
}finally{rmSync(tmp,{recursive:true,force:true})}
