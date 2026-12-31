import test from 'node:test'
import {strict as assert} from 'node:assert'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID,randomBytes} from 'node:crypto'
import {parseInbound,emailConfig,localAddress,address} from './message.mjs'
import {MailStore} from './store.mjs'
const key=()=>randomBytes(32).toString('hex')
const cfg=()=>({origin:'https://demo.example.test',domain:'example.test',privacy:key(),seal:key(),office:key()})
const list={action:'list',folder:'inbox',page:0}
const people=['owner','buyer','finance','assistant'].map(role=>({actor:key(),role}))
const [root,buyer,finance,assistant]=people
root.roster=people.map(({role,actor})=>({name:role,role,key:actor}))
const email='admin@example.test'
const raw=Buffer.from(['From: Sender <sender@outside.example>','To: completely-different@example.test',
  'Subject: Internal receipt 234','Reply-To: reply@outside.example','Message-ID: <a-b.01@outside.example>',
  'Content-Type: multipart/mixed; boundary="b12345"','','--b12345','Content-Type: text/plain; charset=utf-8','',
  'Private message only','--b12345','Content-Type: text/plain','Content-Disposition: attachment; filename="example.txt"',
  'Content-Transfer-Encoding: base64','',Buffer.from('private attachment').toString('base64'),'--b12345--',''].join('\r\n'))
function fixture(t,provider){
  const c=cfg(),db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const storage={sql:{exec(s,...args){const result=db.prepare(s).all(...args);return {toArray:()=>result}}},
    sync:async()=>{},transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}
  const mail=new MailStore(storage,c,provider)
  return {c,mail,storage,db}
}
test('Only valid domains, envelopes and unambiguous single addresses are accepted',()=>{
  const c=cfg()
  assert.deepEqual(emailConfig({BOS_MAIL:JSON.stringify(c)}),c)
  for(const bad of [{origin:'https://example.test.invalid'},{seal:c.privacy},{domain:'example.test.'},{domain:'evil.test'}]){
    assert.throws(()=>emailConfig({BOS_MAIL:JSON.stringify({...c,...bad})}))
  }
  assert.equal(localAddress(c,'ADMIN@example.test'),email)
  for(const v of ['admin@example.test.bad','a@b@example.test','admin@example.test\n','a+b@example.test','a..b@example.test','a.@example.test','test@other.test'])assert.equal(localAddress(c,v),'')
  assert.equal(address('me+demo@EXAMPLE.test'),'me+demo@example.test')
  for(const s of ['a@b.example\r\nCc: c@b.example','a@b.example,second@a.example','@example.test','a@example.test.','"x" <x@example.test>'])assert.equal(address(s),'')
})
test('Owner creates and suspends the address. Allocation follows the signed seat and cannot be stolen by another role or ID.',async t=>{
  const {c,mail,db,storage}=fixture(t)
  const add={action:'create',local:'buyer',member:buyer.actor}
  assert.equal((await mail.run(buyer,add)).error,403)
  assert.equal((await mail.run(root,{...add,member:assistant.actor+'x'})).error,400)
  const m=await mail.run(root,add)
  assert.equal((await mail.run(root,add)).error,409)
  assert.equal((await mail.run(root,{action:'toggle',id:mail.root,enable:false})).error,400)
  const addressee='buyer@example.test'
  assert.equal(mail.accepts(addressee),true)
  assert.equal(mail.accepts('marketing@example.test'),false)
  const parsed=await parseInbound(c,addressee,'envelope@outside.example',raw)
  assert.equal(parsed.meta.to,addressee)
  assert.equal(parsed.files.length,1)
  assert.ok(await mail.inbound(parsed));assert.ok(await mail.inbound(parsed))
  const data=await mail.run(buyer,list)
  assert.equal(data.rows.length,1);assert.equal(data.unread,1);assert.equal(data.boxes.length,1);assert.equal(data.roster.length,0)
  const id=data.rows[0].id
  for(const who of [finance,assistant,{actor:key(),role:'buyer'}]){
    assert.deepEqual((await mail.run(who,list)).boxes,[])
    for(const action of ['file','open','mark'])assert.equal((await mail.run(who,{action,id,index:0})).error,404)
  }
  assert.equal((await mail.run(root,list)).rows.length,1)
  assert.equal((await mail.run(buyer,{action:'open',id})).text,'Private message only')
  assert.equal((await mail.run(buyer,list)).unread,0)
  assert.equal((await mail.run(buyer,{action:'file',id,index:0})).base64,Buffer.from('private attachment').toString('base64'))
  assert.ok((await mail.run(buyer,{action:'mark',id,flag:'archived',value:true})).ok)
  assert.equal((await mail.run(buyer,list)).rows.length,0)
  assert.equal((await mail.run(buyer,{...list,folder:'archive'})).rows.length,1)
  assert.equal((await mail.run(buyer,{action:'toggle',id:m.id,enable:false})).error,403)
  await mail.run(root,{action:'toggle',id:m.id,enable:false})
  assert.equal(mail.accepts(addressee),false)
  assert.equal(await mail.inbound(parsed),false)
  assert.equal((await mail.run(buyer,{action:'open',id})).error,404)
  const saved=['addresses','letters','payloads','log'].map(table=>JSON.stringify(db.prepare('select * from '+table).all())).join('')
  for(const privacy of ['@example.test','sender@','@outside.example','Private message only',parsed.meta.subject,parsed.files[0].data,'example.txt'])assert.ok(!saved.includes(privacy))
  const restored=new MailStore(storage,c)
  assert.equal((await restored.run(root,{action:'open',id})).text,'Private message only')
  db.prepare("UPDATE payloads SET content='corrupt' WHERE id=?").run(id)
  await assert.rejects(restored.run(root,{action:'open',id}))
})
test('One confirmed send per nonce, one recipient, no implicit forwarding or ambiguous retries',async t=>{
  const out=[]
  const {c,mail}=fixture(t,{send:async m=>{out.push(m);if(out.length>1)throw Error('uncertain');return {messageId:'sent-1'}}})
  await mail.inbound(await parseInbound(c,email,'envelope@outside.example',raw))
  const request={action:'send',to:'reply@outside.example',address:mail.root,subject:'Re: Test',text:'Approved',nonce:randomUUID(),
    replyTo:(await mail.run(root,list)).rows[0].id,confirm:true}
  for(const changed of [{confirm:false},{subject:'hi\nCc: nobody@example.test'},{to:'not-the-reply@outside.example'},{text:''},{nonce:''},{address:'no'}]){
    assert.ok((await mail.run(root,{...request,...changed})).error)
  }
  assert.equal((await mail.run(buyer,request)).error,403)
  assert.equal(out.length,0)
  const results=await Promise.all(Array.from({length:6},()=>mail.run(root,request)))
  assert.equal(results.filter(x=>x.state==='accepted').length,1)
  assert.equal(out.length,1)
  assert.equal(out[0].headers['In-Reply-To'],'<a-b.01@outside.example>')
  assert.equal(out[0].from,email)
  const retry={...request,nonce:randomUUID()}
  assert.equal((await mail.run(root,retry)).state,'review')
  assert.equal((await mail.run(root,retry)).error,409)
  assert.equal(out.length,2)
  assert.equal((await mail.run(root,{...list,folder:'sent'})).rows.length,2)
})
test('HTML is reduced to text with no executing content; oversized and malformed envelopes are rejected',async t=>{
  const {c,mail}=fixture(t)
  const html=Buffer.from('Subject: <b>Subject</b>\r\nContent-Type: text/html; charset=utf-8\r\n\r\n'+
    '<html><p>Hello</p><img src="https://invalid.example/tracker"><script>steal()</script></html>')
  const parsed=await parseInbound(c,email,'dev@outside.example',html)
  assert.match(parsed.text,/Hello/);assert.doesNotMatch(parsed.text,/<img|<script/)
  await assert.rejects(parseInbound(c,'cross@tenant.invalid','sender@example.test',html))
  await assert.rejects(parseInbound(c,email,'s@example.test',new Uint8Array(5*1024*1024+1)))
  const content='💙'.repeat(100000)
  assert.ok(await mail.inbound({...parsed,text:content}))
  const id=(await mail.run(root,list)).rows[0].id
  assert.equal((await mail.run(root,{action:'open',id})).text,content)
})
