// Discover routes from the release itself. No live Sites data or external
// browser sessions. Run after node engine/build.mjs with the app dependencies.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {destinations} from '../../../app/lib/team-navigation.ts'
import {office} from './preview.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const web=process.env.BOS_BROWSER==='webkit',phone=!!process.env.BOS_NARROW,photos=process.env.BOS_EVIDENCE
test('Every seat can open each of its advertised destinations directly',async t=>{
  const lab=await office()
  t.after(()=>lab.dispose())
  const browser=await (web?webkit:chromium).launch(web?{headless:true}:{channel:'chrome',headless:true,args:['--disable-background-networking']})
  t.after(()=>browser.close())
  const issues=[]
  for(const user of ['owner','buyer','finance','assistant']){
    if(process.env.BOS_TEST_SEAT&&user!==process.env.BOS_TEST_SEAT)continue
    const origin=lab.urls[user]
    const list=destinations(await lab.request(user,'/api/leadgen/session'),await lab.request(user,'/api/team/desk'))
    assert.ok(list.length>15)
    assert.ok(list.every(v=>!/(?:trading|terminal|demo)/i.test(v.href)))
    const ctx=await browser.newContext({locale:'uk-UA',viewport:phone?{width:390,height:810}:{width:1440,height:920},
      isMobile:phone,hasTouch:phone,reducedMotion:'reduce',deviceScaleFactor:1})
    await ctx.route('**/*',controller=>{
      const u=new URL(controller.request().url())
      if(u.origin===origin||u.protocol==='blob:')return controller.continue()
      if(['https://app.aio.tech','https://app.adspower.com'].includes(u.origin))
        return controller.fulfill({contentType:'text/html',body:'<b>Test application</b>'})
      return controller.abort()
    })
    const page=await ctx.newPage()
    page.setDefaultTimeout(10000)
    let where
    page.on('pageerror',e=>issues.push([where,String(e).slice(0,120)]))
    page.on('response',r=>{if(r.status()>=400)issues.push([where,r.status(),new URL(r.url()).pathname])})
    for(const {href} of list){
      if(process.env.BOS_TEST_ROUTE&&!new RegExp(process.env.BOS_TEST_ROUTE).test(href))continue
      where=user+' '+href
      const start=issues.length
      try{
        await page.goto(origin+href,{waitUntil:'domcontentloaded'})
        await page.waitForFunction(()=>document.body.innerText.trim().length>52)
        await page.waitForTimeout(Number(process.env.BOS_SETTLE_MS)||850)
        const s=await page.evaluate(()=>({text:document.body.innerText.trim().replace(/\n+/g,' / '),width:document.documentElement.scrollWidth-innerWidth,path:location.pathname+location.search}))
        if(s.width>1)issues.push([where,'overflow',s.width])
        if(s.text.length<54||/Unexpected error|Спробуйте оновити сторінку|Something went wrong/i.test(s.text))issues.push([where,'empty or failed'])
        console.log(where,'→',s.path,s.text.slice(-124),JSON.stringify(issues.slice(start)))
      }catch(e){issues.push([where,String(e).slice(0,130)])}
      if(photos){
        const folder=join(photos,user)
        await mkdir(folder,{recursive:true})
        await page.screenshot({path:join(folder,href.replace(/[^a-z0-9]+/ig,'_')+'.jpg'),type:'jpeg',quality:79,animations:'disabled'}).catch(()=>{})
      }
    }
    await ctx.close()
  }
  assert.deepEqual(issues,[])
})
