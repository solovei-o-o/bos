// Exercise the production worker build against a local SQLite database.
// Every simulated Site identity has a separate loopback port and context.
import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {preview} from './preview.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const evidence=process.env.BOS_EVIDENCE
const button=(p,name)=>p.getByRole('button',{name,exact:true})
const field=(p,name)=>p.locator('[name="'+name+'"]')
const modal=p=>p.getByRole('dialog')
const ready=p=>p.locator('.desk').waitFor()
const settled=p=>modal(p).waitFor({state:'hidden'})
const send=async(p,text)=>{
 const box=p.locator('textarea[placeholder]')
 await box.fill(text)
 await p.locator('.send').click()
 await p.waitForFunction(()=>document.querySelector('.compose textarea')?.value==='')
}
const sync=async p=>{await p.reload();await ready(p)}
const go=async(p,name)=>{
 await p.locator('[data-nav="'+name+'"]:visible').first().click()
 await p.locator('.desk[data-route="'+name+'"]').waitFor()
}
const submit=async(p,act)=>{
 const d=modal(p)
 await button(d,act).click()
 await settled(p)
}
async function capture(p,name,delay=0){
 if(!evidence)return
 await mkdir(evidence,{recursive:true})
 await p.evaluate(()=>document.fonts.ready)
 if(delay)await p.waitForTimeout(delay)
 await p.screenshot({type:'jpeg',quality:87,path:join(evidence,name+'.jpg'),animations:'disabled'})
}
async function width(p,maxOverflow=1){
 const metrics=await p.evaluate(()=>{
   const root=document.documentElement
   return {width:root.clientWidth,overflow:root.scrollWidth-root.clientWidth,
    problem:Array.from(document.querySelectorAll('.view,.talk,.top,.bottom,.desk,.pane,.sheet[open],.compose,.write-zone,.section-head,.thread,.welcome,.form,.room-strip .grow')).filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2&&!n.matches('.room-strip .grow')).map(n=>[n.className,n.clientWidth,n.scrollWidth])}
 })
 assert(metrics.overflow<=maxOverflow,JSON.stringify(metrics))
 assert.deepEqual(metrics.problem,[],JSON.stringify(metrics))
}
async function scenario(t,browserName,fixture={}){
 const app=await preview(fixture)
 t.after(app.dispose)
 const isChrome=browserName==='chromium'
 const b=await (isChrome?chromium:webkit).launch(isChrome?{channel:'chrome',headless:true,args:['--disable-background-networking']}:{headless:true})
 const issues=[],pages=[]
 t.after(async()=>{
   if(!t.passed&&evidence)for(const {p,user} of pages){
     if(!p.isClosed()&&!await p.locator('textarea[readonly]').count())await capture(p,'failure-'+browserName+'-'+user).catch(()=>{})
   }
   await b.close()
 })
 const open=async(user,url='/',w=1390,h=870,locale='en-US')=>{
   const c=await b.newContext({viewport:{width:w,height:h},locale,reducedMotion:'reduce',hasTouch:w<720,isMobile:w<720,deviceScaleFactor:1})
   const p=await c.newPage()
   p.setDefaultTimeout(5500)
   pages.push({p,user})
   await c.route('**/*',r=>{
     const u=new URL(r.request().url())
     if(u.hostname==='127.0.0.1'||u.protocol==='blob:')return r.continue()
     if(u.hostname==='app.aio.tech'||u.hostname==='app.adspower.com')return r.fulfill({contentType:'text/html',body:'<b>Local third-party boundary</b>'})
     issues.push('external '+u.hostname)
     return r.abort()
   })
   p.on('pageerror',e=>issues.push(e.message))
   p.on('response',r=>{if(r.status()>=500)issues.push(r.status()+' '+r.url())})
   await p.goto(app.urls[user]+url)
   return p
 }
 const check=async()=>{
   for(const {p} of pages)if(!p.isClosed()){
    assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
    assert(!(await p.url()).includes('#join='))
   }
   assert.deepEqual(issues,[])
 }
 return {app,open,check}
}
for(const engine of ['chromium','webkit']){
 test(engine+' · blank install, invited roles, personal ChatGPT, single use, sign out, revocation and phone',async t=>{
   const {app,open,check}=await scenario(t,engine,{enter:true})
   const owner=await open('owner')
   await ready(owner)
   await width(owner)
   await capture(owner,engine+'-owner',610)
   if(engine==='chromium')assert.equal(await owner.locator('.peek canvas').count(),1)
   assert.equal(await owner.locator('.office-team .avatar').count(),1)
   assert.equal(await owner.locator('.side [data-nav],.side [data-office]').count(),9)
   await go(owner,'team')
   await button(owner,'Verify log').click()
   await owner.getByText(/Verified records/).waitFor()
   assert.equal(await owner.getByRole('button',{name:/Copy invitation/}).count(),2)
   await capture(owner,engine+'-invites')
   const url='/#join='+await app.code('buyer')
   const welcome=await open('unsigned',url,390,844)
   assert.equal(await welcome.getByRole('link',{name:'Continue with ChatGPT'}).getAttribute('href'),'/signin-with-chatgpt?return_to=%2Fjoin')
   await capture(welcome,engine+'-login')
   assert.equal(await welcome.evaluate(()=>document.cookie),'')
   const buyer=await open('buyer',url,390,844)
   await buyer.getByText('Media buyer',{exact:true}).waitFor()
   await capture(buyer,engine+'-accept')
   await button(buyer,'Accept invitation').click()
   await ready(buyer)
   await width(buyer)
   await capture(buyer,engine+'-buyer')
   assert.equal(await buyer.locator('.app-pair [data-nav]').count(),2)
   const visitor=await open('visitor',url)
   await visitor.getByText('Invitation required').waitFor()
   await width(visitor)
   const finance=await open('finance','/#join='+await app.code('finance'),1080,800)
   await button(finance,'Accept invitation').click()
   await ready(finance)
   await sync(owner)
   assert.equal(await owner.locator('.member-row').count(),3)
   assert.equal(await owner.getByRole('button',{name:/Copy invitation/}).count(),0)
   await go(finance,'team')
   assert.equal(await finance.getByRole('button',{name:/Revoke access|invitation/}).count(),0)
   await buyer.locator('.mobile-me').click()
   assert.match(await modal(buyer).locator('a').getAttribute('href'),/^\/signout-with-chatgpt/)
   await button(modal(buyer),'Close').click()
   await owner.locator('.member-row').filter({hasText:'Parker'}).getByRole('button',{name:'Revoke access'}).click()
   await submit(owner,'Revoke access')
   await buyer.reload()
   await buyer.getByText('Invitation required').waitFor()
   assert.equal((await app.me('finance')).me.role,'finance')
   await check()
 })
 test(engine+' · private question, checked handoff and a single record shared with the planner',async t=>{
   const {app,open,check}=await scenario(t,engine,{assign:true})
   const owner=await open('owner'),buyer=await open('buyer','/dot',390,844)
   await ready(owner)
   await send(owner,'QA — plan a review')
   await owner.getByText('Ready for Dot').waitFor()
   const call=async(name,args={})=>JSON.parse((await app.rpc('owner','/mcp',{id:7,jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}})).result.content[0].text)
   const inbox=await call('bos_dot_inbox')
   assert.deepEqual(inbox.questions.map(q=>q.question),['QA — plan a review'])
   await call('bos_dot_reply',{id:inbox.questions[0].id,answer:'Compare approved traffic against the tracker.',proposal:{type:'task',title:'Check attribution',priority:'focus'}})
   await sync(owner)
   await capture(owner,engine+'-dot')
   await owner.locator('.draft').click()
   const d=modal(owner)
   assert.equal(await field(d,'title').inputValue(),'Check attribution')
   assert.equal(await field(d,'priority').inputValue(),'focus')
   const id=(await app.me('buyer')).me.id
   await field(d,'assignee').selectOption(id)
   await field(d,'notes').fill('Reply with a summary.')
   await submit(owner,'Create')
   assert.equal(await owner.locator('button.draft').count(),0)
   const summary=await call('bos_my_work')
   assert.equal(summary.tasks.filter(x=>x.title==='Check attribution').length,1)
   assert.ok(!JSON.stringify(summary).includes('Compare approved traffic'))
   const assigned=await app.request('buyer','/api/bos/priorities')
   assert.equal(assigned.tasks.filter(x=>x.assignedToMe&&x.title==='Check attribution').length,1)
   const rewards=await app.request('buyer','/api/team/companion')
   assert.equal(assigned.progress.xp,rewards.progress.xp)
   assert.equal(assigned.progress.done,rewards.progress.done)
   await sync(buyer)
   assert.equal(await buyer.locator('.draft').count(),0)
   await check()
 })
 test(engine+' · quick expense shares one primary request with finance and ChatGPT',async t=>{
   const {app,open,check}=await scenario(t,engine,{assign:true})
   const p=await open('buyer','/dot',390,844)
   await ready(p)
   await p.locator('textarea[placeholder]').fill('/cost QA monthly fee')
   await p.locator('.send').click()
   const d=modal(p)
   assert.equal(await field(d,'title').inputValue(),'QA monthly fee')
   await field(d,'amount').fill('42.52')
   await field(d,'currency').selectOption('USD')
   await submit(p,'Create')
   const {rows}=await app.request('finance','/api/team/finance')
   assert.equal(rows.length,1)
   const {expenses}=await app.api('owner','tool',{name:'bos_my_work',input:{}})
   assert.equal(expenses.length,1)
   assert.equal(expenses[0].minorUnits,'4252')
   await app.request('owner','/api/team/finance',{action:'decide',id:rows[0].id,revision:rows[0].revision,state:'approved'})
   const approved=await app.request('buyer','/api/bos/priorities')
   assert.equal(approved.expenses[0].status,'approved')
   assert.equal(approved.expenses[0].id,rows[0].id)
   await check()
 })
 test(engine+' · quick message from a profile goes only to its chosen recipient',async t=>{
   const {app,open,check}=await scenario(t,engine,{assign:true})
   const p=await open('owner','/team')
   await p.locator('.member-row').filter({hasText:'Parker'}).getByRole('button').first().click()
   const d=modal(p)
   assert.equal(await field(d,'to').inputValue(),(await app.me('buyer')).me.id)
   await field(d,'text').fill('Private crosscheck')
   await d.locator('button[type=submit]').click()
   await settled(p)
   const room=await app.request('finance','/api/team/messages?room=general')
   assert.ok(!JSON.stringify(room).includes('Private crosscheck'))
   assert.equal(app.config.DB.sql.prepare("SELECT count(*) n FROM bos_item WHERE kind='chat'").get().n,0)
   await check()
 })
 test(engine+' · Ukrainian, Russian and Hebrew, personalized profile, compact phone and keyboard area',async t=>{
   const {app,open,check}=await scenario(t,engine,{seed:true})
   const p=await open('owner','/',390,844,'uk-UA')
   await ready(p)
   await capture(p,engine+'-phone-uk')
   await width(p)
   await p.locator('.compose textarea').focus()
   await p.setViewportSize({width:390,height:345})
   await p.waitForFunction(()=>document.querySelector('.desk').getBoundingClientRect().height<=345,null,{timeout:1200})
   const box=await p.locator('.compose').boundingBox()
   assert(box.y>=0&&box.y+box.height<=345,JSON.stringify(box))
   await p.setViewportSize({width:390,height:844})
   await p.locator('.mobile-me').click()
   await field(p,'name').fill('Alex QA')
   await modal(p).locator('select').first().selectOption('he')
   await width(p)
   await capture(p,engine+'-profile')
   await modal(p).locator('button[type=submit]').click()
   await settled(p)
   await p.locator('[dir=rtl] .desk').waitFor()
   await capture(p,engine+'-phone-he')
   await width(p)
   await go(p,'dot')
   await width(p)
   const current=await app.me('owner')
   assert.equal(current.me.name,'Alex QA')
   assert.equal(current.prefs.language,'he')
   await p.setViewportSize({width:320,height:630})
   await width(p)
   await p.locator('.mobile-me').click()
   await modal(p).locator('select').first().selectOption('ru')
   await modal(p).locator('button[type=submit]').click()
   await settled(p)
   await p.locator('html[lang=ru][dir=ltr]').waitFor()
   await width(p)
   await check()
 })
}
