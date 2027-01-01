import {fileSha256 as integrity} from '../tools/file-digest.mjs'
import {generateKeyPairSync,sign} from 'node:crypto'
import {readFileSync,readdirSync,existsSync,mkdirSync,rmSync,cpSync,writeFileSync,chmodSync,statSync,mkdtempSync} from 'node:fs'
import {resolve,join,basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import {inspect,inventory,fingerprint,input} from './verify.mjs'
import {guide} from './first-run/build.mjs'
import {packAgents} from './pack-agents.mjs'
import {strict as assert} from 'node:assert'
process.umask(0o077)
const offlineIndex = process.argv.indexOf('--offline-deps',2)
if(offlineIndex!==-1) assert(process.argv[offlineIndex+1] && !process.argv[offlineIndex+1].startsWith('-'),'Provide an offline dependency directory')
const offline = offlineIndex===-1?null:resolve(process.argv[offlineIndex+1])
if(offline) (await import('../tools/locked-deps.mjs')).check(offline)
process.chdir(import.meta.dirname)
const read=p=>readFileSync(p,'utf8')
const base=resolve('node_modules/release')
const build=resolve('dist')
const config=JSON.parse(read('package.json'))
const id='Workspace-bOS-'+config.version
const root=join(base,id)
const rebuild=!process.argv.includes('--built')
function exec(name,args,where=import.meta.dirname){
  execFileSync(name,args,{cwd:where,env:{...process.env,COPYFILE_DISABLE:'1'},stdio:'inherit'})
}
if(rebuild)exec(process.execPath,['build.mjs'])
for(const name of ['instructions/Packages/CATALOG.tsv','instructions/Packages/SHA256SUMS','verify.mjs','agents/frontier-mcp.mjs','agents/run.mjs','agents/local-profile.mjs','agents/model-address.mjs','agents/skills/bos-office/SKILL.md','agents/skills/bos-office/agents/openai.yaml','launch.mjs','runtime/web.json','runtime/core.mjs','web/app.css','THIRD-PARTY-NOTICES.txt','DEPLOY-WITH-AGENT.md','README.md','docker/Dockerfile','compose.yaml'])
  assert.ok(existsSync(join(build,name)),'Missing distribution file '+name)
mkdirSync(base,{recursive:true})
rmSync(root,{recursive:true,force:true})
cpSync(build,root,{recursive:true})
for(const f of ['LICENSE','NOTICE'])cpSync(join(import.meta.dirname,'..',f),join(root,f))
// Verify the runtime dependency against the lockfile, then ship only the
// necessary binaries, loader, legal information and package metadata.
const packages=mkdtempSync(join(base,'vendor-'))
const lib='better-sqlite3-multiple-ciphers'
try{
  if(offline) (await import('../tools/locked-deps.mjs')).install(offline,packages)
  else{
    for(const item of ['package.json','package-lock.json'])cpSync(item,join(packages,item))
    exec('npm',['ci','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],packages)
  }
  const source=join(packages,'node_modules',lib)
  const vendor=join(root,'node_modules',lib)
  for(const name of ['LICENSE','package.json','lib',...['darwin-arm64','darwin-x64','linux-arm64','linux-x64'].map(k=>'prebuilds/'+k+'.node')]){
    cpSync(join(source,name),join(vendor,name),{recursive:true})
    if(name.endsWith('.node'))assert.equal(integrity(join(source,name)),integrity(join('node_modules',lib,name)))
  }
}finally{rmSync(packages,{recursive:true,force:true})}
// The web interface can offer the same verified clients entirely inside the company network.
const kits=join(root,'agents','offline')
const records=()=>inventory(root)
const permitted=new Set(['runtime','web','node_modules','instructions','agents','LICENSE','NOTICE','launch.mjs','docker','LICENSES','verify.mjs','README.md','THIRD-PARTY-NOTICES.txt',
  'compose.yaml','START.html','DEPLOY-WITH-AGENT.md','package.json','package-lock.json','.dockerignore'])
const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
const der=publicKey.export({type:'spki',format:'der'})
const pin=fingerprint(der)
writeFileSync(join(root,'START.html'),guide(config.version,pin))
for(const [path] of records()){
  assert.ok(permitted.has(path.split('/')[0])&&!/(?:^|\/)(?:\.env|\.git|test|tests|\.DS_Store)|\.(?:db|pem|key|bos|log|bak|sqlite|map|sql\.gz|zip|tar|tgz)$/.test(path),path)
}
const flags=process.platform==='darwin'?['--no-xattrs','--no-acls','--no-fflags','--uid','0','--gid','0','--uname','root','--gname','root']:['--owner=0','--group=0']
function archive(folder,file,files=inventory(folder)){
  const manifest={name:config.name,version:1,release:config.version,files}
  const proof={algorithm:'ML-DSA-65',spki:der.toString('base64'),manifest,signature:sign(null,input(manifest),privateKey).toString('base64')}
  writeFileSync(join(folder,'PROOF.json'),JSON.stringify(proof)+'\n')
  const status=inspect(pin,folder)
  for(const f of [folder,...readdirSync(folder,{recursive:true}).map(s=>join(folder,s))])
    chmodSync(f,statSync(f).isDirectory()?0o755:0o644)
  exec('tar',['-czf',file,...flags,basename(folder)],base)
  const out=join(base,file)
  const row={file,sha256:integrity(out),bytes:statSync(out).size}
  console.log(file,row.bytes,status.files,status.algorithm)
  return row
}
packAgents({base,build,config,archive,kit:(agent,folder)=>cpSync(folder,join(kits,agent),{recursive:true})})
const server=archive(root,id+'-server.tar.gz')
writeFileSync(join(base,'server.sha256'),server.sha256+'  '+server.file+'\n')
writeFileSync(join(base,'release-key.sha256'),pin+'\n')
