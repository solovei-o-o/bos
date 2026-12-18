import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac,randomBytes,randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {rooms} from './rooms.mjs'
import {checkInfra} from '../dist/runtime/infrastructure.mjs'
const key=()=>randomBytes(32).toString('hex')
const cf={BOS_CF_ACCOUNT:key().slice(0,32),BOS_CF_TOKEN:key(),BOS_CF_ZONE:key().slice(0,32),BOS_CF_WORKER:'test-worker',BOS_CF_D1:randomUUID()}
const git={BOS_GIT_REPOSITORY:'Test/office',BOS_GIT_TOKEN:key()}
const dyn={BOS_DYNADOT_DOMAIN:'office.example',BOS_DYNADOT_KEY:key(),BOS_DYNADOT_SECRET:key()}
test('Company tools verify fixed resources with GET, then expose only receipt and date. No external network.',async t=>{
  const {a,owner,member}=await rooms(t)
  const query=(body,who=owner)=>a.query('/api/bos/connectors',{headers:{cookie:who.cookie},body})
  const manager=await member('manager')
  let revision=(await query()).data.revision,unexpected=false
  const send=(id,fields,action='save',who=owner,password=a.input.password)=>query({id,revision,action,fields,password},who)
  const calls=[]
  const fixture=async(url,o)=>{
    const u=new URL(url),path=u.pathname
    calls.push([url,o])
    if(u.hostname==='api.github.com'&&path==='/repos/Test/office')return Response.json({full_name:'Test/office',id:201,hidden:key()})
    if(u.hostname==='api.dynadot.com'&&path==='/restful/v2/domains/office.example')return Response.json({code:200,data:{domain_info:{domain_name:'office.example'}}})
    const prefix='/client/v4/accounts/'+cf.BOS_CF_ACCOUNT
    if(u.hostname==='api.cloudflare.com'){
      if(path==='/client/v4/zones/'+cf.BOS_CF_ZONE)return Response.json({success:true,result:{id:cf.BOS_CF_ZONE,account:{id:cf.BOS_CF_ACCOUNT}}})
      if(path===prefix+'/workers/workers/test-worker')return Response.json({success:true,result:{name:cf.BOS_CF_WORKER}})
      if(path===prefix+'/d1/database/'+cf.BOS_CF_D1)return Response.json({success:true,result:{uuid:cf.BOS_CF_D1}})
    }
    unexpected=true
    throw Error('Unexpected path')
  }
  a.current.infrastructureFetch=fixture
  assert.equal((await send('github',git,'save',manager)).status,403)
  assert.equal((await send('github',git,'save',owner,key())).status,403)
  assert.equal((await send('github',{...git,BOS_GIT_REPOSITORY:'a/..'})).status,422)
  assert.equal((await send('cloudflare',{...cf,BOS_CF_WORKER:'x?token='})).status,422)
  assert.equal((await send('dynadot',{...dyn,BOS_DYNADOT_DOMAIN:'@other.test'})).status,422)
  assert.equal((await send('cloudflare',{},'verify')).status,422)
  assert.equal(calls.length,0)
  for(const [id,fields,results] of [['github',git,['GitHub']],['cloudflare',cf,['DNS','Worker','D1']],['dynadot',dyn,['Dynadot']]]){
    const save=await send(id,fields)
    assert.equal(save.status,200,save.data?.code)
    for(const val of Object.values(fields)){
      assert(!save.raw.includes(val))
      assert(!readFileSync(join(a.dir,'settings.bos')).includes(val))
    }
    revision=save.data.revision
    const receipt=save.data.providers.find(x=>x.id===id).checked
    assert.deepEqual(receipt.resources,results)
    assert(Number.isFinite(Date.parse(receipt.at)))
  }
  assert.equal(calls.length,5)
  assert.equal(unexpected,false)
  for(const [url,o] of calls){
    assert.equal(o.method,'GET')
    assert.equal(o.redirect,'error')
    assert.equal(o.credentials,'omit')
    assert.equal(o.body,undefined)
    const host=new URL(url).hostname
    const key=host==='api.github.com'?git.BOS_GIT_TOKEN:host==='api.cloudflare.com'?cf.BOS_CF_TOKEN:dyn.BOS_DYNADOT_KEY
    assert.equal(o.headers.authorization,'Bearer '+key)
    assert(!url.includes(key))
    if(host==='api.dynadot.com')assert.equal(o.headers['x-signature'],createHmac('sha256',dyn.BOS_DYNADOT_SECRET)
      .update(key+'\n/restful/v2/domains/office.example\n'+o.headers['x-request-id']+'\n').digest('base64'))
  }
  await a.stop()
  await a.start()
  const saved=(await query()).data.providers.find(x=>x.id==='cloudflare')
  assert.deepEqual(saved.checked.resources,['DNS','Worker','D1'])
  a.current.infrastructureFetch=async()=>Response.json({success:true,result:{id:cf.BOS_CF_ZONE,account:{id:'wrong-company'}}})
  const res=await send('cloudflare',{...cf,BOS_CF_TOKEN:key()})
  assert.equal(res.status,424)
  assert.equal(a.current.env.BOS_CF_TOKEN,cf.BOS_CF_TOKEN)
  assert.deepEqual((await query()).data.providers.find(x=>x.id==='cloudflare'),saved)
  assert.equal((await send('cloudflare',{},'verify')).status,424)
  assert.equal((await query()).data.providers.find(x=>x.id==='cloudflare').checked,undefined)
  a.current.infrastructureFetch=fixture
  assert.equal((await send('cloudflare',{},'verify')).status,200)
  assert.equal((await send('cloudflare',{},'remove')).status,200)
  assert.equal(a.current.env.BOS_CF_TOKEN,undefined)
})
test('Unverified shapes, error bodies, redirects and unexpected authorization are never accepted',async()=>{
  for(const stub of [()=>Response.redirect('https://other.test'),
    ()=>Response.json({id:20,full_name:'Wrong/office'}),()=>Response.json({message:'denied'},{status:403}),
    ()=>Response.json({id:20,full_name:git.BOS_GIT_REPOSITORY,big:'x'.repeat(270000)}),()=>{throw Error('offline')}])
    assert.equal(await checkInfra('github',git,stub),null)
  assert.equal(await checkInfra('dynadot',dyn,()=>Response.json({code:500,data:{domain_name:dyn.BOS_DYNADOT_DOMAIN}})),null)
})
