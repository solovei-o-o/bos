import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const scene='/crm?view=space&mode=cloud'
const proof=process.env.BOS_EVIDENCE
async function capture(p,name){
  if(!proof||p.isClosed())return
  await mkdir(proof,{recursive:true})
  await p.screenshot({path:join(proof,name+'.png'),animations:'disabled'})
}

for(const engine of ['chromium','webkit'])test(engine+' · the 3D activity timeline separates roles, freezes on replay and opens the real desk',async t=>{
  const lab=await office({dot:true})
  t.after(lab.dispose)
  const log=(role,event)=>lab.request(role,'/api/bos/work',{action:'record',event,requestId:randomUUID()})
  const stats=role=>lab.request(role,'/api/bos/workspace-activity',{minutes:60})
  for(let i=0;i<14;i++)await log('buyer',i%2?'aio.open':'adspower.open')
  await log('finance','finance.open')
  await lab.act('buyer','ask',{text:'NEVER_FORWARD_TO_ACTIVITY'})
  const b=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
  const pages=[],issues=[]
  t.after(async()=>{
    try{if(!t.passed)for(const [i,p] of pages.entries())await capture(p,engine+'-pulse-error-'+i).catch(()=>{})}
    finally{await b.close()}
  })
  async function open(who,locale,panel=false){
    const c=await b.newContext({locale,viewport:{width:1290,height:840},reducedMotion:'reduce'})
    const p=await c.newPage()
    pages.push(p)
    p.setDefaultTimeout(13000)
    p.on('pageerror',err=>issues.push(err.message))
    await c.route('**/*',r=>{
      const u=new URL(r.request().url())
      if(u.origin===lab.urls[who]||u.protocol==='blob:')return r.continue()
      issues.push('Unexpected request '+u.origin)
      return r.abort()
    })
    await p.goto(lab.urls[who]+scene+(panel?'&panel=activity':''),{waitUntil:'domcontentloaded'})
    await p.locator('[data-cloud=ready]').waitFor()
    await p.locator('[data-log=verified]').waitFor()
    if(!panel)await p.locator('.cw-log-switch').click()
    await p.locator('.cw-log[data-stream=live]').waitFor()
    return p
  }
  async function settled(p,viewer){
    const {total}=await stats(viewer)
    await p.locator('.cw-log-summary[data-total="'+total+'"]').waitFor()
    assert.equal(Number(await p.locator('.cw-log-switch b').textContent()),total)
    return total
  }
  const p=await open('owner','uk-UA',true)
  const f=await open('finance','he-IL')
  await f.locator('[data-point]').first().waitFor()
  const buyerAction=Date.now()
  await log('buyer','aio.campaigns')
  const count=await settled(p,'owner')
  t.diagnostic('Second account visible in '+(Date.now()-buyerAction)+'ms')
  assert.ok(count>12)
  assert.equal(await p.locator('[data-point]').count(),12)
  assert.doesNotMatch(await p.locator('.cw-log').innerText(),/NEVER_FORWARD/)
  const mine=await settled(f,'finance')
  assert.ok(mine<4&&mine>0)
  assert.equal(await f.locator('.cw-log [data-station=traffic]').count(),0)
  assert.doesNotMatch(await f.locator('.cw-log').innerText(),/AIO|AdsPower|NEVER_FORWARD/)
  assert.equal(await p.locator('.cw-log [data-point="0"]').getAttribute('data-station'),'traffic')
  await capture(p,engine+'-pulse-live')
  await p.locator('.cw-log-switch').click()
  await p.locator('.cw-log-switch .cw-last[data-kind=app]').waitFor()
  const tag=p.locator('.cw-log-switch .cw-last')
  await capture(p,engine+'-pulse-caption')
  await p.waitForFunction(()=>[...document.querySelectorAll('.cw-last :is(span,bdi)')].filter(n=>n.getBoundingClientRect().width>0).length===2)
  assert.match(await tag.innerText(),/AIO/)
  assert.doesNotMatch(await tag.innerText(),/NEVER_FORWARD/)
  // A fresh user sees both the first-day guide and live updates. At desktop
  // widths the last action stays visible beside the centre control.
  for(const width of [870,1024,1139,1140,1280,1361,1440,1600,1290]){
    await p.setViewportSize({width,height:840})
    const parts=await p.evaluate(()=>{
      const rect=sel=>document.querySelector(sel)?.getBoundingClientRect()
      const guide=rect('.orb-entry[data-intro]'),button=rect('.cw-log-switch')
      return {margin:guide?guide.left-button.right:null,user:rect('.cw-last bdi').width,action:rect('.cw-last span').width}
    })
    assert.ok(parts.user>0&&parts.action>12&&parts.margin>=5,JSON.stringify({width,...parts}))
  }
  await p.locator('.cw-log-switch').click()
  await p.locator('.cw-log [data-point="0"]').click()
  await p.locator('[data-replay=activity][data-desk=traffic][data-object=chart]').waitFor()
  await capture(p,engine+'-pulse-stage')
  assert.equal(await f.locator('[data-page=earlier]').count(),0)
  await p.locator('[data-page=earlier]').click()
  await p.locator('.cw-log [data-page-start="13"]').waitFor()
  assert.equal(await p.locator('.cw-log [data-point]').count(),count-12)
  await capture(p,engine+'-pulse-older')
  assert.equal(await p.locator('.cw-log [data-page=earlier]').isDisabled(),true)
  await log('finance','planning.open')
  await p.waitForFunction(count=>Number(document.querySelector('.cw-log-switch b')?.textContent)>count,count)
  assert.equal(Number(await p.locator('.cw-log-summary').getAttribute('data-total')),count)
  // Replay advances across a frozen page boundary, including the oldest
  // row of the newer page. A new live event remains outside this snapshot.
  await p.locator('.cw-log [data-transport=play]').click()
  await p.locator('.cw-log [data-page-start="1"]').waitFor({timeout:5500})
  await p.locator('.cw-log [data-point="11"][aria-pressed=true]').waitFor()
  await p.locator('.cw-log [data-transport=play]').click()
  assert.equal(await p.locator('.cw-log [data-point="0"]').getAttribute('data-station'),'traffic')
  await p.locator('.cw-log [data-transport=live]').click()
  await settled(p,'owner')
  await p.locator('.cw-log [data-point="0"][data-station="plan"]').waitFor()
  await p.locator('.cw-log [data-transport=play]').click()
  await p.locator('.cw-log [data-point="11"][aria-pressed=true]').waitFor()
  await p.locator('.cw-log [data-point="10"][aria-pressed=true]').waitFor()
  await p.locator('.cw-log [data-transport=play]').click()
  await p.locator('[data-period="1440"]').click()
  await p.locator('.cw-log[data-stream=live]').waitFor()
  await p.locator('[data-point="0"][data-station=plan]+button').click()
  await p.locator('[data-room=plan] .cw-lens').waitFor()
  assert.equal(await p.locator('.cw-log').count(),0)
  await p.locator('.cw-back').click()
  await p.keyboard.press('Control+j')
  const prompt=p.locator('.cw-lens input[placeholder]')
  await prompt.fill('/activity 2h')
  await prompt.press('Enter')
  assert.equal(await prompt.inputValue(),'/activity 2h')
  await prompt.fill('/activity 8h')
  await prompt.press('Enter')
  await p.locator('.cw-log[data-stream=live] [data-period="480"][aria-pressed=true]').waitFor()
  const actor=p.locator('.cw-log [data-activity-filter]')
  await actor.selectOption({label:'Parker'})
  await p.locator('.cw-log-summary[data-total="'+(await stats('buyer')).total+'"]').waitFor()
  await capture(p,engine+'-pulse-by-member')
  await actor.selectOption('agent')
  await p.locator('.cw-log-summary[data-total="0"]').waitFor()
  await actor.selectOption('')
  await settled(p,'owner')
  assert.equal(await f.locator('.cw-log [data-activity-filter] option').count(),2)
  assert.equal(await p.locator('.cw-lens').count(),0)
  for(const [w,h] of [[830,740],[390,844],[720,470],[1140,790]]){
    await f.setViewportSize({width:w,height:h})
    await f.locator('[data-period="15"]').click()
    await f.locator('.cw-log[data-stream=live]').waitFor()
    await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    const result=await f.evaluate(()=>{
      const body=document.querySelector('.cw-log'),panel=body.getBoundingClientRect()
      const a=document.querySelector('.cw-scene').getBoundingClientRect()
      return [panel.x>=-1,panel.right<=innerWidth+1,body.scrollWidth<=body.clientWidth+1,a.bottom<=panel.top+1,panel.bottom<=innerHeight+1]
    })
    assert.deepEqual(result,[true,true,true,true,true],w+'x'+h)
    await capture(f,engine+'-pulse-finance-'+w)
  }
  await f.keyboard.press('Escape')
  await f.locator('.cw-log').waitFor({state:'detached'})
  assert.deepEqual(issues,[])
})
