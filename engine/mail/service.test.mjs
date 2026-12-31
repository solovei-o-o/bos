import test from 'node:test'
import {strict as assert} from 'node:assert'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes,randomUUID} from 'node:crypto'
import {fixture} from '../edge/test/harness.mjs'
import {host} from '../managed/test/harness.mjs'
import {make} from './build.mjs'

const key=()=>randomBytes(32).toString('hex')
test('Signed office to mail RPC and inbound MIME work across roles, retries and disabled recipients without network access',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-mail-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const folder=join(dir,'mail')
  await make(folder,'mail-example','1'.repeat(32))
  const config=JSON.parse(readFileSync(join(folder,'wrangler.jsonc'),'utf8'))
  assert.equal(config.workers_dev,false)
  assert.equal(config.preview_urls,false)
  const c={origin:host,domain:'example.test',privacy:key(),seal:key(),office:key()}
  const bindings={BOS_MAIL:JSON.stringify(c)}
  let requests=0
  // Only test harnesses expose HTTP. The deployed module has just email() + a named RPC entrypoint.
  const source=`import inbound from './mail.mjs'
export {Mailbox,OfficeMail} from './mail.mjs'
export default {async fetch(request,env){
  const to=new URL(request.url).pathname.slice(1)
  let code=202
  const raw=await request.arrayBuffer()
  await inbound.email({to,from:'test@outside.test',rawSize:raw.byteLength,raw:new Response(raw).body,setReject(){code=550}},env)
  return new Response(null,{status:code})
}}`
  const noNetwork=()=>{requests++;throw Error('Network disabled for tests')}
  const service={name:'mail',modules:[{type:'ESModule',path:'mock.mjs',contents:source},
    {type:'ESModule',path:'mail.mjs',contents:readFileSync(join(folder,'mail.mjs'),'utf8')}],
    compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],
    durableObjects:{MAILBOX:{className:'Mailbox',useSQLite:true}},bindings,
    serviceBindings:{OUTBOUND:{name:'sender',entrypoint:'Sender'}},outboundService:noNetwork}
  const out={name:'sender',modules:[{type:'ESModule',path:'stub.mjs',contents:
    `import {WorkerEntrypoint} from 'cloudflare:workers'
    export class Sender extends WorkerEntrypoint{
      async send(q){
        if(q.to!=='test@outside.test'||q.from!=='admin@example.test'||q.headers?.['In-Reply-To']!=='<id-123@outside.test>')throw Error('Invalid envelope')
        return {messageId:'synthetic-001'}
      }
    }`}],compatibilityDate:'2026-12-18',outboundService:noNetwork}
  const lab=await fixture({serviceBindings:{MAIL_SERVICE:{name:'mail',entrypoint:'OfficeMail'}},services:[service,out]})
  t.after(lab.close);await lab.pin();await lab.all();await lab.join('assistant')
  const call=(who,b,code=200)=>lab.request(who,'/api/bos/mail',b,code)
  const info={action:'list',folder:'inbox',page:0}
  await call('owner',info,403)
  c.office=lab.bindings.BOS_INTAKE_OFFICE
  bindings.BOS_MAIL=JSON.stringify(c)
  await lab.pin()
  const client=await lab.mf.getWorker('mail')
  const deliver=to=>client.fetch('https://mail.example.test/'+to,{method:'POST',body:'From: test@outside.test\r\nTo: other@example.test\r\nSubject: Hello from outside\r\nMessage-ID: <id-123@outside.test>\r\n\r\nTest text'})
  const result=await call('owner',info)
  assert.equal(result.admin,true);assert.equal(result.canSend,true)
  assert.equal(result.boxes[0].email,'admin@example.test')
  assert.equal(result.roster.length,3)
  for(const who of ['finance','buyer','assistant']){
    const user=await call(who,info)
    assert.deepEqual(user.boxes,[]);assert.deepEqual(user.roster,[])
    await call(who,{action:'create',local:'dev',member:'owner'},403)
    await call(who,{action:'toggle',id:result.boxes[0].id,enable:false},403)
  }
  assert.equal((await deliver('bad@example.test')).status,550)
  assert.equal((await deliver('admin@example.test')).status,202)
  assert.equal((await deliver('admin@example.test')).status,202)
  const inbox=await call('owner',info)
  assert.equal(inbox.rows.length,1)
  const id=inbox.rows[0].id
  await call('finance',{action:'open',id},404)
  const view=await call('owner',{action:'open',id})
  assert.equal(view.text,'Test text')
  const payload={action:'send',to:view.reply,replyTo:id,confirm:true,subject:'Re: Hello',text:'Hi',nonce:randomUUID(),address:inbox.boxes[0].id}
  assert.equal((await call('owner',payload)).state,'accepted')
  await call('owner',payload,409)
  const account=await call('owner',{action:'create',local:'books',member:result.roster.find(x=>x.role==='finance').key})
  assert.equal((await deliver('books@example.test')).status,202)
  assert.equal((await call('finance',info)).rows.length,1)
  assert.equal((await call('owner',info)).rows.length,2)
  assert.equal((await call('buyer',info)).rows.length,0)
  await call('owner',{action:'toggle',id:account.id,enable:false})
  assert.equal((await deliver('books@example.test')).status,550)
  assert.equal((await call('finance',info)).rows.length,0)
  assert.equal(requests,0)
})
