import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {assetDigest,assetName} from '../engine/runtime/asset-index.mjs'
import {fileSha256} from './file-digest.mjs'
import {sha256Hex} from '../app/server/sha256.ts'
import {privateJson,deniedResponse,RequestDenied} from '../app/server/identity.ts'
import {createSubmission} from '../app/lib/submission.ts'
import {validDate,dayOffset,utcDay} from '../app/lib/utc-day.ts'
import {calendarDate} from '../app/server/calendar-date.ts'
import {receiptDigest,textDigest} from '../app/server/fingerprint.ts'
import {intakeURL,publicPagesOrigin} from '../app/server/intake-url.ts'
import {messageText,singleLine} from '../app/server/plain-line.ts'
import {getEventListeners} from 'node:events'
import {listen,preferenceUpdates} from '../app/lib/browser-events.ts'
import {watchReads} from '../app/lib/refresh-loop.ts'
import {serialRead} from '../app/lib/serial-read.ts'
import {guardDraft,guardLinks,draftsAllowNavigation} from '../app/components/draft-guard.ts'
import {base64,base64url,fromBase64,fromBase64url} from '../app/lib/binary-text.ts'
import {requestError} from '../app/lib/request-error.ts'
import {nameLookup} from '../app/lib/name-lookup.ts'
import {statement,query,rows,all,first,prepareFor} from '../app/server/bindings.ts'
import {boundedBytes,boundedJson} from '../app/server/bounded-body.ts'
import {parser} from '../app/server/parse-input.ts'

test('One editor serializes posts and retries an uncertain receipt only on explicit resubmission',async()=>{
  const calls=[],path='/api/bos/finance',charge={action:'spend',currency:'USD',amount:125}
  let release
  const post=createSubmission(async(url,body)=>{
    calls.push({url,body})
    if(calls.length===1)await new Promise((_,reject)=>{release=reject})
    return {accepted:true}
  })
  const first=post.submit(path,charge)
  assert.ok(post.pending)
  await assert.rejects(post.submit(path,charge),/submission_pending/)
  await assert.rejects(post.submit(path,{...charge,amount:250}),/submission_pending/)
  assert.equal(calls.length,1)
  release(Error('lost response'))
  await assert.rejects(first,/lost response/)
  assert.ok(!post.pending)
  assert.equal(calls.length,1)
  assert.deepEqual(await post.submit(path,charge),{accepted:true})
  assert.deepEqual(calls[0],calls[1])
  await post.submit(path,charge)
  assert.notEqual(calls[1].body.requestId,calls[2].body.requestId)
})

test('Receipts never cross commands, routes or editors',async()=>{
  const ids=[]
  async function fail(_,data){ids.push(data.requestId);throw Error('offline')}
  const a=createSubmission(fail),b=createSubmission(fail)
  for(const [editor,path,amount] of [[a,'A',1],[a,'A',2],[a,'B',2],[b,'B',2]]){
    await assert.rejects(editor.submit(path,{amount}),/offline/)
  }
  assert.equal(new Set(ids).size,4)
})

test('Server receipts retain exact field order, encoding and pre-existing scope identifiers',async()=>{
  const original=value=>createHash('sha256').update(value).digest('hex')
  for(const raw of ['TEST','Привіт 👋','A\u0000B','  abc  ']){
    assert.equal(await textDigest(raw),original(raw))
    assert.equal(sha256Hex(raw),original(raw))
    assert.equal(sha256Hex(new TextEncoder().encode(raw)),original(raw))
    assert.notEqual(await textDigest(raw),await receiptDigest(raw))
  }
  for(const fields of [{amount:0,currency:'USD'},{currency:'USD',amount:0},['actor','test',null,false],{note:'קבלה',missing:undefined}]){
    assert.equal(await receiptDigest(fields),original(JSON.stringify(fields)))
  }
})

test('Static asset manifest and serving agree on allowed relative paths and response bytes',()=>{
  for(const name of ['signin.css','assets/bos-main-aB1.js','icons/pin@2x.svg'])assert.ok(assetName(name))
  for(const name of ['','/etc/file','../a','a/../b','http://example.test','assets/a?b','a\\b',null])assert.ok(!assetName(name))
  const body=Buffer.from([0,255,7,62,91])
  assert.equal(assetDigest(body),createHash('sha384').update(body).digest('base64'))
})

test('All release tools verify identical bytes without buffering the entire archive',t=>{
  const dir=mkdtempSync(join(tmpdir(),'bos-receipt-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'archive')
  for(const length of [0,1,131071,131072,131073,262159]){
    const bytes=Buffer.alloc(length)
    for(let i=0;i<length;i++)bytes[i]=(i*47)%251
    writeFileSync(file,bytes)
    assert.equal(fileSha256(file),createHash('sha256').update(bytes).digest('hex'))
  }
  assert.throws(()=>fileSha256(join(dir,'absent')),{code:'ENOENT'})
})

test('JSON receipts and errors preserve status, private caching and the exact response body',async()=>{
  const body={revision:4,replayed:true}
  for(const [response,status,data] of [[privateJson(body),200,body],[privateJson(body,201),201,body],
    [deniedResponse(new RequestDenied(403,'no_access','Denied')),403,{code:'no_access',message:'Denied'}]]){
    assert.equal(response.status,status)
    assert.equal(response.headers.get('Cache-Control'),'private, no-store')
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff')
    assert.equal(response.headers.get('Referrer-Policy'),'same-origin')
    assert.deepEqual(await response.json(),data)
  }
})

test('Calendar keys do not drift across timezones, leap days or daylight-saving transitions',()=>{
  for(const [day,n,expected] of [['2024-03-01',-1,'2024-02-29'],['2026-01-01',-1,'2025-12-31'],['2026-03-08',1,'2026-03-09']]){
    assert.ok(calendarDate.safeParse(day).success)
    assert.equal(dayOffset(day,n),expected)
  }
  for(const day of ['2026-02-29','2026-1-1','2026-13-01','2026-01-01T00:00Z','']){
    assert.equal(validDate(day),false)
    assert.equal(calendarDate.safeParse(day).success,false)
  }
  assert.equal(utcDay(-29),dayOffset(utcDay(),-29))
})

test('Only a configured HTTPS intake yields both endpoint and public origin',()=>{
  for(const bad of [undefined,'invalid','http://campaign.test/v1/leads','https://user@campaign.test/v1/leads',
    'https://campaign.test/v1/leads?a=1','https://campaign.test/v1/leads#x','https://campaign.test/']){
    assert.equal(intakeURL(bad),null)
    assert.equal(publicPagesOrigin(bad),null)
  }
  assert.equal(intakeURL('https://campaign.test/v1/leads').href,'https://campaign.test/v1/leads')
  assert.equal(publicPagesOrigin('https://campaign.test/v1/leads'),'https://campaign.test')
})
test('Message validation preserves newlines without relaxing single-line identifiers',()=>{
  assert.equal(messageText(16).parse(' one\ntwo '),'one\ntwo')
  assert.equal(singleLine(16).safeParse('one\ntwo').success,false)
  for(const text of [' ','a\u0000b','a\u007fb','a'.repeat(17)])assert.equal(messageText(16).safeParse(text).success,false)
})


// Small deterministic DOM clock. No real browser profile, sockets or sleeps.
function browser(t){
  class Target extends EventTarget{
    emit(type){return this.dispatchEvent(new Event(type))}
    count(type){return getEventListeners(this,type).length}
    dispatchEvent(e){
      // The DOM allows assignment to BeforeUnloadEvent.returnValue.
      if(e.type==='beforeunload')Object.defineProperty(e,'returnValue',{writable:true,value:true})
      return super.dispatchEvent(e)
    }
  }
  const window=new Target(),document=new Target(),timers=new Map()
  const cleanup=[]
  t.after(()=>{
    try{for(const restore of cleanup)restore()}
    finally{delete globalThis.window;delete globalThis.document}
  })
  globalThis.window=window
  globalThis.document=document
  document.hidden=false
  let seq=0
  window.setTimeout=(run,ms)=>{timers.set(++seq,{run,ms});return seq}
  window.clearTimeout=id=>timers.delete(id)
  const delays=()=>[...timers.values()].map(x=>x.ms)
  const fire=()=>{
    const [key,{run}]=timers.entries().next().value
    timers.delete(key)
    return run()
  }
  const hide=hidden=>{document.hidden=hidden;document.emit('visibilitychange')}
  return {document,window,fire,delays,hide,cleanup}
}
const settled=()=>new Promise(resolve=>setImmediate(resolve))

test('Device preferences share storage listeners without dropping other keys or later subscriptions',t=>{
 const {window}=browser(t),events=[]
 const accent=preferenceUpdates(['accent','appearance'],'color',()=>events.push('reset-accent'))
 const gestures=preferenceUpdates(['gesture'],'touch',()=>events.push('reset-gesture'))
 const storage=key=>window.dispatchEvent(Object.assign(new Event('storage'),{key}))
 const offA=accent(()=>events.push('accent')),offB=gestures(()=>events.push('gesture'))
 assert.equal(window.count('storage'),1)
 window.emit('color')
 storage('appearance')
 storage('unrelated')
 storage(null)
 assert.deepEqual(events.splice(0),['accent','reset-accent','accent','reset-accent','accent','reset-gesture','gesture'])
 offA()
 storage('accent')
 window.emit('touch')
 assert.deepEqual(events.splice(0),['gesture'])
 offB()
 assert.equal(window.count('storage'),0)
 const offC=accent(()=>events.push('new'))
 offA()
 assert.equal(window.count('storage'),1)
 window.emit('color')
 assert.deepEqual(events,['new'])
 offC()
 assert.equal(window.count('color'),0)
 assert.equal(window.count('storage'),0)
})

test('Releasing a reader inside the same wakeup skips its work, including duplicate callbacks',t=>{
 const {window}=browser(t)
 let calls=0
 const same=()=>calls++
 const stop=listen('focus',()=>offA())
 const offA=listen('focus',same),offB=listen('focus',same)
 assert.equal(window.count('focus'),1)
 window.emit('focus')
 assert.equal(calls,1)
 stop()
 offA()
 offB()
 assert.equal(window.count('focus'),0)
})

test('Managed invite, task and expense use the server op contract across lost replies and independent desks',async t=>{
  const {document,cleanup}=browser(t)
  document.querySelector=()=>({content:'Synthetic workspace'})
  const {managedSubmission}=await import('../app/managed/client.mjs')
  const original=globalThis.fetch,calls=[]
  cleanup.push(()=>{globalThis.fetch=original})
  globalThis.fetch=async(url,{body,method})=>{
    assert.equal(url,'/api/act')
    assert.equal(method,'POST')
    calls.push(JSON.parse(body))
    if(calls.length===1)throw Error('lost reply')
    return Response.json({ok:true})
  }
  const first=managedSubmission(),second=managedSubmission()
  await assert.rejects(first.submit('cost',{amount:32}),/lost reply/)
  assert.deepEqual(await first.submit('cost',{amount:32}),{ok:true})
  assert.deepEqual(calls[0],calls[1])
  assert.deepEqual(Object.keys(calls[0]).sort(),['action','amount','op'])
  assert.equal(calls[0].action,'cost')
  await second.submit('cost',{amount:32})
  await first.submit('task',{title:'Synthetic'})
  await first.submit('join',{role:'finance'})
  assert.equal(new Set(calls.map(r=>r.op)).size,4)
  assert.deepEqual(calls[4],{action:'join',role:'finance',op:calls[4].op})
})

test('Mail and work drafts prompt once per transition, respecting special links and the office event',t=>{
  const {window,document,cleanup}=browser(t),prompts=[]
  window.confirm=message=>{prompts.push(message);return false}
  const original=[globalThis.Element,globalThis.HTMLAnchorElement]
  globalThis.Element=class {closest(selector){return selector==='.comms-folders button'?this:null}}
  globalThis.HTMLAnchorElement=class extends Element {closest(selector){return selector==='a[href]'?this:null}}
  cleanup.push(()=>{
    for(const [i,name] of ['Element','HTMLAnchorElement'].entries()){
      if(original[i])globalThis[name]=original[i];else delete globalThis[name]
    }
  })
  const mail=guardLinks('mail',{folders:true})
  const office=guardLinks('message',{office:true,primaryOnly:true})
  const duplicate=guardLinks('message',{primaryOnly:true})
  cleanup.push(mail,office,duplicate)
  assert.equal(document.count('click'),1)
  assert.equal(window.count('beforeunload'),1)
  const click=(target,options={})=>{
    const event={target,button:0,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},...options}
    getEventListeners(document,'click')[0](event)
    return !!(event.defaultPrevented&&event.stopped)
  }
  const link=new HTMLAnchorElement()
  assert.ok(click(link))
  assert.deepEqual(prompts.splice(0),['mail\nmessage'])
  assert.ok(click(new Element()))
  assert.deepEqual(prompts.splice(0),['mail'])
  assert.ok(!click(link,{ctrlKey:true}))
  link.target='_blank'
  assert.ok(!click(link))
  link.target=''
  assert.equal(window.dispatchEvent(new Event('office:before-navigate',{cancelable:true})),false)
  assert.deepEqual(prompts.splice(0),['message'])
  mail();duplicate()
  assert.ok(!click(link,{shiftKey:true}))
  assert.ok(!click(link,{button:1}))
  office();office()
  assert.equal(document.count('click'),0)
  assert.equal(window.count('office:before-navigate'),0)
  assert.equal(window.count('beforeunload'),0)
})

test('A mounted manager record reads the current dirty flag and ignores saved fields',t=>{
  const {cleanup}=browser(t)
  let pending=false
  const release=guardDraft(false,()=>pending)
  cleanup.push(release)
  assert.ok(draftsAllowNavigation())
  pending=true
  assert.ok(!draftsAllowNavigation())
  pending=false
  assert.ok(draftsAllowNavigation())
})

test('Only the last draft releases the navigation guard and chat drafts survive route changes',t=>{
 const {window,cleanup}=browser(t)
 const chat=guardDraft(true),form1=guardDraft(),form2=guardDraft()
 cleanup.push(()=>{chat();form1();form2()})
 assert.equal(window.count('beforeunload'),1)
 assert.equal(draftsAllowNavigation(),false)
 form1();form1()
 assert.equal(draftsAllowNavigation(),false)
 form2()
 assert.equal(window.count('beforeunload'),1)
 assert.equal(draftsAllowNavigation(),true)
 const event={isTrusted:true,preventDefault(){this.blocked=true}}
 getEventListeners(window,'beforeunload')[0](event)
 assert.ok(event.blocked)
 chat()
 assert.equal(window.count('beforeunload'),0)
 assert.equal(draftsAllowNavigation(),true)
})

test('Waking a tab coalesces focus, online and visibility without sharing data or leaking timers',async t=>{
 const {window,document,fire,delays,hide,cleanup}=browser(t)
 const changes=[],pending=[]
 const loop=watchReads(async signal=>{
   const gate=Promise.withResolvers()
   pending.push({...gate,signal})
   const result=await gate.promise
   if(!signal.aborted)changes.push(result)
 },()=>changes.length?6400:3100,{focus:true,online:true,refreshEvent:'refresh'})
 const paused=watchReads(async()=>{},30000,{focus:true,online:true,refreshEvent:'refresh',delay:350})
 cleanup.push(()=>{loop.stop();paused.stop()})
 assert.equal(window.count('focus'),1)
 assert.equal(window.count('refresh'),1)
 assert.equal(document.count('visibilitychange'),1)
 assert.deepEqual(delays(),[350])
 paused.stop()
 window.emit('focus');window.emit('online')
 assert.equal(pending.length,1)
 window.emit('refresh');loop.refresh();loop.refresh()
 pending[0].resolve(1)
 await settled()
 assert.equal(pending.length,2)
 assert.deepEqual(changes,[1])
 hide(true)
 assert.equal(pending[1].signal.aborted,true)
 pending[1].resolve(2)
 await settled()
 loop.refresh();window.emit('focus')
 assert.equal(pending.length,2)
 assert.deepEqual(delays(),[])
 hide(false);document.emit('visibilitychange');window.emit('focus');window.emit('online')
 assert.deepEqual(delays(),[32])
 const current=fire()
 pending[2].resolve(3)
 await current
 assert.deepEqual(changes,[1,3])
 assert.deepEqual(delays(),[6400])
 const last=fire()
 loop.stop();loop.stop()
 pending[3].reject(new DOMException('cancelled','AbortError'))
 await last
 window.emit('refresh')
 assert.deepEqual(delays(),[])
 assert.equal(document.count('visibilitychange'),0)
 for(const key of ['refresh','focus','online'])assert.equal(window.count(key),0)
})

test('An embedded preview may prepare one frame while hidden without background polling',async t=>{
 const {hide,window,delays,fire,cleanup}=browser(t)
 hide(true)
 const calls=[]
 const off=watchReads(async()=>{calls.push('explicit')},90,{initialWhileHidden:true,focus:true})
 const normal=watchReads(async()=>{calls.push('normal')},0)
 cleanup.push(()=>{off.stop();normal.stop()})
 await settled()
 window.emit('focus');off.refresh();normal.refresh()
 assert.deepEqual(calls,['explicit'])
 assert.deepEqual(delays(),[])
 hide(false)
 await fire();await fire()
 assert.deepEqual(calls,['explicit','explicit','normal'])
 assert.deepEqual(delays(),[90])
 hide(true)
 assert.deepEqual(delays(),[])
})

test('Passive refreshes share a read, writes wait for one fresh response even after failure or abort',async()=>{
 const gates=[]
 const read=serialRead((full,signal)=>{
   const gate=Promise.withResolvers()
   gates.push({...gate,full,signal})
   return gate.promise
 })
 const a=read()
 assert.equal(read(),a)
 const b=read(false,true)
 assert.equal(read(true),b)
 assert.equal(read(true,true),b)
 const check=assert.rejects(a,/stale/)
 await settled()
 assert.equal(gates.length,1)
 gates[0].reject(Error('stale'))
 await check
 await settled()
 assert.equal(gates.length,2)
 assert.equal(gates[1].full,true)
 gates[1].resolve()
 await b
 const old=new AbortController()
 const hidden=read(true,false,old.signal)
 await settled()
 old.abort()
 const reopening=read(true)
 assert.notEqual(hidden,reopening)
 gates[2].resolve()
 await hidden
 await settled()
 assert.equal(gates[3].signal,undefined)
 gates[3].resolve()
 await reopening
})


test('Array and positional statements bind once to the requested database in the original order',async()=>{
  const log=[]
  function database(label){
    return {prepare(sql){return {bind(...values){
      const row={label,sql,values}
      log.push(row)
      return {async first(){return row},async all(){return {results:[row]}}}
    }}}}
  }
  const a=database('a'),b=database('b'),expected={label:'a',sql:'TEST',values:[0,null,'x']}
  assert.deepEqual(await first(a,'TEST',expected.values),expected)
  assert.deepEqual(await rows(a,'TEST',expected.values),[expected])
  assert.deepEqual(await all(a,'TEST',...expected.values),[expected])
  for(const prepared of [statement(a,'TEST',expected.values),query(a,'TEST',...expected.values),prepareFor(a)('TEST',...expected.values)])
    assert.deepEqual(await prepared.first(),expected)
  assert.deepEqual(await first(b,'TEST'),{label:'b',sql:'TEST',values:[]})
  assert.deepEqual(log.map(r=>r.label),['a','a','a','a','a','a','b'])
})

test('Existing public error codes, editor labels and binary formats remain distinct',()=>{
 for(const len of [0,1,2,3,32,8193,128000]){
   const buffer=Uint8Array.from({length:len},(_,i)=>(i*71+244)&255)
   const padded=Buffer.from(buffer).toString('base64'),url=Buffer.from(buffer).toString('base64url')
   assert.equal(base64(buffer),padded)
   assert.equal(base64url(buffer.buffer),url)
   assert.deepEqual(fromBase64(padded),buffer)
   assert.deepEqual(fromBase64url(url),buffer)
 }
 assert.throws(()=>fromBase64('!not a payload'))
 const bad=Object.assign(Error('Invalid entry'),{code:'ops_error'})
 assert.equal(requestError(bad,/^ops_/),'Invalid entry')
 assert.equal(requestError(bad,/^crm_/),undefined)
 bad.message='bad\0message'
 assert.equal(requestError(bad,/^ops_/),undefined)
 const lookup=nameLookup([{id:'test',name:'one'},{id:'test',name:'two'}])
 assert.equal(lookup('test'),'one')
 assert.equal(lookup('missing'),'missing')
 for(const message of ['plan_input_invalid','input','external']){
   const read=parser(()=>Error(message))
   assert.throws(()=>read({safeParse:()=>({success:false})},{}),{message})
   assert.equal(read({safeParse:()=>({success:true,data:false})},{}),false)
 }
})

test('GETs share one authorized read per tab. A write, logout or page exit never joins the old session',async t=>{
  const {window,cleanup}=browser(t)
  const original=globalThis.fetch
  cleanup.push(()=>{globalThis.fetch=original})
  const calls=[],pending=[]
  globalThis.fetch=(url,options)=>{
    calls.push({url,signal:options.signal})
    if(options.method==='POST')return Promise.resolve(Response.json({ok:true}))
    const gate=Promise.withResolvers()
    pending.push(gate)
    // Even if a server returns after an abort, the old reader cannot deliver it.
    return gate.promise
  }
  const {readResource}=await import('../app/components/request-cache.ts')
  const until=async count=>{
    const stop=Date.now()+2500
    while(pending.length<count&&Date.now()<stop)await settled()
    assert.equal(pending.length,count)
  }
  const tab=id=>({headers:{'x-crm-tab':id}})
  const controller=new AbortController()
  const path='/api/team/calendar'
  const one=readResource(path,{...tab('a'),signal:controller.signal})
  const two=readResource(path,tab('a'))
  const other=readResource(path,tab('b'))
  await until(2)
  await new Promise(resolve=>setTimeout(resolve,35))
  assert.equal(calls.length,2)
  const abandoned=assert.rejects(one,{name:'AbortError'})
  controller.abort()
  await abandoned
  assert.ok(calls.every(c=>!c.signal.aborted))
  const stale=[two,other].map(r=>assert.rejects(r,{name:'AbortError'}))
  await readResource(path,{method:'POST',body:'{}'})
  const three=readResource(path,tab('a'))
  const protectedRead=readResource('/api/team/finance',tab('a'))
  await until(4)
  const cancelled=[three,protectedRead].map(r=>assert.rejects(r,{name:'AbortError'}))
  window.emit('ym:logout')
  for(const i of [0,1,3,4])assert.ok(calls[i].signal.aborted)
  pending.forEach(g=>g.resolve(Response.json({old:true})))
  await Promise.all([...stale,...cancelled])
  const next=readResource(path,tab('a'))
  await until(5)
  assert.equal(calls.at(-1).signal.aborted,false)
  pending.at(-1).resolve(Response.json({new:true}))
  assert.deepEqual(await (await next).json(),{new:true})
  const last=readResource(path,tab('a'))
  await until(6)
  window.emit('pagehide')
  pending.at(-1).resolve(Response.json({}))
  await assert.rejects(last,{name:'AbortError'})
})

test('A page cache round trip aborts a watch, ignores duplicate pageshow and resumes only once',async t=>{
 const {window,document,hide,fire,delays,cleanup}=browser(t)
 const calls=[]
 const loop=watchReads(async signal=>{calls.push(signal);await new Promise(resolve=>signal.addEventListener('abort',resolve))},5000,{focus:true})
 cleanup.push(loop.stop)
 window.emit('pageshow')
 assert.equal(calls.length,1)
 window.emit('pagehide')
 assert.equal(calls[0].aborted,true)
 window.emit('focus');loop.refresh()
 hide(true);window.emit('pageshow')
 assert.deepEqual(delays(),[])
 hide(false);window.emit('pageshow');window.emit('focus')
 assert.deepEqual(delays(),[32])
 const current=fire()
 assert.equal(calls.length,2)
 loop.stop()
 await current
 assert.equal(document.count('visibilitychange'),0)
 assert.equal(window.count('pagehide'),0)
 assert.equal(window.count('pageshow'),0)
})

test('The shared byte limit handles fragmented Unicode and cancels overflow without keeping a stream locked',async()=>{
 const fail=()=>Error('overflow')
 const raw=new TextEncoder().encode(JSON.stringify({text:'Привіт 🙂 • שלום'}))
 const chunks=new ReadableStream({start(ctrl){for(const b of raw)ctrl.enqueue(Uint8Array.of(b));ctrl.close()}})
 assert.deepEqual(await boundedJson(new Response(chunks),raw.byteLength,fail),{text:'Привіт 🙂 • שלום'})
 assert.equal(chunks.locked,false)
 const larger=new Uint8Array(11001).fill(24)
 const multiple=new ReadableStream({start(ctrl){
   for(let i=0;i<larger.length;i+=601)ctrl.enqueue(larger.subarray(i,i+601))
   ctrl.close()
 }})
 assert.deepEqual(await boundedBytes(multiple,larger.byteLength,fail),larger)
 let cancelled=false
 const endless=new ReadableStream({pull(ctrl){ctrl.enqueue(raw)},cancel(){cancelled=true}})
 await assert.rejects(boundedBytes(endless,raw.length*2-1,fail),/overflow/)
 assert.ok(cancelled)
 assert.equal(endless.locked,false)
 await assert.rejects(boundedJson(new Response(null),100,fail),/overflow/)
})

test('Logout suspends follow reads until a cancelled sign-out and carries no trailing hints',async t=>{
  const {window,fire,delays,cleanup}=browser(t)
  const checks=[]
  const loop=watchReads(async signal=>{
    checks.push(signal)
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))
  },5000,{focus:true,refreshEvent:'work'})
  cleanup.push(()=>loop.stop())
  window.emit('work')
  window.emit('ym:logout')
  assert.equal(checks[0].aborted,true)
  window.emit('work');window.emit('focus');loop.refresh()
  await settled()
  assert.equal(checks.length,1)
  assert.deepEqual(delays(),[])
  window.emit('ym:logout-cancelled')
  assert.deepEqual(delays(),[32])
  const active=fire()
  assert.equal(checks.length,2)
  loop.stop()
  await active
  assert.equal(window.count('ym:logout'),0)
  assert.equal(window.count('ym:logout-cancelled'),0)
})
