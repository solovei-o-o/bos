import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import {readFileSync,readdirSync,existsSync,mkdirSync,rmSync,cpSync,writeFileSync,chmodSync,statSync,mkdtempSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {inspect,inventory,fingerprint,input} from './verify.mjs'
import {strict as assert} from 'node:assert'
process.umask(0o077)
process.chdir(import.meta.dirname)
const read=p=>readFileSync(p,'utf8')
const base=resolve('node_modules/release')
const build=resolve('dist')
const config=JSON.parse(read('package.json'))
const id='Workspace-bOS-'+config.version
const root=join(base,id)
const integrity=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const rebuild=!process.argv.includes('--built')
function exec(name,args,where=import.meta.dirname){
  execFileSync(name,args,{cwd:where,env:{...process.env,COPYFILE_DISABLE:'1'},stdio:'inherit'})
}
if(rebuild)exec(process.execPath,['build.mjs'])
for(const name of ['verify.mjs','runtime/web.json','runtime/core.mjs','web/app.css','THIRD-PARTY-NOTICES.txt','DEPLOY-WITH-AGENT.md','README.md','docker/Dockerfile','compose.yaml'])
  assert.ok(existsSync(join(build,name)),'Missing distribution file '+name)
mkdirSync(base,{recursive:true})
rmSync(root,{recursive:true,force:true})
cpSync(build,root,{recursive:true})
// Verify the runtime dependency against the lockfile, then ship only the
// necessary binaries, loader, legal information and package metadata.
const packages=mkdtempSync(join(base,'vendor-'))
const lib='better-sqlite3-multiple-ciphers'
try{
  for(const item of ['package.json','package-lock.json'])cpSync(item,join(packages,item))
  exec('npm',['ci','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],packages)
  const source=join(packages,'node_modules',lib)
  const vendor=join(root,'node_modules',lib)
  for(const name of ['LICENSE','package.json','lib',...['darwin-arm64','darwin-x64','linux-arm64','linux-x64'].map(k=>'prebuilds/'+k+'.node')]){
    cpSync(join(source,name),join(vendor,name),{recursive:true})
    if(name.endsWith('.node'))assert.equal(integrity(join(source,name)),integrity(join('node_modules',lib,name)))
  }
}finally{rmSync(packages,{recursive:true,force:true})}
const records=inventory(root)
const permitted=new Set(['runtime','web','node_modules','instructions','docker','LICENSES','verify.mjs','README.md','THIRD-PARTY-NOTICES.txt',
  'compose.yaml','DEPLOY-WITH-AGENT.md','package.json','package-lock.json','.dockerignore'])
for(const [path] of records){
  assert.ok(permitted.has(path.split('/')[0])&&!/(?:^|\/)(?:\.env|\.git|test|tests|\.DS_Store)|\.(?:db|pem|key|bos|log|bak|sqlite|map|sql\.gz|zip|tar|tgz)$/.test(path),path)
}
const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
const der=publicKey.export({type:'spki',format:'der'})
const manifest={name:config.name,version:1,release:config.version,files:records}
const proof={algorithm:'ML-DSA-65',spki:der.toString('base64'),manifest,signature:sign(null,input(manifest),privateKey).toString('base64')}
writeFileSync(join(root,'PROOF.json'),JSON.stringify(proof)+'\n')
const pin=fingerprint(der)
const status=inspect(pin,root)
console.log(status)
for(const f of [root,...readdirSync(root,{recursive:true}).map(s=>join(root,s))])
  chmodSync(f,statSync(f).isDirectory()?0o755:0o644)
const file=id+'-server.tar.gz'
const flags=process.platform==='darwin'?['--no-xattrs','--no-acls','--no-fflags','--uid','0','--gid','0','--uname','root','--gname','root']:['--owner=0','--group=0']
exec('tar',['-czf',file,...flags,id],base)
writeFileSync(join(base,'server.sha256'),integrity(join(base,file))+'  '+file+'\n')
writeFileSync(join(base,'release-key.sha256'),pin+'\n')
console.log(file,statSync(join(base,file)).size)
