import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {office} from './preview.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const evidence=process.env.BOS_EVIDENCE
async function capture(p,name){
 if(!evidence||p.isClosed()||await p.locator('textarea[readonly]').count())return
 await mkdir(evidence,{recursive:true})
 await p.evaluate(()=>document.fonts.ready)
 await p.screenshot({type:'jpeg',quality:87,animations:'disabled',path:join(evidence,name+'.jpg')})
}
async function example(t,name){
 const lab=await office()
 const chrome=name==='chromium'
 const browser=await (chrome?chromium:webkit).launch(chrome?{channel:'chrome',headless:true,args:['--disable-background-networking']}:{headless:true})
 const failures=[],pages=[]
 t.after(async()=>{
   try{
     if(!t.passed)for(const {p,role} of pages)await capture(p,'failure-'+role+'-'+name).catch(()=>{})
   }finally{await browser.close();await lab.dispose()}
 })
 const open=async(role,path='/',phone=false,locale='en-US')=>{
   const ctx=await browser.newContext({locale,viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone,deviceScaleFactor:1,reducedMotion:'reduce'})
   const p=await ctx.newPage(),url=lab.urls[role]
   p.setDefaultTimeout(9500)
   pages.push({p,role})
   await ctx.route('**/*',route=>{
     const u=new URL(route.request().url())
     if(u.origin===url||u.protocol==='blob:')return route.continue()
     if(u.origin==='https://app.aio.tech'||u.origin==='https://app.adspower.com')return route.fulfill({contentType:'text/html',body:'<b>Test access handoff</b>'})
     failures.push('Unexpected external request '+u.hostname)
     return route.abort()
   })
   p.on('pageerror',e=>failures.push(String(e)))
   p.on('response',r=>{if(r.status()>=400)failures.push(r.status()+' '+new URL(r.url()).pathname)})
   await p.goto(url+path,{waitUntil:'domcontentloaded'})
   return p
 }
 const check=async p=>{
   await p.waitForTimeout(200)
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),'Page scrolls horizontally')
   assert.deepEqual(failures,[])
 }
 const mcp=async (who,name,args={})=>{
   const q=await lab.rpc(who,'/mcp',{jsonrpc:'2.0',method:'tools/call',id:4,params:{name,arguments:args}})
   assert.ok(!q.result.isError)
   return JSON.parse(q.result.content[0].text)
 }
 return {lab,open,check,mcp}
}
for(const engine of ['chromium','webkit']){
 test(engine+' · Core, roles, private Dot over 3D and an approved draft reaching the buyer',async t=>{
   const {lab,open,check,mcp}=await example(t,engine)
   const p=await open('owner')
   await p.locator('.desk').waitFor()
   assert.equal(await p.locator('.side [data-nav=aio],.side [data-nav=adspower]').count(),2)
   await p.locator('[data-office="suite"]:visible').first().click()
   await p.locator('[data-bos=invite]').waitFor()
   assert.doesNotMatch(await p.locator('body').innerText(),/Trading|Sample data|\bDEMO\b/i)
   await capture(p,engine+'-core')
   await p.locator('[data-bos=invite]').click()
   const sidebar=p.locator('.bos-sidecar')
   const frame=p.frameLocator('.bos-sidecar iframe')
   await frame.locator('.member-row').first().waitFor()
   assert.equal(await frame.locator('.member-row').count(),3)
   await sidebar.locator('[data-bos=minimize]').click()
   await p.goto(lab.urls.owner+'/crm?view=space',{waitUntil:'domcontentloaded'})
   await p.locator('[data-dest="assistant"]:visible').first().waitFor()
   await p.locator('[data-dest="assistant"]:visible').first().click()
   await frame.locator('.desk[data-route=dot]').waitFor()
   assert.equal(await p.locator('canvas:visible').count()>0||await p.locator('.b3-stage').isVisible(),true)
   await sidebar.locator('[data-bos=minimize]').click()
   await p.keyboard.press('Control+j')
   await sidebar.waitFor()
   await sidebar.locator('[data-bos=minimize]').click()
   const prompt='QA check the weekly report'
   await p.locator('.b3-console textarea').fill(prompt)
   await p.locator('.b3-console [data-ba=go]').click()
   await frame.getByText(prompt,{exact:true}).waitFor()
   const inbox=await mcp('owner','bos_dot_inbox')
   assert.deepEqual(inbox.questions.map(x=>x.question),[prompt])
   assert.ok(!inbox.work)
   assert.deepEqual((await mcp('buyer','bos_dot_inbox')).questions,[])
   await mcp('owner','bos_dot_reply',{id:inbox.questions[0].id,answer:'Review data quality first.',proposal:{type:'task',title:'QA inspect campaign',priority:'focus'}})
   await frame.locator('.draft').waitFor({timeout:14000})
   assert.equal((await mcp('buyer','bos_my_work')).tasks.length,0)
   await capture(p,engine+'-space-dot')
   await frame.locator('.draft').click()
   const form=frame.locator('dialog form')
   await form.locator('[name=assignee]').selectOption((await lab.me('buyer')).me.id)
   await form.locator('button[type=submit]').click()
   await frame.locator('.draft.applied').waitFor()
   await sidebar.locator('[data-bos=minimize]').click()
   assert.equal((await mcp('buyer','bos_my_work')).tasks.length,1)
   assert.match(p.url(),/view=space/)
   await check(p)
   const buyer=await open('buyer','/tasks',true)
   await buyer.getByText('QA inspect campaign',{exact:true}).first().waitFor()
   assert.match(buyer.url(),/view=plan/)
   await check(buyer)
   await capture(buyer,engine+'-buyer-plan')
   const finance=await open('finance','/',true,'he-IL')
   await finance.locator('.desk').waitFor()
   assert.equal(await finance.locator('html').getAttribute('dir'),'rtl')
   assert.equal(await finance.locator('[data-nav=aio],[data-nav=adspower]').count(),0)
   await check(finance)
   await capture(finance,engine+'-finance-rtl')
 })
 test(engine+' · Desktop tool entry points, mobile payments, journal and vault',async t=>{
   const {lab,open,check}=await example(t,engine)
   const buyer=await open('buyer')
   await buyer.locator('[data-nav=aio]:visible').first().click()
   await buyer.locator('iframe[src^="https://app.aio.tech/app/"]').waitFor()
   await check(buyer)
   await buyer.goto(lab.urls.buyer+'/crm?view=adspower')
   const login=buyer.locator('[data-open-outside]')
   await login.waitFor()
   assert.equal(await login.getAttribute('href'),'https://app.adspower.com/login')
   assert.equal(await login.getAttribute('target'),'_blank')
   assert.equal(await buyer.locator('iframe[src*="adspower.com"]').count(),0)
   await check(buyer)
   const phone=await open('buyer','/',true)
   await phone.locator('.welcome-dot .chips button').last().click()
   const form=phone.locator('dialog form')
   await form.locator('[name=title]').fill('QA creative pack')
   await form.locator('[name=amount]').fill('98.50')
   await form.locator('button[type=submit]').click()
   await form.waitFor({state:'hidden'})
   const finance=await open('finance','/finance',true)
   await finance.getByText(/QA creative pack/).first().waitFor()
   await check(finance)
   await capture(finance,engine+'-finance')
   const planned=await lab.request('owner','/api/team/finance')
   assert.equal(planned.rows.length,1)
   assert.equal(planned.rows[0].amount,'9850')
   const owner=await open('owner','/crm?view=locker')
   await owner.locator('input[name=phrase]').waitFor()
   await check(owner)
   assert.ok((await lab.api('owner','integrity')).count>=4)
 })
}

test('The owner can review a patch and apply it in a clean checkout without sending anything to Dot',async t=>{
 const {open,check,mcp}=await example(t,'chromium')
 const page=await open('owner','/crm?view=suite')
 await page.locator('[data-bos=development]').click()
 await page.locator('.bd-server select').selectOption('space')
 const path='app/components/team/space/layout.ts'
 const src=page.locator('.bd-source[aria-label="'+path+'"]')
 const before=await src.inputValue()
 const after='// Synthetic revision\n'+before
 const changes={summary:'Check scene',edits:[{before,after}]}
 await page.locator('[data-dev=proposal]').fill(JSON.stringify(changes))
 await page.locator('[data-dev=review]').click()
 await page.locator('[data-dev=diff]').waitFor()
 await page.locator('[data-dev=stage]').click()
 await page.locator('[data-dev=download]').waitFor()
 await page.reload()
 await page.locator('.bd-server select').selectOption('space')
 const wait=page.waitForEvent('download')
 await page.locator('[data-dev=download]').click()
 const download=await wait
 assert.ok(download.suggestedFilename().endsWith('.patch'))
 const patch=await download.path()
 const cwd=await mkdtemp(join(tmpdir(),'bos-patch-'))
 t.after(()=>rm(cwd,{recursive:true,force:true}))
 await mkdir(join(cwd,'app/components/team/space'),{recursive:true})
 await writeFile(join(cwd,path),before)
 const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null',...args],{cwd,stdio:'pipe'})
 git('init','-q')
 git('add',path)
 git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','Fixture')
 assert.equal(git('status','--porcelain').length,0)
 git('apply','--check',patch)
 git('apply',patch)
 assert.equal(await readFile(join(cwd,path),'utf8'),after)
 assert.equal(await src.inputValue(),before)
 await src.evaluate(el=>{el.focus();el.setSelectionRange(0,25)})
 await page.locator('[data-dev=ask]').click()
 const frame=page.frameLocator('.bos-sidecar iframe')
 const input=frame.locator('textarea:visible').first()
 await frame.locator('.desk[data-route=dot]').waitFor()
 await input.evaluate(el=>new Promise((resolve,reject)=>{
   let n=0
   const check=()=>el.value?resolve():++n>80?reject(Error('Empty request')):setTimeout(check,35)
   check()
 }))
 const prompt=await input.inputValue()
 assert.ok(prompt.includes(path)&&prompt.includes(before.slice(0,25))&&!prompt.includes(before))
 assert.deepEqual((await mcp('owner','bos_dot_inbox')).questions,[])
 await check(page)
})

test('Server desks use the bOS release and distinguish an unconfigured phone service',async t=>{
 const {open,check}=await example(t,'chromium')
 const p=await open('owner','/admin?tab=telephony')
 const note=p.locator('[data-bos=phone-setup]')
 await note.waitFor()
 await p.waitForFunction(()=>document.querySelector('[data-bos=phone-setup]')?.textContent.includes('VoiceMOM'))
 assert.equal(await p.locator('p.ch-note').count(),0)
 await note.locator('button').click()
 await p.waitForURL(/phone=settings/)
 await check(p)
 const manager=await open('owner','/manager?tab=leads')
 await manager.locator('.desk-release').waitFor()
 assert.match(await manager.locator('.desk-release').innerText(),/7\.7\.7/)
 await check(manager)
})
