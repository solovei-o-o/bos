// Run with Node 24.24 or later after verifying the archive via a separate channel.
// This verifier never deploys, saves account details or reads a company office.
import {strict as assert} from 'node:assert'
import {readFileSync,lstatSync,readdirSync,realpathSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

const [mode='files',...rest]=process.argv.slice(2)
assert(!rest.length && ['files','local','live'].includes(mode),'node verify.mjs [files|local|live]')
const root=realpathSync(import.meta.dirname)
const path=n=>join(root,n)
const sha=()=>createHash('sha256')
const inspect=n=>{
  const f=path(n),s=lstatSync(f)
  assert(realpathSync(f)===f && s.isFile() && s.nlink===1 && s.size<=25*1024*1024,n)
  return {sum:sha().update(readFileSync(f)).digest('hex'),size:s.size}
}
const {pin,inventory,origin,objects,downloads,build}=checked.receipt
for(const [name,digest] of Object.entries(checked.files))assert.equal(inspect(name).sum,digest,name)
assert.deepEqual(JSON.parse(readFileSync(path('receipt.json'))),checked.receipt)
const entries=[],hash=sha()
function walk(p){
  const dir=path('public/'+p)
  assert(lstatSync(dir).isDirectory() && realpathSync(dir)===dir.replace(/\/$/,''),p)
  for(const item of readdirSync(dir,{withFileTypes:true})){
    const name=p+item.name
    assert(/^[a-zA-Z0-9+_./-]+$/.test(name)&&!item.name.startsWith('.'),name)
    if(item.isDirectory())walk(name+'/')
    else entries.push(name)
  }
}
walk('')
assert.equal(entries.length,objects)
const fresh=entries.sort().map(name=>{
  const {sum,size}=inspect('public/'+name)
  hash.update(name+'\0'+sum+'\n')
  return {name,sum,size}
})
assert.equal(hash.digest('hex'),inventory,'Public site inventory')
const {audit}=await import('./catalog.mjs')
assert.equal(audit(path('public/download'),pin).files,downloads)
console.log('Verified build',build,'Worker config and code,',objects,'assets, signature on',downloads,'files')
if(mode==='files')process.exit(0)
const base=mode==='live'?origin:'http://127.0.0.1:4632'
const get=async p=>fetch(base+p,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(60000)})
const release=await get('/api/release')
assert.equal(release.status,200)
assert.equal(release.headers.get('Cache-Control'),'no-store')
for(const [entry,asset] of [['demo/index.js','/demo/workspace.js'],['demo/desk/index.html','/demo/app.css']]){
  const v=inspect('public'+asset).sum
  const link=asset+'?v='+v
  assert(readFileSync(path('public/'+entry),'utf8').includes(link),entry)
  const res=await get(link)
  assert.equal(res.status,200)
  assert.match(res.headers.get('Cache-Control')||'',/max-age=86400.*immutable/)
  assert.equal(sha().update(new Uint8Array(await res.arrayBuffer())).digest('hex'),v)
}
assert.deepEqual(await release.json(),{version:'8.0.0',build,channel:'preview',available:false,notarized:false})
let count=0,bytes=0
async function lane(){
  while(fresh.length){
    const {name,sum,size}=fresh.shift()
    const url='/'+name.replace(/(^|\/)index\.html$/,'$1')
    const r=await get(url)
    assert.equal(r.status,200,url)
    assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff',url)
    assert.match(r.headers.get('Content-Security-Policy')??'',/default-src 'none'/,url)
    if(url.startsWith('/demo/'))assert.match(r.headers.get('Content-Security-Policy'),/connect-src 'none'/,url)
    const h=sha()
    let length=0
    for await(const part of r.body){
      length+=part.length
      assert(length<=size,url)
      h.update(part)
    }
    assert.equal(length,size,url)
    assert.equal(h.digest('hex'),sum,url)
    bytes+=length
    count++
  }
}
await Promise.all([lane(),lane(),lane()])
assert.equal(count,objects)
console.log('HTTP verified',base,count,'resources,',bytes,'bytes')
const {mac}=JSON.parse(readFileSync(path('public/download/manifest.json')))
const dmg='/download/'+mac.file
const request=(url,extras={})=>fetch(url,{redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(90000),...extras})
const head=await request(base+dmg,{method:'HEAD'})
assert.equal(head.status,200)
assert.equal(head.headers.get('Content-Length'),String(mac.bytes))
assert.equal(head.headers.get('Accept-Ranges'),'bytes')
assert.equal(head.headers.get('ETag'),'"'+mac.sha256+'"')
const part=mac.parts[0]
if(mac.parts.length>1){
  const begin=part.bytes-16,end=part.bytes+15
  const sample=await request(base+dmg,{headers:{Range:'bytes='+begin+'-'+end}})
  assert.equal(sample.status,206)
  assert.equal(sample.headers.get('Content-Range'),'bytes '+begin+'-'+end+'/'+mac.bytes)
  const buffers=[readFileSync(path('public/download/'+part.file)).subarray(-16),readFileSync(path('public/download/'+mac.parts[1].file)).subarray(0,16)]
  assert.deepEqual(Buffer.from(await sample.arrayBuffer()),Buffer.concat(buffers))
}
const response=await get(dmg),digest=sha()
assert.equal(response.status,200)
let read=0
for await(const chunk of response.body){
  read+=chunk.length
  assert(read<=mac.bytes)
  digest.update(chunk)
}
assert.equal(read,mac.bytes)
assert.equal(digest.digest('hex'),mac.sha256)
const cfg=JSON.parse(readFileSync(path('wrangler.jsonc')))
if(mode==='live'&&cfg.routes.some(r=>r.pattern==='www.'+new URL(origin).host)){
  const r=await request('https://www.'+new URL(origin).host+'/install?via=check',{method:'HEAD'})
  assert.equal(r.status,308)
  assert.equal(r.headers.get('Location'),origin+'/install/?via=check')
}
console.log('Verified native installer, length, SHA-256 and range requests',mac.file)
