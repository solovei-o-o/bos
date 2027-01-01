// Release-gate and operator smoke check. Reads only public pages and signed artifacts.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {collectionName,makeCollection} from '../site/cloud/collection.mjs'
import {collection} from '../engine/package-files.mjs'
import {servicePackages,selectable,pairs,appPackages,foundations,packagePresets} from '../app/lib/package-catalog.ts'
import {products} from '../app/lib/product-suite.ts'
import {workflowCatalog} from '../app/lib/product-flows.ts'
import {languages} from '../app/lib/journey.ts'
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {installed,base,validateChannel,digest,layout,root,fetchBounded} from '../engine/runtime/care/channel.mjs'
import {diskFor,gpuQuery,models} from '../engine/runtime/x/catalog.mjs'
import {planTypes} from '../site/install/logic.mjs'
import {version} from '../site/cloud/kits.mjs'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const config=path=>JSON.parse(read(path))
const agree=(v,key)=>assert.equal(v,installed,'Version mismatch in '+key)
agree(workspaceVersion,'web')
agree(version,'portal')
for(const part of ['app','site','engine']){
  agree(config(part+'/package.json').version,part)
  const lock=config(part+'/package-lock.json')
  agree(lock.version,part+' lock')
  agree(lock.packages[''].version,part+' lock root')
}
for(const file of ['engine/compose.yaml','tools/owner-kit/START.html','macOS/frontier-mcp.mjs','README.md','docs/PRODUCT-REVIEW-X.md','site/cloud/prepare.mjs']){
  assert(read(file).includes(installed),file)
}
// Translations, public previews and signed web-office steps must correspond.
const structure=lang=>workflowCatalog(lang).map(f=>[f.id,f.product,f.steps.map(s=>s.app)])
const templates=structure('uk')
assert.equal(templates.length,30)
assert.deepEqual(new Set(templates.flatMap(([, ,apps])=>apps)),new Set(appPackages.map(([key])=>key)),
 'Every installable office and foundation application must participate in an actual workflow')
assert.equal(new Set(templates.map(([id])=>id)).size,templates.length)
assert.deepEqual(new Set(templates.map(t=>t[1])),new Set(products))
for(const lang of languages)assert.deepEqual(structure(lang),templates,'Workflow order in '+lang)
const {rows}=collection()
const guide=read('engine/instructions/packages.md')
assert(guide.includes(collectionName))
assert.equal(appPackages.length,foundations.length+selectable.length)
assert.equal(rows.length,selectable.length+servicePackages.length+templates.length+products.length+Object.keys(packagePresets()).length)
assert.equal(new Set(rows.map(r=>r[0])).size,rows.length)
for(const {paid,open} of pairs){
  assert(!paid.source&&open.license&&open.source.startsWith('https://'))
  for(const provider of [paid,open])assert(guide.includes(provider.docs)&&provider.docs.startsWith('https://'),provider.id)
}
console.log(rows.length,'package files including',selectable.length,'optional apps and',servicePackages.length,'external adapters')
const script=read('site/install/api/launch.sh')
for(const [id,m] of Object.entries(models)){
  const q=gpuQuery(id)
  assert.equal(q.allocated_storage,diskFor(id))
  assert.equal(q.disk_space.gte,q.allocated_storage)
  assert.equal(q.gpu_ram.gte,1000*m.vram)
  assert.equal(planTypes[id].ram,m.ram)
  assert(script.includes(id+') need='+m.ram+' '))
}
assert(planTypes['35b'].selfOnly&&planTypes.web.ram===planTypes.vast.ram)
assert(script.includes('BOS_UPDATE_CHECK=1')&&script.includes('@@UPDATER@@'))
console.log('bOS X',installed,'· source, installer, server and agent versions aligned')
if(process.argv[2]==='--live'){
  const origin=new URL(base).origin
  const get=async path=>{
    const res=await fetch(origin+path,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)})
    assert.equal(res.status,200,path)
    return res.text()
  }
  const channel=validateChannel(JSON.parse(await get('/install/x/stable.json')))
  agree(channel.version,'stable')
  assert.equal(channel.schema,layout(root))
  const api=JSON.parse(await get('/install/x/version.json'))
  agree(api.version,'installer')
  assert.match(api.release,/^[a-f0-9]{64}$/)
  assert.equal(digest(await fetchBounded('bin/'+api.release+'.sh',1024*1024)),api.release)
  for(const lang of ['','en/','ru/','he/']){
    const home=await get('/'+lang)
    const install=await get('/'+lang+'install/')
    assert(home.includes('bOS X · '+installed)&&home.includes('/cloud/office-x.webp'))
    assert(home.includes('id="workflows"')&&home.includes('data-process-link'))
    for(const name of products){
      assert.equal(home.split('data-process="'+name+'"').length,2)
      assert(home.includes('#apps/'+(lang?lang.slice(0,-1):'uk')+'/add/'+name))
    }
    for(const [id] of templates)assert.equal(home.split('data-walk="'+id+'"').length,2)
    for(const html of [home,install]){
      assert(html.includes('data-open-catalog')&&html.includes('data-collection')&&html.includes(collectionName))
    }
    assert((await get('/'+lang+'guide/packages/')).includes(collectionName))
    assert.equal(install.split('data-continue').length-1,15)
    assert((await get('/'+lang+'guide/care/')).includes('bos-x-update'))
  }
  const library=makeCollection()
  const archive='/cloud/files/'+collectionName
  assert.equal(digest(await fetchBounded(archive,library.byteLength,60000)),digest(library))
  assert((await get('/cloud/files/SHA256SUMS.txt')).includes(digest(library)+'  '+collectionName+'\n'))
  const pkg=await fetchBounded('bin/'+channel.sha256+'.tar.gz',channel.bytes,120000)
  assert.equal(digest(pkg),channel.sha256)
  assert.equal(digest(await fetchBounded('/cloud/files/Workspace-bOS-'+installed+'-server.tar.gz',channel.bytes,120000)),channel.sha256)
  assert.equal((await get('/cloud/files/release-key.sha256')).trim(),channel.releasePin)
  console.log('bOS X',installed,'· public routes and signed distribution verified',channel.sha256)
}else assert(!process.argv[2],'Usage: node tools/check-x.mjs [--live]')
