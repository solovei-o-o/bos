// Synthetic users only. The offline exercise has no account or access to a company.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
import {mkdir,readFile,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {lessonFile,officeEntry} from './build.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const env=process.env,quick=!!env.BOS_LESSON_QUICK
const words=JSON.parse(await readFile(new URL('./first.json',import.meta.url),'utf8'))
for(const origin of ['http://example.org','https://user@example.org','https://example.org/secret','https://example.org/#private',
 'https://example.org?token=a','javascript:void(0)','https://example.org/../'])assert.throws(()=>officeEntry(origin))
assert.equal(officeEntry(),'')
assert.equal(officeEntry('https://office.example.org:9443/'),'https://office.example.org:9443/crm?view=space&mode=cloud&scene=orbit&desk=thread')
const temp=await mkdtemp(join(tmpdir(),'bos-lesson-'))
const out=env.BOS_EVIDENCE||temp
try {
const file=join(temp,'Перший день.html')
await writeFile(file,lessonFile('https://office.example.org'))
const neutral=join(temp,'No login.html')
await writeFile(neutral,lessonFile())
const url=pathToFileURL(file).href
await mkdir(out,{recursive:true})
const durations=[]
for (const engine of (env.BOS_LESSON_ENGINES||'chromium webkit').split(' ')){
 const b=await (engine==='chromium'?chromium:webkit).launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
 const errors=[],network=[]
 try{
 for (const [locale,w,h] of (quick?[['uk',1392,832]]:[['uk',1440,900],['en',1080,745],['ru',875,795],['he',1352,808]])){
  const c=await b.newContext({offline:true,viewport:{width:w,height:h},reducedMotion:env.BOS_LESSON_MOTION?'no-preference':'reduce'})
  const p=await c.newPage()
  // WebKit's Playwright screenshot inserts a stylesheet blocked by this file's CSP.
  const capture=async (name,on=!!env.BOS_EVIDENCE&&engine==='chromium')=>{if(on)await p.screenshot({caret:'initial',path:join(out,engine+'-'+locale+'-'+name+'.png')})}
  p.setDefaultTimeout(5800)
  p.on('request',req=>{if(/^https?:/.test(req.url()))network.push(new URL(req.url()).host)})
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,149))})
  p.on('pageerror',err=>errors.push(err.message.slice(0,102)))
  const click=key=>p.locator(key).click({timeout:3800})
  const press=key=>p.keyboard.press(key)
  const scene=async step=>p.locator('main[data-step="'+step+'"]').waitFor()
  const active=async step=>{
   await p.locator('#learn .leg:nth-child('+step+')[aria-current="step"]').waitFor()
   await p.waitForFunction(()=>{const el=document.querySelector('[data-teaching]');if(!el)return false;const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2))},undefined,{timeout:3200})
   const actual=await p.evaluate(()=>{
     const mark=document.querySelector('[data-teaching]')
     const active=document.querySelector('.leg[aria-current]')
     if(!mark||!active)return {ok:false,stage:document.querySelector('main')?.getAttribute('data-step')}
     const bound=mark.getBoundingClientRect()
     const right=document.elementFromPoint(bound.left+bound.width/2,bound.top+bound.height/2)
     return {ok:!!right&&mark.contains(right),tag:mark.id||mark.outerHTML.slice(0,78),occlusion:right?.tagName,
      box:[bound.x,bound.y,bound.width,bound.height].map(Math.round),help:document.querySelector('#hint').getBoundingClientRect().bottom}
   })
   assert(actual.ok,JSON.stringify(actual))
   assert(actual.help<=h,JSON.stringify(actual))
  }
  try{
   const begin=Date.now()
   await p.goto(url+'#'+locale)
   await p.locator('main[data-status=ready]').waitFor()
   await p.locator('button[data-role="0"]:enabled').waitFor()
   await p.waitForTimeout(420)
   durations.push([engine,locale,Date.now()-begin])
   await capture('home')
   assert.equal(await p.locator('html').getAttribute('dir'),locale==='he'?'rtl':'ltr')
   assert.equal(await p.locator('[data-role]').count(),4)
   assert.ok(await p.locator('#rank').evaluate(el=>el.ariaLabel.startsWith(el.textContent)))
   assert.equal(await p.locator('canvas').count(),1)
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false)
   for(let role=0;role<4;role++){
    if(role)await click('#change')
    await click('[data-role="'+role+'"]')
    await scene([4,3,5,6][role])
    await p.waitForTimeout(150)
    await active(1)
    if(role===0){
     await capture('begin')
     await click('[data-cue="1"]')
     await scene(2)
     await click('#hint')
     await scene(4)
     await active(1)
     await press('d')
     await active(2)
     await capture('chart')
     await click('[data-series="1"]')
     await active(3)
     await press('v')
     await active(4)
     await click('[data-series="2"]')
    }else if(role===1){
     await click('[data-teaching]')
     await active(2)
     await click('#angle')
     await active(3)
     await press('Escape')
     await click('#hint')
     await active(3)
     await capture('restored')
     await click('[data-series="1"]')
     await active(4)
     await click('[data-series="0"]')
    }else if(role===2){
     await press('t')
     await active(2)
     await capture('thread')
     await click('[data-jump="4"]')
     await active(3)
     await press('g')
     await p.waitForTimeout(580)
     await active(4)
     await capture('gallery')
     await click('[data-application="plan"]')
    }else{
     await click('[data-teaching]')
     await active(2)
     await click('[data-jump="5"]')
     await active(3)
     await press('ArrowRight')
     await active(4)
     await capture('decision')
     await click('#revise')
    }
    await p.locator('[data-answer="0"]').waitFor()
    const right=words[locale].quiz[role][2]
    await click('[data-answer="'+(right+1)%3+'"]')
    await p.locator('[data-retry]').waitFor()
    assert.equal(await p.locator('.go').count(),0)
    await click('[data-answer="'+right+'"]')
    await p.locator('.won').waitFor()
    assert.equal(await p.locator('a.go').getAttribute('href'),'https://office.example.org/crm?view=space&mode=cloud&scene=orbit&desk=thread')
    if(role===3)await capture('finish')
    assert.equal(await p.locator('canvas').count(),1)
   }
   await click('#restart');await active(1)
   await click('#hide');await click('#peek');await active(1)
   if(locale==='uk'){
     await p.selectOption('#lang-choice','en')
     await p.locator('html[lang=en] [data-role="1"]:enabled').waitFor()
     assert.equal(await p.locator('[data-role="1"]').innerText(),words.en.roles[1])
   }
   assert.deepEqual(network,[])
   assert.deepEqual(errors,[])
   console.log(engine,locale,'4 roles and recovery verified on one canvas, zero external requests')
  }catch(e){await capture('error',true);console.log(errors.slice(-3),network);console.log('progress',await p.locator('#train').innerText().catch(()=>'?'));throw e}
  finally{await c.close()}
 }
 // Exercise the neutral file on desktops with hardware rendering disabled.
 const reader=await b.newPage({offline:true,reducedMotion:'reduce'})
 reader.setDefaultTimeout(4800)
 reader.on('pageerror',err=>errors.push(err.message))
 reader.on('request',req=>{if(/^https?:/.test(req.url()))network.push(new URL(req.url()).host)})
 await reader.addInitScript(()=>{
   const origin=HTMLCanvasElement.prototype.getContext
   HTMLCanvasElement.prototype.getContext=function(type,...args){
     return type.startsWith('webgl')?null:origin.call(this,type,...args)
   }
 })
 await reader.goto(pathToFileURL(neutral).href+'#uk')
 const exercise=reader.locator('#learn')
 await exercise.locator('button[data-role="0"]:enabled').waitFor()
 for(const [lang,width,height] of [['uk',1100,765],['en',680,513],['he',370,610],['ru',930,554]]){
   await reader.setViewportSize({width,height})
   if(lang!=='uk')await exercise.locator('#lang-choice').selectOption(lang)
   await reader.locator('html[lang='+lang+'] .reading #learn').waitFor()
   for(let role=0;role<4;role++){
     if(role)await exercise.locator('#change').click()
     await exercise.locator('[data-role="'+role+'"]').click()
     assert.ok((await exercise.innerText()).includes(words[lang].cases[role]))
     if(env.BOS_EVIDENCE&&engine==='chromium'&&role===0)await reader.screenshot({path:join(out,'case-'+lang+'.png')})
     await exercise.locator('#review-case').click()
     await exercise.locator('[data-answer="'+words[lang].quiz[role][2]+'"]').click()
     await exercise.locator('.won').waitFor()
     assert.equal(await reader.locator('a[href]').count(),0)
     assert.equal(await exercise.evaluate(e=>e.scrollWidth-e.clientWidth<=1&&e.clientHeight>180),true)
   }
 }
 assert.deepEqual(network,[])
 assert.deepEqual(errors,[])
 await reader.close()
 console.log(engine,'16 text exercises, no login, no requests')
 }finally{await b.close()}
}
console.log('init',JSON.stringify(durations))
} finally {await rm(temp,{recursive:true,force:true})}
