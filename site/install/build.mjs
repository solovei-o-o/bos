// Assemble a separate route on b10s.click. The web installer and its
// server payload can ship together without changing existing offices.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync,existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve,join} from 'node:path'
import {starters,downloads} from './packages.mjs'
import {template} from './template.mjs'
import {signedChannel,publishedChannel} from './sign-channel.mjs'
import {makeUI} from './ui/build.mjs'
import {verifiedFiles} from '../../engine/verify.mjs'
import {prefix,issuer,validSHA} from './logic.mjs'

const here=import.meta.dirname
const {build}=createRequire(resolve(here,'../../app/package.json'))('esbuild')
const get=file=>readFileSync(file,'utf8').trim()
const sha=data=>createHash('sha256').update(data).digest('hex')
const scoped=path=>resolve(here,path)
const version=JSON.parse(get(scoped('../../engine/package.json'))).version
const format=object=>JSON.stringify(object,null,2)+'\n'

// The same source produces both the public wizard and an activation UI
// embedded into the signed server. A new copy edit must never publish an
// installer against a different server build of the same version.
export async function checkActivation(pkg){
  const temp=mkdtempSync(join(tmpdir(),'bos-check-activation-'))
  try{
    const generated=await makeUI(temp,'claim')
    assert.deepEqual(JSON.parse(pkg.read('runtime/x/setup-assets.json')),generated,
      'Activation inventory changed. Rebuild the signed server before publishing.')
    for(const entry of Object.keys(generated)){
      const data=pkg.read('runtime/x/setup/'+entry)
      assert.ok(readFileSync(join(temp,entry)).equals(data),
        'Activation asset '+entry+' differs from the signed server. Review the build before publishing.')
    }
  }finally{rmSync(temp,{recursive:true,force:true})}
}

export async function assemble(target,artifacts,previous,startersDir){
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert.ok(!existsSync(target),'Use a new empty output path.')
  const base='Workspace-bOS-'+version
  const pin=get(join(artifacts,'release-key.sha256'))
  assert.ok(validSHA(pin))
  const pkg=verifiedFiles(pin,join(artifacts,base))
  assert.equal(pkg.status.release,version)
  await checkActivation(pkg)
  const archive=base+'-server.tar.gz',bundle=readFileSync(join(artifacts,archive))
  const fingerprint=sha(bundle)
  assert.equal(get(join(artifacts,'server.sha256')),fingerprint+'  '+archive)
  // Compare the signed inventory in the uploaded tar to the verified folder.
  assert.ok(pkg.read('PROOF.json').equals(execFileSync('/usr/bin/tar',['-xOzf',join(artifacts,archive),base+'/PROOF.json'],{maxBuffer:2**21})))
  const compute=pkg.read('runtime/x/compute.mjs')
  assert.equal(pkg.read('runtime/x/compute.sha256').toString('utf8').trim(),sha(compute))
  const script=Buffer.from(get(scoped('api/launch.sh'))
    .replaceAll('@@RELEASE@@',version).replaceAll('@@SERVER_SHA@@',fingerprint)
    .replaceAll('@@RELEASE_PIN@@',pin).replaceAll('@@UPDATER@@',()=>get(scoped('api/update.sh'))).replaceAll('@@REQUIREMENTS@@',get(scoped('api/requirements.txt')))+'\n')
  assert.ok(!script.includes('@@'))
  execFileSync('/bin/bash',['-n'],{input:script})
  const release=sha(script)
  mkdirSync(target,{recursive:true})
  const pub=join(target,'public')
  const files={}
  mkdirSync(join(pub,'bin'),{recursive:true})
  function store(suffix,data){
    assert.ok(data.length&&data.length<=25*1024*1024,'Install asset too large')
    const file='bin/'+sha(data)+suffix
    writeFileSync(join(pub,file),data)
    files[file]={type:'application/octet-stream',immutable:true}
    return file
  }
  const packages=starters(startersDir,pin,version,store)
  const selected=packages.map(({host,model,file,bytes,sha})=>({host,model,file,bytes,sha}))
  writeFileSync(join(target,'selected.json'),format(selected))
  const source=process.env.BOS_PUBLIC_TEMPLATE==='1'?template(store):null
  Object.assign(files,await makeUI(pub,'public',release,selected,source))
  let retained
  if(previous){
    // Serve older installer pages during rollout. Copy only matching,
    // reviewed script/stylesheet assets listed in the previous receipt.
    const folder=resolve(previous,'..')
    const receipt=resolve(folder,'../receipt.json')
    if(existsSync(receipt)){
      const prior=JSON.parse(get(receipt))
      const reviewed=prior.assets
      // Only carry forward starters from normalized builds. Pre-normalization
      // desktop archives had host ownership metadata. Signed server assets
      // use separate URLs and remain available for existing installations.
      if(prior.kitFormat==='portable-v1')retained=prior.kits
      for(const [name,hash] of Object.entries(reviewed)){
        if(!/^(?:main\.js|x\.css|ui-[a-f0-9]{64}\.(?:css|js))$/.test(name))continue
        const src=join(folder,name)
        assert(lstatSync(src).isFile())
        const bytes=readFileSync(src)
        assert.equal(sha(bytes),hash)
        const immutable=name.startsWith('ui-')
        if(immutable)assert.equal(name.slice(3,67),hash)
        if(files[name])assert.equal(sha(readFileSync(join(pub,name))),hash)
        else{
          writeFileSync(join(pub,name),bytes,{flag:'wx'})
          const type=name.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8'
          files[name]={type,immutable}
        }
      }
    }
    const reusable=new Set(Object.values(retained??{}).flatMap(k=>k.parts.map(p=>p.path)))
    for(const name of readdirSync(previous)){
      const [,digest,suffix]=name.match(/^([a-f0-9]{64})(\.sh|\.mjs|\.tar\.gz|\.part|\.bundle)$/)??[]
      assert.ok(digest&&lstatSync(join(previous,name)).isFile(),'Keep only hash-addressed packages in previous/bin')
      if(suffix==='.part'&&!reusable.has('bin/'+name))continue
      const data=readFileSync(join(previous,name))
      assert.equal(sha(data),digest)
      store(suffix,data)
    }
  }
  store('.sh',script)
  store('.mjs',compute)
  store('.tar.gz',bundle)
  const reuse=process.env.BOS_REUSE_STABLE==='1'
  if(reuse||process.env.BOS_CHANNEL_SIGNING_FILE){
    const inputs=[bundle,join(artifacts,base),version,pin]
    const channel=reuse?publishedChannel(previous,...inputs):signedChannel(...inputs)
    writeFileSync(join(pub,'stable.json'),channel)
    files['stable.json']={type:'application/json',immutable:false}
  }
  const kits=downloads(packages,retained,pub)
  const runtime={files,release,version,kits}
  const entry="import {worker,Orders} from './worker.mjs';export {Orders};export default worker("+JSON.stringify(runtime)+")"
  await build({stdin:{contents:entry,resolveDir:here},bundle:true,format:'esm',external:['cloudflare:workers'],
    platform:'browser',charset:'utf8',outfile:join(target,'worker.mjs'),target:'es2022',legalComments:'inline'})
  const zone=new URL(issuer).host
  const config={name:'bos-x-installer',main:'./worker.mjs',compatibility_date:'2026-12-01',
    workers_dev:false,preview_urls:false,observability:{enabled:false},send_metrics:false,
    assets:{directory:'./public',binding:'ASSETS',html_handling:'none',not_found_handling:'none',run_worker_first:true},
    durable_objects:{bindings:[{name:'ORDERS',class_name:'Orders'}]},
    migrations:[{tag:'x-v1',new_sqlite_classes:['Orders']}],
    routes:[{pattern:zone+prefix+'*',zone_name:zone},{pattern:zone+prefix.slice(0,-1),zone_name:zone}]}
  writeFileSync(join(target,'wrangler.jsonc'),format(config))
  const locks=Object.fromEntries(Object.keys(files).sort().map(file=>[file,sha(readFileSync(join(pub,file)))]))
  const receipt={version,release,kits,source,kitFormat:'portable-v1',archive:fingerprint,pin,compute:sha(compute),assets:locks,worker:sha(readFileSync(join(target,'worker.mjs')))}
  writeFileSync(join(target,'receipt.json'),format(receipt))
  return receipt
}
if(import.meta.main){
  process.umask(0o077)
  const [out,signed,previous,kit]=process.argv.slice(2)
  assert.ok(out&&signed,'node site/install/build.mjs NEW_OUTPUT SIGNED_RELEASE [PREVIOUS_BIN|-] [VERIFIED_STARTERS]')
  const r=await assemble(resolve(out),resolve(signed),previous&&previous!=='-'?resolve(previous):null,kit&&resolve(kit))
  console.log('bOS X',r.version,Object.keys(r.assets).length,'assets',r.release)
}
