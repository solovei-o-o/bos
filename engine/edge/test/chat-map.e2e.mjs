import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const scene='/crm?view=dot'
const proof=process.env.BOS_EVIDENCE
async function capture(p,name){
  if(!proof||p.isClosed())return
  await mkdir(proof,{recursive:true})
  await p.screenshot({path:join(proof,name+'.png'),animations:'disabled'})
}

for(const engine of ['chromium','webkit'])test(engine+' · the live chat map follows real work, respects roles and never replays mutations',async t=>{
  const lab=await office({dot:true})
  const log=(role,event)=>lab.request(role,'/api/bos/work',{action:'record',event,requestId:randomUUID()})
  const stats=role=>lab.request(role,'/api/bos/workspace-activity',{minutes:60})
  const b=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
  const pages=[],issues=[],writes=[]
  t.after(async()=>{
    try{
      if(!t.passed)for(const [i,p] of pages.entries())await capture(p,engine+'-map-err'+i).catch(()=>{})
      for(const p of pages)await p.unrouteAll({behavior:'ignoreErrors'})
    }finally{await b.close();await lab.dispose()}
  })
  async function open(who,locale){
    const c=await b.newContext({locale,viewport:{width:1440,height:908},reducedMotion:'reduce'})
    const p=await c.newPage()
    pages.push(p)
    p.setDefaultTimeout(9000)
    p.on('pageerror',err=>issues.push(err.message))
    await c.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.pathname==='/api/act'||u.pathname==='/api/bos/work'&&req.postDataJSON()?.action!=='record')writes.push(u.pathname)
      if(u.origin===lab.urls[who]||u.protocol==='blob:')return r.continue()
      issues.push('Unexpected request '+u.origin)
      return r.abort()
    })
    await p.goto(lab.urls[who]+scene,{waitUntil:'domcontentloaded'})
    await p.locator('.desk[data-route=dot]').waitFor()
    await p.locator('.instant[data-mode=live]').waitFor()
    await p.locator('.peek canvas').waitFor()
    await p.locator('.floor .station[data-place=dot]').waitFor()
    return p
  }
  async function check(p){
    const result=await p.evaluate(()=>{
      const view=document.querySelector('.desk')
      const composer=document.querySelector('.compose textarea').getBoundingClientRect()
      const shelf=document.querySelector('.today')
      const pins=Array.from(document.querySelectorAll('.floor [data-place]'))
      const visible=pins.every(btn=>{
        const {x,y,width,height}=btn.getBoundingClientRect()
        return btn.contains(document.elementFromPoint(x+width/2,y+height/2))
      })
      return [view.scrollWidth<=view.clientWidth+1,shelf.scrollWidth<=shelf.clientWidth+1,
        composer.y+composer.height<=innerHeight+1,visible]
    })
    assert.deepEqual(result,[true,true,true,true],JSON.stringify(p.viewportSize()))
  }
  await lab.act('buyer','ask',{text:'NEVER_FORWARD_TO_ACTIVITY'})
  await lab.act('owner','task',{title:'Синтетична перевірка денної звірки'})
  await log('finance','finance.open')
  const p=await open('owner','uk-UA')
  const box=p.locator('.personal textarea')
  const privateText='Тестова чернетка для автора'
  await box.fill(privateText)
  await capture(p,engine+'-map-open')
  await check(p)
  assert.equal(await p.locator('.floor .station:visible').count(),7)
  const hour=p.locator('.welcome-dot [data-bos=catch-up]')
  assert.equal(await p.locator('.welcome-dot .item').count(),0)
  await hour.click()
  await p.locator('[data-summary=team] [data-summary-period="60"][aria-pressed=true]').waitFor()
  await p.locator('[data-summary-close]').click()
  assert.equal(await box.inputValue(),privateText)
  await hour.waitFor()
  for(let i=0;i<14;i++)await log('buyer',i%2?'planning.open':'calendar.open')
  const baseline=(await stats('owner')).total
  await p.locator('.instant [data-total="'+baseline+'"]').waitFor()
  const before=Date.now()
  await log('buyer','aio.campaigns')
  const row=p.locator('.moment[data-step="aio.campaigns"]')
  await row.waitFor()
  t.diagnostic('Second seat → live chat '+(Date.now()-before)+'ms')
  await row.click()
  await p.locator('.peek [data-pulse=replay][data-room=traffic]').waitFor()
  const frozen=await p.locator('.instant [data-total]').getAttribute('data-total')
  await log('buyer','adspower.open')
  await p.locator('.back-live').filter({hasText:String(+frozen+1)}).waitFor()
  assert.equal(await p.locator('.instant [data-total]').getAttribute('data-total'),frozen)
  assert.equal(await box.inputValue(),privateText)
  assert.doesNotMatch(await p.locator('.desk').innerText(),/NEVER_FORWARD/)
  await p.locator('.instant [data-page=earlier]').click()
  await p.locator('.instant [data-page-start="13"]').waitFor()
  assert.equal(await p.locator('.instant .moment').count(),+frozen-12)
  await capture(p,engine+'-map-older')
  await p.locator('.instant [data-page=later]').click()
  await p.locator('.instant [data-page-start="1"]').waitFor()
  assert.equal(await box.inputValue(),privateText)
  await p.locator('.back-live').click()
  await p.locator('.moment[data-step="adspower.open"]').waitFor()
  assert.equal(+(await p.locator('.instant [data-total]').getAttribute('data-total')),(await stats('owner')).total)
  await box.fill('/activity 2h')
  await box.press('Enter')
  assert.equal(await box.inputValue(),'/activity 2h')
  assert.equal(await p.locator('.compose .send').isDisabled(),true)
  await p.locator('.commands button').filter({hasText:'/activity 8h'}).click()
  assert.equal(await box.inputValue(),'/activity 8h')
  await box.press('Enter')
  await p.locator('[data-summary=team] [data-summary-period="480"][aria-pressed=true]').waitFor()
  assert.equal(await p.locator('[data-summary-total]').textContent(),await p.locator('.instant [data-total]').getAttribute('data-total'))
  assert.equal(await box.inputValue(),'')
  await capture(p,engine+'-activity-summary')
  const filter=p.locator('.instant [data-activity-filter]')
  const buyerCount=(await stats('buyer')).total
  await filter.selectOption({label:'Parker'})
  await p.locator('[data-summary=team] [data-summary-total="'+buyerCount+'"]').waitFor()
  assert.equal(+(await p.locator('.instant [data-total]').getAttribute('data-total')),buyerCount)
  await capture(p,engine+'-filter-buyer')
  await filter.selectOption('agent')
  await p.locator('[data-summary=team] [data-summary-total="0"]').waitFor()
  await filter.selectOption('')
  await p.locator('[data-summary=team] [data-summary-total="'+(await stats('owner')).total+'"]').waitFor()
  await p.locator('[data-summary-play]').click()
  await p.locator('.instant[data-mode=replay]').waitFor()
  await p.locator('[data-summary-period="60"]').click()
  await p.locator('[data-summary=team] [data-summary-period="60"][aria-pressed=true]').waitFor()
  await p.locator('[data-summary-close]').click()
  await p.locator('.thread-pulse').waitFor({state:'detached'})
  await box.fill(privateText)
  await p.locator('[data-place=traffic]').click({button:'right'})
  await p.locator('.quick-station[data-station=traffic]').waitFor()
  await p.locator('.zoom-cover').click()
  await p.locator('.peek[data-wide=true]').waitFor()
  await capture(p,engine+'-map-region')
  await p.locator('[data-place=dot]').click()
  assert.equal(await box.evaluate(n=>document.activeElement===n),true)
  assert.equal(await box.inputValue(),privateText)
  await box.press('Escape')
  await p.locator('.quick-station').waitFor({state:'detached'})
  assert.deepEqual(writes,[])
  const f=await open('finance','he-IL')
  assert.equal(await f.locator('.instant [data-activity-filter] option').count(),2)
  assert.equal(await f.locator('html').getAttribute('dir'),'rtl')
  assert.equal(await f.locator('[data-place=traffic],[data-place=leads]').count(),0)
  assert.doesNotMatch(await f.locator('.instant').innerText(),/AIO|AdsPower|NEVER_FORWARD/)
  await capture(f,engine+'-map-rtl')
  const ask=f.locator('.compose textarea')
  await ask.fill('/')
  await f.locator('.commands button').filter({hasText:'/activity'}).click()
  await f.locator('[data-summary=mine]').waitFor()
  assert.equal(await f.locator('[data-summary-area=traffic]').count(),0)
  assert.doesNotMatch(await f.locator('[data-summary=mine]').innerText(),/AIO|AdsPower|NEVER_FORWARD/)
  await capture(f,engine+'-personal-activity')
  await f.locator('[data-summary-close]').click()
  for(const [w,h] of [[1220,764],[1080,800],[930,642]]){
    await f.setViewportSize({width:w,height:h})
    await f.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))))
    await check(f)
  }
  await capture(f,engine+'-map-930')
  // Typical desktop split with Codex in the other half. All pins must
  // remain interactive and the active draft must survive resizing.
  for(const view of [p,f]){
    for(const width of [884,804]){
      await view.setViewportSize({width,height:738})
      await view.evaluate(()=>document.fonts.ready)
      await view.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))))
      await check(view)
      assert.ok(await view.locator('.personal textarea').isVisible())
      assert.ok(await view.locator('.peek canvas').isVisible())
      assert.equal(await view.evaluate(()=>{
        const chat=document.querySelector('.personal'),send=document.querySelector('.compose .send')
        const r=send.getBoundingClientRect()
        return [chat.scrollWidth<=chat.clientWidth+1,send.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))].every(Boolean)
      }),true)
      await capture(view,engine+'-split-'+(view===p?'owner':'finance')+'-'+width)
    }
  }
  await p.setViewportSize({width:1440,height:875})
  assert.ok(await p.locator('.side > .bos-portal').isVisible())
  await p.locator('.side [data-nav=team]').click()
  const parker=p.locator('.member-row').filter({hasText:'Parker'}).locator('.person-log')
  await parker.waitFor()
  await capture(p,engine+'-team-actions')
  await parker.click()
  await p.locator('[data-summary=team] [data-summary-total="'+(await stats('buyer')).total+'"]').waitFor()
  assert.equal(await filter.locator('option:checked').textContent(),'Parker')
  assert.equal(await box.inputValue(),privateText)
  // A roster change must also stop a filtered replay in another signed tab.
  await p.locator('[data-summary-play]').click()
  await p.locator('.instant[data-mode=replay]').waitFor()
  const suspended=Date.now(),buyer=await filter.inputValue()
  assert.equal(buyer,(await lab.me('buyer')).me.id)
  await lab.act('owner','revoke',{id:buyer})
  await filter.locator('option').filter({hasText:'Parker'}).waitFor({state:'detached'})
  await p.locator('.instant[data-mode=live]').waitFor()
  assert.equal(await filter.inputValue(),'')
  assert.doesNotMatch(await p.locator('.instant').innerText(),/Parker/)
  assert.equal(await box.inputValue(),privateText)
  const removalMs=Date.now()-suspended
  t.diagnostic('Removed member → stopped focused replay in '+removalMs+'ms')
  assert.ok(removalMs<5500,'A selected member must not remain on screen for an idle polling cycle')
  assert.deepEqual(issues,[])
})
