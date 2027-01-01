// Make a platform-specific starter without distributing model weights.
import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync,statSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pack} from './archive.mjs'
import {targets,starterName} from './platforms.mjs'
import {profile} from '../../engine/runtime/x/catalog.mjs'
import {fileSha256} from '../file-digest.mjs'
import {verifiedFiles} from '../../engine/verify.mjs'

const [server,node,out,...extra]=process.argv.slice(2).map(p=>resolve(p))
const pin=process.env.BOS_RELEASE_PIN
assert.ok(!extra.length&&out&&pin,'Set BOS_RELEASE_PIN. Pass verified server, original Node archives and new output directory.')
const {status:{release},names}=verifiedFiles(pin,server)
process.umask(0o077)
mkdirSync(out,{mode:0o700})
const packages=[]
for(const {host,model} of targets){
  const tmp=mkdtempSync(join(out,'.pack-'))
  try{
    const name=starterName(host,model),kit=join(tmp,name)
    const env={PATH:'/usr/bin:/bin',BOS_RELEASE_PIN:pin,BOS_OWNER_STARTER:host,BOS_OWNER_EDITION:model,COPYFILE_DISABLE:'1',COPY_EXTENDED_ATTRIBUTES_DISABLE:'1'}
    const info=JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'assemble.mjs'),server,node,'-',kit],{env,encoding:'utf8'}))
    assert.deepEqual(info.targets,[host])
    assert.equal(info.version,release)
    assert.equal(info.profile,profile(model).id)
    assert.equal(JSON.parse(readFileSync(join(kit,'AI/ORIGINS.json'),'utf8'))[0].sha,profile(model).sha)
    assert.equal(verifiedFiles(pin,join(kit,'Server')).status.release,release)
    const file=name+'.tar.gz',archive=join(out,file)
    assert.ok(!existsSync(archive))
    pack(kit,archive)
    const listing=execFileSync('/usr/bin/tar',['-tzf',archive],{env,encoding:'utf8'}).trim().split('\n')
    const expected=[...names.map(f=>'Server/'+f),'AI/ORIGINS.json','Open bOS.command','README.md','start.mjs',
      ...['node','NOTICE','LICENSE'].map(f=>'Runtimes/'+host+'/'+f)]
    assert.deepEqual(listing.filter(p=>!p.endsWith('/')).sort(),expected.map(f=>name+'/'+f).sort())
    assert.ok(listing.every(p=>p.startsWith(name+'/')&&!p.includes('/../')&&!/\.(gguf|key|pem|sqlite|log)$/i.test(p)))
    assert.equal(listing.filter(p=>p.endsWith('/node')).length,1)
    assert.equal(listing.filter(p=>p.endsWith('/Open bOS.command')).length,1)
    packages.push({host,model,file,bytes:statSync(archive).size,sha:fileSha256(archive),launcher:info.launcher})
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
const result={pin,release,packages,kitFormat:'portable-v1'}
writeFileSync(join(out,'starters.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify(result))
