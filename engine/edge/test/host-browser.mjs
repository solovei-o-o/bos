import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const evidence=process.env.BOS_EVIDENCE
export async function capture(p,name){
 if(!evidence||p.isClosed()||await p.locator('textarea[readonly]').count())return
 await mkdir(evidence,{recursive:true})
 await p.evaluate(()=>document.fonts.ready)
 await p.screenshot({type:'jpeg',quality:87,animations:'disabled',path:join(evidence,name+'.jpg')})
}
export async function example(t,name,options){
 const lab=await office(options)
 const chrome=name==='chromium'
 const browser=await (chrome?chromium:webkit).launch(chrome?{channel:'chrome',headless:true,args:['--disable-background-networking']}:{headless:true})
   .catch(async err=>{await lab.dispose();throw err})
 const failures=[],pages=[]
 t.after(async()=>{
   try{
     if(!t.passed)for(const {p,role} of pages)await capture(p,'failure-'+role+'-'+name).catch(()=>{})
   }finally{try{await browser.close()}finally{await lab.dispose()}}
 })
 const open=async(role,path='/',phone=false,locale='en-US',timezoneId)=>{
   const ctx=await browser.newContext({locale,timezoneId,viewport:phone?{width:390,height:844}:{width:1440,height:900},hasTouch:phone,isMobile:phone,deviceScaleFactor:1,reducedMotion:'reduce'})
   const p=await ctx.newPage(),url=lab.urls[role]
   p.setDefaultTimeout(9500)
   pages.push({p,role})
   await ctx.route('**/*',route=>{
     const u=new URL(route.request().url())
     if(u.origin===url||u.protocol==='blob:')return route.continue()
     if(u.origin==='https://cloud.adspower.com')return route.fulfill({contentType:'text/html',body:'<input aria-label="QA display">'})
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
 return {lab,open,check,mcp,issues:failures}
}
