// Continuous foreground session in isolated headless browser contexts.
// Only generated local data. No target URL, paths or credentials as input.
import assert from 'node:assert/strict'
import {setTimeout as pause} from 'node:timers/promises'
import {performance} from 'node:perf_hooks'
import {fixture,engine,bs,fill,click,lang,fits,snap} from './service-browser.mjs'
import {stats} from './workload.mjs'
const seconds=Number(process.argv[2]||60),step=Number(process.argv[3]||30)
assert.ok(['webkit','chromium'].includes(engine))
assert.ok(Number.isSafeInteger(seconds)&&seconds>=30&&seconds<=21600)
assert.ok(Number.isSafeInteger(step)&&step>=14&&step<=300)
const cleanup=[]
const marker='TEST-SHIFT-'
const totals={requests:0,cycles:0,desktopToPhone:[],phoneToDesktop:[]}
const storage=async page=>assert.equal(await page.evaluate(value=>
  [localStorage,sessionStorage].every(area=>!JSON.stringify(area).includes(value)),marker),true)
try{
  const {a,staff:s,client:c,welcome,enter,desk,owner,issues}=await fixture({after:fn=>cleanup.push(fn)},{mobile:true})
  for(const page of [s,c]){
    page.on('request',()=>totals.requests++)
    page.setDefaultTimeout(15000)
  }
  await welcome();await enter();await desk()
  await click(s,'case');await bs(s,'message').waitFor()
  const room=a.db.prepare('SELECT id FROM bos_rooms').get().id
  await owner('note',{room,text:marker+'internal-only'})
  await owner('personal',{room,text:marker+'private-only',revision:0})
  const query=a.db.prepare("SELECT COUNT(*) n FROM bos_events WHERE room=? AND visibility='shared' AND kind='message' AND instr(body,?)>0")
  const observe=async(page,text)=>{
    const visible=await page.waitForFunction(text=>document.body.textContent.includes(text),text)
    await visible.dispose()
  }
  // Capture only control flags, sizes and event types. A skipped injection
  // and a draft lost on refresh are different failures. Never retry Send.
  for(const page of [s,c])await page.evaluate(()=>{
    const selector='[data-bs=message]',btn='[data-bs=send]'
    const first=document.querySelector(selector)
    const flags=()=>{const el=document.querySelector(selector)
      return {same:el===first,editor:!!el,disabled:el?.disabled,len:el?.value?.length,
        focus:document.activeElement===el,send:!document.querySelector(btn)?.disabled,visible:!document.hidden}}
    const events=[]
    const mark=event=>{
      const el=event.target
      if(!el.matches?.(selector))return
      events.push({type:event.type,...flags()})
      if(events.length>20)events.shift()
    }
    for(const name of ['focus','blur','input','change','beforeinput','compositionstart','compositionend'])
      document.addEventListener(name,mark,true)
    window.__roomQA=()=>({flags:flags(),events})
  })
  async function write(page,label,text){
    try{
      await fill(page,'message',text)
      assert.ok(await bs(page,'message').evaluate((el,t)=>el.value===t,text),'typed value missing')
      await page.locator('[data-bs="send"]:enabled:visible').first().waitFor({timeout:3500})
      assert.ok(await bs(page,'message').evaluate((el,t)=>el.value===t,text),'unsent text replaced')
    }catch(e){
      console.log(JSON.stringify({state:'entry-failure',cycles:totals.cycles,label,expectedLength:text.length,
        ...await page.evaluate(()=>window.__roomQA?.()),issues:issues.length}))
      await snap(page,'session-'+label)
      throw e
    }
  }
  async function deliver(page,other,label,points){
    const text=marker+label+'-'+totals.cycles+'-end'
    await write(page,label,text)
    const t=performance.now()
    await click(page,'send')
    await observe(other,text)
    points.push(performance.now()-t)
    assert.equal(query.get(room,text).n,1)
    assert.equal(await bs(page,'message').inputValue(),'')
  }
  const at=Date.now()
  const status=(state,extra={})=>console.log(JSON.stringify({state,engine,at:new Date().toISOString(),
    elapsed:Math.round((Date.now()-at)/1000),cycles:totals.cycles,requests:totals.requests,
    ...extra}))
  status('start')
  while(Date.now()-at<seconds*1000){
    const begin=Date.now(),n=totals.cycles
    const draft=marker+'unsent-'+n
    await write(c,'draft',draft)
    await lang(c,['uk','he','en','ru'][n%4])
    await c.setViewportSize({width:[393,360,414,375][n%4],height:819})
    await deliver(s,c,'team',totals.desktopToPhone)
    assert.equal(await bs(c,'message').inputValue(),draft)
    await deliver(c,s,'visitor',totals.phoneToDesktop)
    assert.equal(query.get(room,draft).n,0)
    assert.doesNotMatch(await c.locator('body').textContent(),/TEST-SHIFT-(?:internal|private)-only/)
    await Promise.all([fits(s),fits(c),storage(s),storage(c)])
    assert.deepEqual(issues,[])
    ++totals.cycles
    status('pair',{lang:await c.locator('html').getAttribute('lang')})
    await pause(Math.max(0,Math.min(begin+step*1000,at+seconds*1000)-Date.now()))
  }
  assert.ok(totals.cycles>=Math.floor(seconds/step*.95))
  assert.equal(query.get(room,marker).n,2*totals.cycles)
  // Suspend while the customer's previous conversation is still visible.
  await fill(c,'message',marker+'unsent-final')
  const {revision}=a.db.prepare('SELECT revision FROM bos_rooms WHERE id=?').get(room)
  const since=performance.now()
  await owner('access',{room,disabled:true,revision})
  await bs(c,'key').waitFor()
  const revokedMs=Math.ceil(performance.now()-since)
  assert.equal(await bs(c,'message').count(),0)
  assert.equal((await c.locator('body').innerText()).includes(marker),false)
  await storage(c)
  assert.equal(a.db.prepare('SELECT count(*) n FROM bos_guest_sessions WHERE room=?').get(room).n,0)
  assert.ok(issues.every(text=>/^401 \/api\/bos\/client /.test(text)))
  assert.equal(a.db.pragma('quick_check',{simple:true}),'ok')
  assert.deepEqual(a.db.pragma('foreign_key_check'),[])
  status('finish',{revokedMs,desktopToPhone:stats(totals.desktopToPhone),phoneToDesktop:stats(totals.phoneToDesktop)})
}finally{while(cleanup.length)await cleanup.pop()()}
