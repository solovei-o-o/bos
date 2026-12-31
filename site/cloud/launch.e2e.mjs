import {createRequire} from 'node:module'
import {mkdir,mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {createServer} from 'node:net'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const browsers=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')
const base='http://127.0.0.1:4632',dir=process.env.BOS_EVIDENCE
await mkdir(dir,{recursive:true})
const dest=resolve(process.argv[2])
// Check only a locally built portal, never an arbitrary running server.
const probe=createServer()
probe.listen(4632,'127.0.0.1')
await once(probe,'listening')
await new Promise(r=>probe.close(r))
const hash=async p=>createHash('sha256').update(await readFile(join(dest,p))).digest('hex')
assert.equal(await hash('wrangler.jsonc'),'3026f8a6b10a5df0b3c6eb7b1ea32c38daf0ca6e29124a25430c5933d30707d9')
// The signed legacy build stays frozen. The reviewed registry of public files
// is generated for each release, so pin the assembled verifier out of band.
assert.match(process.env.BOS_VERIFIER_SHA256||'',/^[a-f0-9]{64}$/)
assert.equal(await hash('verify.mjs'),process.env.BOS_VERIFIER_SHA256)
const op=spawn(process.execPath,['site/node_modules/wrangler/bin/wrangler.js','dev','--local','--config',join(dest,'wrangler.jsonc'),'--port','4632','--ip','127.0.0.1','--show-interactive-dev-session=false','--persist-to',join(dir,'local')],{stdio:['ignore','pipe','pipe'],detached:true,env:{...process.env,WRANGLER_SEND_METRICS:'false',CI:'true'}})
let trace=''
for(const pipe of [op.stdout,op.stderr])pipe.on('data',d=>trace+=d)
const errors=[]
async function checkKits(page,lang,prefix,browserName){
  const files=['server','codex','openclaw','hermes','qwencode']
  await page.setViewportSize({width:1440,height:960})
  await page.locator('.hero a[href="#local"]').click()
  assert.match(await page.locator('#local .owner-cloud strong').textContent(),/BitLaunch \+ Vast\.ai/)
  const ownerLink='/install/x/'+(lang==='uk'?'':'#'+lang)
  for(const link of ['.hero a.x-install','#local .owner-cloud a']){
    assert.equal(await page.locator(link).getAttribute('href'),ownerLink)
  }
  const pin=(await readFile(join(dest,'public/cloud/files/release-key.sha256'),'utf8')).trim()
  for(const name of files){
    const file=name==='server'?'Workspace-bOS-10.4.0-server.tar.gz':'bOS-10.4.0-'+name+'.tar.gz'
    const tab=page.locator('#tab-'+name),pane=page.locator('#kit-'+name)
    await tab.click()
    assert.equal(await page.locator('.kit-item:visible').count(),1)
    assert.equal(await page.locator('.kit-menu [aria-selected=true]').count(),1)
    assert.equal(await tab.getAttribute('aria-selected'),'true')
    assert.equal(new URL(page.url()).hash,'#kit-'+name)
    assert.equal(await pane.locator('a[download]').getAttribute('href'),'/cloud/files/'+file)
    assert.equal(await page.locator('nav [hreflang=en]').evaluate(n=>n.hash),'#kit-'+name)
    const box=pane.locator('#first-'+name)
    await box.locator('..').locator('summary').click()
    await pane.locator('[aria-controls="first-'+name+'"]').click()
    const content=await box.inputValue()
    assert.equal(await page.evaluate(()=>window.__text),content)
    assert(content.includes(file)&&content.includes(pin))
    assert(content.includes(await hash('public/cloud/files/'+file)))
    assert(content.includes(name==='server'?'node launch.mjs up':'node start.mjs up'))
    assert(!/\bsudo\b|\bcurl\b|\bsu -/.test(content))
    assert(content.indexOf('SHA-256 mismatch')<content.indexOf('tar -xzf'))
    const second=await pane.locator('#again-'+name).inputValue()
    assert(second.includes(pin)&&!second.includes('tar -xzf'))
    if(lang==='uk'&&browserName==='chromium'){
      const path=join(dir,'commands')
      await mkdir(path,{recursive:true})
      for(const [which,body] of [['first',content],['again',second]])
        await writeFile(join(path,which+'-'+name+'.sh'),body+'\n',{mode:0o600})
    }
    await box.locator('..').locator('summary').click()
    if(name==='server'||name==='openclaw'){
      await page.locator('#local').evaluate(n=>n.scrollIntoView())
      if(lang==='uk'||lang==='he')await page.screenshot({path:join(dir,'kit-'+name+'-'+lang+'-'+browserName+'.png')})
    }
    for(const width of [1440,940,380]){
      await page.setViewportSize({width,height:900})
      const fits=await pane.evaluate(n=>document.documentElement.scrollWidth<=innerWidth+1&&n.getBoundingClientRect().right<=innerWidth+1)
      assert(fits,[browserName,name,lang,width].join('/'))
    }
    await page.setViewportSize({width:1440,height:960})
  }
  const tabs=page.locator('.kit-menu')
  for(let i=0;i<3;i++){
    await page.setViewportSize({width:380,height:900})
    await page.locator('#tab-qwencode').press('Home')
    await page.locator('#tab-server[aria-selected=true]').waitFor()
    assert.equal(await tabs.getAttribute('aria-orientation'),'horizontal')
    await page.keyboard.press(lang==='he'?'ArrowLeft':'ArrowRight')
    await page.locator('#tab-codex:focus').waitFor()
    await page.setViewportSize({width:1440,height:960})
    await page.locator('#tab-codex').press('Home')
    await page.locator('#tab-server[aria-selected=true]').waitFor()
    assert.equal(await tabs.getAttribute('aria-orientation'),'vertical')
    await page.keyboard.press('ArrowDown')
    await page.locator('#kit-codex:visible').waitFor()
    await page.locator('#tab-codex:focus').waitFor()
  }
  await page.goto(base+prefix+'cloud/#kit-hermes')
  await page.locator('#tab-hermes[aria-selected=true]').waitFor()
  await page.locator('#kit-hermes:visible').waitFor()
}
async function check(browserName){
 const browser=await browsers[browserName].launch({headless:true,...(browserName==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
 const ctx=await browser.newContext()
 await ctx.route('**/*',route=>{
  if(route.request().url().startsWith(base+'/'))return route.continue()
  if(!/^(?:data|blob):/.test(route.request().url()))errors.push('request:'+route.request().url().split('/')[2])
  return route.abort()
 })
 const page=await ctx.newPage()
 // Never touch the user's clipboard. Test only within an isolated browser context.
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.__text=s}})})
 page.on('pageerror',e=>errors.push('page:'+e.message))
 page.on('response',e=>{if(e.status()>=400)errors.push('response:'+e.url().replace(base,''))})
 page.setDefaultTimeout(7500)
 let paths=0
 try{
 for(const lang of ['uk','en','he','ru']){
  const prefix=lang==='uk'?'/':'/'+lang+'/'
  for(const prev of ['','install/','cloud/mac/']){
   await page.goto(base+prefix+prev,{waitUntil:'load'})
   const nav=page.locator(prev==='cloud/mac/'?'.cloud-release':'footer a[href$="cloud/#files"]')
   await nav.waitFor()
   assert.equal(await page.getAttribute('html','lang'),lang)
   assert.equal(await page.getAttribute('html','dir'),lang==='he'?'rtl':'ltr')
   if(prev==='cloud/mac/'){
     assert.equal(await nav.getAttribute('href'),prefix+'cloud/')
     assert.equal(await page.locator('.local-entry').getAttribute('href'),'/install/x/'+(lang==='uk'?'':'#'+lang))
     const mac=page.locator('a.mac[download]')
     assert.deepEqual(await mac.evaluateAll(links=>links.map(a=>a.pathname)),Array(2).fill('/download/Workspace-bOS-8.0.0-8000-macOS-arm64.dmg'))
     assert.equal(await page.locator('a.setup-chat').count(),2)
     assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://b10s.click'+prefix+'cloud/mac/')
     assert.equal(await page.locator('.docs a[href$=".bundle"]').getAttribute('href'),'/cloud/files/bOS-10.4.0.bundle')
   }else{
     assert.equal(await nav.getAttribute('href'),prefix+'cloud/#files')
     assert.equal(await page.locator('footer a[href$="guide/care/"]').getAttribute('href'),prefix+'guide/care/')
     assert.equal(await page.locator('[data-go]').count(),3)
     if(!prev){
       assert.equal(await page.locator('.scene').getAttribute('href'),prefix+'cloud/orbit/')
       assert.equal(await page.locator('.actions a').first().getAttribute('href'),prefix+'install/')
       assert.equal(await page.locator('img[src="/cloud/office-x.webp"]').evaluate(i=>i.naturalWidth>0),true)
     }else{
       for(const [place,routes] of Object.entries({cloud:{gpu:['35b','9b','4b'],cpu:['4b','9b'],web:['web']},local:{cpu:['9b','4b']},server:{cpu:['4b','9b','35b'],gpu:['35b','9b','4b'],web:['web']}})){
         await page.locator('[data-go="'+place+'"]').click()
         const active=page.locator('.pick:not([hidden])')
         await page.locator('[data-place="'+place+'"]:visible').waitFor()
         for(const [chip,ids] of Object.entries(routes)){
           if(place!=='local')await active.locator('[data-choice="'+chip+'"]').click()
           assert.equal(await active.getAttribute('data-chip'),chip)
           assert.equal(await active.locator('[data-model]').count(),ids.length)
           for(const id of ids){
             await active.locator('[data-model="'+id+'"]').click()
             const route=place==='server'?'own':place==='local'?'local':chip==='gpu'?'cloud':'cpu'
             assert.equal(await page.locator('[data-continue]:visible').getAttribute('href'),'/install/x/#'+route+'/'+lang+'/'+(chip==='gpu'?'gpu-':'')+id)
             assert.equal(await active.locator('[data-model][aria-pressed=true]').getAttribute('data-model'),id)
             if(place==='cloud'&&chip==='gpu')assert.equal(await active.locator('.estimate:visible').getAttribute('href'),'/install/x/#cost/'+lang+'/auto/'+id)
           }
         }
       }
       await page.locator('[data-go="cloud"]').click()
       await page.locator('[data-place="cloud"]:visible').waitFor()
       await page.locator('.lang summary').click()
       assert.equal(await page.locator('.lang [data-lang]').count(),4)
       assert.match(await page.locator('.lang [data-lang=en]').getAttribute('href'),/cloud\/gpu\/35b$/)
       await page.keyboard.press('Escape')
     }
   }
   for(const width of [1440,1024,390,360]){
    await page.setViewportSize({width,height:900})
    await page.evaluate(()=>document.fonts.ready)
    const m=await nav.evaluate(n=>[n.getBoundingClientRect().right,document.documentElement.scrollWidth,n.getBoundingClientRect().width])
    if(m[0]>width+1||m[1]>width+1||m[2]<30)errors.push('origin width '+lang+' '+prev+' '+width+' '+m.join('/'))
    if(!prev&&width===360&&(lang==='uk'||lang==='he'))await page.screenshot({path:join(dir,'entry-'+lang+'-'+browserName+'.png')})
    if(width===1440&&lang==='uk'&&browserName==='chromium')await page.screenshot({path:join(dir,!prev?'home.png':prev==='install/'?'install.png':'mac.png')})
   }
   if(prev==='cloud/mac/'){
     await nav.click()
     await page.waitForURL(base+prefix+'cloud/')
   }
   paths++
  }
  assert.equal(await page.getAttribute('html','lang'),lang)
  assert.equal(await page.getAttribute('html','dir'),lang==='he'?'rtl':'ltr')
  assert.equal(await page.locator('[aria-current="page"]').count(),1)
  await checkKits(page,lang,prefix,browserName)
  await page.locator('a[href="#start"]').click()
  const msg=await page.locator('#prompt').inputValue()
  assert.equal(new URL(await page.getAttribute('a[href^="codex:"]','href')).searchParams.get('prompt'),msg)
  assert(msg.includes('SHA-256 '+await hash('public/cloud/files/bOS-10.4.0.bundle')))
  assert(msg.endsWith(await page.locator('code.clone').textContent()))
  assert.equal(await page.locator('.file').first().getAttribute('href'),'/cloud/files/bOS-10.4.0.bundle')
  await page.click('#copy')
  assert.equal(await page.evaluate(()=>window.__text),msg)
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error()}})
  await page.click('#copy')
  assert.equal(await page.locator('#prompt').evaluate(n=>n.selectionEnd-n.selectionStart),msg.length)
  assert.equal(await page.locator('.file').count(),2)
  const video=page.locator('video')
  assert.equal(await video.getAttribute('poster'),'/cloud/preview.png')
  assert.equal(await page.locator('video track').count(),4)
  assert.equal(await video.evaluate(v=>v.paused),true)
  await page.locator('.play').click()
  await page.waitForFunction(()=>document.querySelector('video').currentTime>0.1)
  await video.evaluate(async(v,l)=>{
    v.pause()
    const active=[...v.textTracks].find(x=>x.language===l)
    if(!active)throw Error('Missing subtitles')
    active.mode='showing'
    await new Promise((ok,fail)=>{v.onseeked=ok;v.onerror=fail;v.currentTime=16.95})
  },lang)
  await page.waitForFunction(l=>[...document.querySelector('video').textTracks].find(x=>x.language===l)?.cues?.length===9,lang)
  const details=await video.evaluate(v=>[v.videoWidth,v.videoHeight,v.duration,v.error?.code||0])
  assert.deepEqual([details[0],details[1],details[3]],[1440,1024,0])
  // Chromium uses video samples, WebKit also counts the final edit list.
  assert(Math.abs(details[2] - 2208/60) <= 1/60,'Film length must match within one frame')
  assert.equal(await video.evaluate(v=>v.paused),true)
  for(const width of [320,375,720,800,1024,1064,1280,1440,1600]){
    await page.setViewportSize({width,height:900})
    await page.evaluate(async()=>{window.scrollTo(0,0);await document.fonts.ready;await new Promise(r=>requestAnimationFrame(r))})
    const findings=await page.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('h1,h2,.brand,button,nav,.btn,article,code,a,small')].filter(n=>n.scrollWidth>n.clientWidth+3&&n.clientWidth>0).map(n=>n.tagName+'.'+n.className)])
    if(findings[0]>width+1||findings.length>1)errors.push('width '+lang+' '+width+' '+findings.join('/'))
    if(browserName==='chromium'&&[['uk',1440],['uk',375],['he',1064],['en',1280]].some(([l,w])=>l===lang&&w===width))await page.screenshot({path:join(dir,lang+width+'.png'),fullPage:true})
  }
  // One self-contained 3D world, with no identity, cookies or server actions.
  assert.equal(await page.locator('.hero .x-install').getAttribute('href'),'/install/x/'+(lang==='uk'?'':'#'+lang))
  const link=page.locator('a.enter')
  assert.equal(await link.getAttribute('href'),prefix+'cloud/orbit/')
  await page.setViewportSize({width:875,height:768})
  await link.click()
  await page.waitForURL(base+prefix+'cloud/orbit/')
  await page.locator('main[data-status=ready]').waitFor()
  assert.equal(await page.locator('.view canvas').count(),1)
  assert.equal(await page.locator('[data-seat]').count(),7)
  assert.equal(await page.locator('[data-cue]').count(),9)
  assert.equal(await page.locator('html').getAttribute('lang'),lang)
  assert.equal(await page.locator('a.open').getAttribute('href'),prefix+'cloud/#start')
  const main=page.locator('main')
  // The encounter is deliberately synthetic. Changing the camera or
  // choosing an app never authenticates, stores a lead or sends a message.
  const key=k=>page.keyboard.press(k)
  const cue=i=>page.locator('[data-cue="'+i+'"]').click()
  await page.locator('#sound').click()
  await page.locator('#sound[aria-pressed=true]').waitFor()
  await key('m')
  await page.locator('#sound[aria-pressed=false]').waitFor()
  await cue(1)
  await page.locator('[data-console-pad="4"]').click()
  await page.locator('[data-utility=stats]').waitFor()
  assert.equal(await page.locator('[data-series]').count(),3)
  await key('v')
  await page.locator('[data-lens=above]').waitFor()
  await page.locator('[data-pin="0"]').click()
  await page.locator('[data-series="0"][aria-pressed=true]').waitFor()
  await key('Escape')
  await key('t')
  assert.equal(await page.locator('[data-jump]').count(),1)
  await page.locator('#controls button').click()
  assert.equal(await page.locator('[data-jump]').count(),9)
  await page.locator('[data-jump="2"]').click()
  await key('g')
  await page.locator('[data-application="leads"]').click()
  assert.equal(await page.locator('[data-seat="4"]').getAttribute('aria-pressed'),'true')
  await key('l')
  await page.locator('[data-tint="mint"]').click()
  await page.locator('.wave').click()
  await key('Escape')
  await cue(8)
  await page.locator('#rank[data-earned]').waitFor()
  assert.ok(await page.locator('#rank').evaluate(el=>el.ariaLabel.startsWith(el.textContent)))
  await key('l')
  await page.locator('[data-tint="mint"][aria-pressed=true]').waitFor()
  assert.match(await page.locator('#field .level').innerText(),/10 XP/)
  await key('Escape')
  assert.equal(await page.locator('canvas').count(),1)
  await cue(6)
  assert.equal(await main.getAttribute('data-mode'),'paused')
  assert.equal(await main.getAttribute('data-pulse'),'waiting')
  await page.locator('#revise').click()
  assert.equal(await main.getAttribute('data-step'),'5')
  await page.locator('[data-cue="6"]').click()
  await page.locator('#approve').click()
  assert.equal(await main.getAttribute('data-step'),'8')
  await page.locator('[data-cue="2"]').click()
  await page.locator('#sky').click()
  assert.equal(await page.locator('#sky').getAttribute('data-color'),'aurora')
  await page.keyboard.press('f')
  assert.equal(await page.locator('#focus').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#focus').getAttribute('aria-pressed'),'false')
  await page.keyboard.press('ArrowRight')
  assert.equal(await main.getAttribute('data-step'),'4')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await main.getAttribute('data-step'),'3')
  if(lang==='uk'||lang==='he'){
   await page.waitForTimeout(1250)
   await page.screenshot({path:join(dir,browserName+'-'+lang+'-orbit.png')})
  }
  await page.locator('[data-cue="6"]').click()
  for(const [width,height] of [[1440,810],[875,768],[640,560],[360,670]]){
   await page.setViewportSize({width,height})
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(r)))
   const ok=await page.evaluate(()=>[...document.querySelectorAll('header,.decision button,.bar,.transport,#caption')].every(e=>{
    const r=e.getBoundingClientRect()
    return !r.width||r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=-1
   }))
   if(!ok)errors.push('tour layout '+width+' '+lang+' '+browserName)
  }
  assert.deepEqual(await page.evaluate(()=>[document.cookie,localStorage.length,sessionStorage.length]),['',0,0])
  if(lang==='uk'){
   await page.emulateMedia({reducedMotion:'reduce'})
   await page.reload()
   await page.locator('main[data-status=ready][data-mode=paused]').waitFor()
   await page.emulateMedia({reducedMotion:'no-preference'})
   const fallback=await ctx.newPage()
   try{
    await fallback.addInitScript(()=>{HTMLCanvasElement.prototype.getContext=()=>null})
    await fallback.goto(base+'/cloud/orbit/')
    await fallback.locator('main[data-status=fallback] .fallback a').waitFor({timeout:4000})
    assert.equal(await fallback.locator('.fallback a').getAttribute('href'),'/cloud/bOS-Cloud-8.3.0.mp4')
   }finally{await fallback.close()}
  }
  await page.locator('a.open').click()
  await page.waitForURL(base+prefix+'cloud/#start')
  // An employee can learn before they have a company login.
  await page.locator('a[href="'+prefix+'cloud/first-day/"]').click()
  await page.waitForURL(base+prefix+'cloud/first-day/')
  await page.locator('main[data-status=ready]').waitFor()
  await page.setViewportSize({width:1392,height:832})
  assert.equal(await page.locator('html').getAttribute('lang'),lang)
  assert.equal(await page.locator('[data-role]').count(),4)
  assert.equal(await page.locator('canvas').count(),1)
  await page.locator('[data-role="0"]').click()
  for(const key of ['#stats','[data-series="1"]','#angle','[data-series="2"]']){
    await page.locator('[data-teaching]').waitFor()
    await page.locator(key).click()
  }
  await page.locator('[data-answer="1"]').click()
  await page.locator('.won').waitFor()
  assert.equal(await page.locator('a.go').getAttribute('href'),prefix+'cloud/')
  assert.deepEqual(await page.evaluate(()=>[document.cookie,localStorage.length,sessionStorage.length]),['',0,0])
  assert.ok(await page.locator('#learn h2').evaluate(el=>getComputedStyle(el).opacity==='1'))
  if(browserName==='chromium'&&lang==='uk'){
    await page.locator('.won').evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)))
    await page.screenshot({path:join(dir,'learner.png')})
  }
  await page.selectOption('#lang-choice',lang==='uk'?'he':'uk')
  await page.waitForURL(base+(lang==='uk'?'/he/':'/')+'cloud/first-day/')
  await page.locator('button[data-role="3"]:enabled').waitFor()
  assert.equal(await page.locator('html').getAttribute('dir'),lang==='uk'?'rtl':'ltr')
  await page.goto(base+prefix+'guide/')
  assert.equal(await page.locator('#bundle').getAttribute('href'),'/cloud/files/bOS-10.4.0.bundle')
  assert((await page.locator('#request').textContent()).includes('SHA-256 '+await hash('public/cloud/files/bOS-10.4.0.bundle')))
  const manual='/cloud/files/bOS-10.4.0-guide.html'
  assert.equal(await page.locator('[data-handbook][download]').getAttribute('href'),manual)
  const offices=await page.locator('ul.library a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')))
  for(const [slug,file] of [['offline','engine/instructions/portable.md'],['local','engine/instructions/local-company.md'],['workspace','engine/instructions/desktop.md'],['agents','docs/AGENT-DEVELOPMENT.md'],['orbit','docs/ORBIT.md'],['review','docs/PRODUCT-REVIEW-X.md'],['review-84','docs/PRODUCT-REVIEW-8.4.md'],['x','engine/instructions/x.md'],['companion','docs/codex-companion.md'],['chatgpt','docs/chatgpt-workspace.md'],['server','engine/DEPLOY-WITH-AGENT.md']]){
    const target=prefix+'guide/'+slug+'/'
    assert(offices.includes(target))
    await page.goto(base+target)
    assert.equal(await page.locator('[data-handbook][download]').getAttribute('href'),manual)
    const raw=await page.locator('article a[download]:not([data-handbook])').getAttribute('href')
    assert.equal(raw,'/cloud/files/manual/'+file)
    assert(await page.locator('.source h1').first().isVisible())
    if(slug==='local'){
      assert(await page.locator('.source a[href="'+prefix+'guide/server/"]').count())
      assert(await page.locator('.source a[href="'+prefix+'guide/workspace/"]').count())
      if(lang==='uk')await page.screenshot({path:join(dir,'manual-'+browserName+'.png')})
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
  }
  for(const [slug,file] of [['principles','PRINCIPLES.md'],['openai','OPENAI-ROADMAP.md']]){
   const notice='MoneyStation — тестовий простір, де команда тестує bOS в умовах видуманого стартапу. Усі збіги з реальними людьми, компаніями та подіями є випадковими.'
   await page.goto(base+prefix+'guide/'+slug+'/')
   const p=page.locator('.source p').filter({hasText:notice})
   assert.equal(await p.count(),1)
   assert(await p.isVisible())
   const url=await page.locator('article a[download]:not([data-handbook])').getAttribute('href')
   assert.equal(url,'/cloud/files/'+file)
   const r=await fetch(base+url)
   assert.equal(r.status,200)
   assert.match(r.headers.get('Content-Disposition'),/^attachment;/)
   const policy=await readFile(new URL('../../docs/'+file,import.meta.url),'utf8')
   const linked=policy.replace('](../engine/instructions/finance.md)','](https://b10s.click/guide/finance/)')
     .replace('](PRODUCT.md)','](https://b10s.click/guide/product/)')
     .replace('](SECURITY.md)','](https://b10s.click/guide/security/)')
     .replace('](OPENAI-ROADMAP.md)','](https://b10s.click/guide/openai/)')
     .replace('](../INSTALL-WITH-CHATGPT.md)','](https://b10s.click/guide/installation/)')
   assert.equal(await r.text(),linked)
  }
 }
 console.log(browserName,'entry points',paths,'languages 4 sizes 36 prompt, fallback, links and guide OK')
 }finally{await browser.close()}
}
try{
 let ready=false
 for(let i=0;i<80;i++){
  if(op.exitCode!==null)break
  if(await fetch(base+'/cloud/').then(r=>r.status===200).catch(()=>false)){ready=true;break}
  await new Promise(r=>setTimeout(r,250))
 }
 if(!ready){console.log(trace.slice(-780));throw Error('server not ready')}
 const verifier=spawn(process.execPath,[join(dest,'verify.mjs'),'local'],{stdio:'inherit'})
 const result=once(verifier,'exit')
 for(const browser of ['chromium','webkit'])await check(browser)
 assert.equal((await result)[0],0)
 for(const path of ['8.1.1','8.2.0','8.3.0','8.4.0','8.4.1','10.0.0','10.1.0','10.2.0','10.3.0','10.3.1','10.4.0'].flatMap(v=>['.tar.gz','.bundle'].map(ext=>'/cloud/files/bOS-'+v+ext))){
   const r=await fetch(base+path)
   assert.equal(r.status,200)
   assert.match(r.headers.get('Content-Disposition'),/^attachment;/)
   assert.equal(createHash('sha256').update(new Uint8Array(await r.arrayBuffer())).digest('hex'),createHash('sha256').update(await readFile(join(dest,'public',path))).digest('hex'))
 }
 // Clone the exact file served by the local portal with no branch hint.
 const kitRoot='/cloud/files/'
 const manifest=await fetch(base+kitRoot+'agents.json').then(r=>r.json())
 assert.equal(manifest.version,'10.4.0')
 assert.equal(manifest.files.length,4)
 for(const name of [...manifest.files.map(a=>a.file),'release-key.sha256','server.sha256','agents.sha256','Workspace-bOS-10.4.0-server.tar.gz','manual/engine/instructions/local-company.md','manual/engine/instructions/desktop.md','manual/engine/DEPLOY-WITH-AGENT.md','manual/docs/PRODUCT-REVIEW-8.4.md','manual/docs/PRODUCT-REVIEW-X.md','manual/engine/instructions/x.md','manual/docs/codex-companion.md','manual/docs/chatgpt-workspace.md','bOS-10.4.0-guide.html']){
   const res=await fetch(base+kitRoot+name)
   assert.equal(res.status,200)
   assert.match(res.headers.get('Content-Disposition')||'',/attachment/)
   assert.equal(createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('hex'),await hash('public'+kitRoot+name))
 }
 // No install scripts or template code are run on the checking machine.
 const dir=await mkdtemp(join(tmpdir(),'bos-web-bootstrap-'))
 try{
   const file=join(dir,'bOS.bundle')
   const r=await fetch(base+'/cloud/files/bOS-10.4.0.bundle')
   assert.equal(r.status,200)
   await writeFile(file,new Uint8Array(await r.arrayBuffer()),{flag:'wx'})
   assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),await hash('public/cloud/files/bOS-10.4.0.bundle'))
   const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','init.defaultBranch=master',...args],{
     cwd:dir,encoding:'utf8',env:{HOME:dir,PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'file'}
   }).trim()
   git('clone','-q','--single-branch',file,'bos')
   assert.equal(git('-C','bos','branch','--show-current'),'main')
   assert.equal(git('-C','bos','rev-list','--count','HEAD'),'1')
   assert.equal(git('-C','bos','status','--porcelain'),'')
   git('-C','bos','ls-files','--error-unmatch','README.md','INSTALL-WITH-CHATGPT.md','engine/build.mjs','docs/ORBIT.md')
   console.log('Verified fresh checkout of downloaded bundle including HEAD and main')
 }finally{await rm(dir,{recursive:true,force:true})}
 for(const clip of ['/cloud/bOS-Cloud-8.1.1.mp4','/cloud/bOS-Cloud-8.2.0.mp4','/cloud/bOS-Cloud-8.3.0.mp4']){
 const sample=await readFile(join(dest,'public',clip))
 const health=await fetch(base+clip,{method:'HEAD'})
 assert.equal(health.status,200)
 assert.equal(health.headers.get('Accept-Ranges'),'bytes')
 assert.equal(health.headers.get('Content-Type'),'video/mp4')
 assert.equal(health.headers.get('Content-Disposition'),'inline')
 for(const [a,b] of [[0,1],[142400,142428],[sample.length-4096,sample.length-1]]){
   const r=await fetch(base+clip,{headers:{Range:'bytes='+a+'-'+b}})
   assert.equal(r.status,206)
   assert.equal(r.headers.get('Content-Range'),'bytes '+a+'-'+b+'/'+sample.length)
   assert.deepEqual(Buffer.from(await r.arrayBuffer()),sample.subarray(a,b+1))
 }
 assert.equal((await fetch(base+clip,{headers:{Range:'bytes='+sample.length+'-'}})).status,416)
 }
 assert.equal((await fetch(base+'/cloud/files/private.zip')).status,404)
 assert.equal((await fetch(base+'/cloud/',{method:'POST'})).status,405)
 assert.deepEqual(errors,[])
 console.log('Verified both entry points × 4 languages × 2 browsers, 72 launch and 32 Orbit layouts. Old installer unchanged.')
}finally{
 try{process.kill(-op.pid,'SIGTERM')}catch{}
 await writeFile(join(dir,'wrangler-local.log'),trace)
}
