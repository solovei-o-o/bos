// Local UX measurements. Fresh, disposable Chromium profile per repetition.
// CDP imposes latency and bandwidth on the loopback connection only.
import {createRequire} from 'node:module'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {rooms} from './rooms.mjs'
import {stats} from './workload.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const {chromium}=require('playwright-core')
const samples=Number(process.argv[2]||6)
const latency=Number(process.argv[3]||55)
assert.ok(Number.isInteger(samples)&&samples>0&&samples<=24&&latency>=0&&latency<=300)
const cleanup=[]
const {a,configure}=await rooms({after:fn=>cleanup.push(fn)})
const reporting={}
assert.ok(a.origin.startsWith('https://127.0.0.1:'))
async function timed(p,name,action,selector,first){
  const begin=performance.now()
  await action()
  // Poll each frame rather than the exponentially backed-off locator wait.
  await p.waitForFunction(selector=>{
    const el=document.querySelector(selector)
    return !!el?.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'
  },selector,{polling:'raf'})
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(r)))
  const elapsed=performance.now()-begin
  const rows=await p.evaluate(()=>performance.getEntriesByType('resource').map(x=>({
    path:new URL(x.name,location.href).pathname,at:Math.round(x.startTime),ms:Math.round(x.duration),bytes:x.encodedBodySize
  })))
  assert.ok(!rows.some(x=>!x.path.startsWith('/')))
  const transfer=rows.filter(x=>x.path.startsWith('/assets/')||x.path.endsWith('.css'))
  if(first)console.log(JSON.stringify({name,bytes:transfer.reduce((s,x)=>s+x.bytes,0),loaded:transfer.map(x=>[x.path.slice(8,34),x.at,x.ms,x.bytes])}))
  ;(reporting[name]??=[]).push(elapsed)
  await p.evaluate(()=>performance.clearResourceTimings())
}
try{
  await configure()
  const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking']})
  cleanup.push(()=>browser.close())
  for(let i=0;i<samples;i++){
    const context=await browser.newContext({locale:'uk-UA',isMobile:true,hasTouch:true,viewport:{width:390,height:825},
      ignoreHTTPSErrors:true})
    const page=await context.newPage()
    const session=await context.newCDPSession(page)
    await session.send('Network.enable')
    await session.send('Network.emulateNetworkConditions',{offline:false,latency,downloadThroughput:2097152,uploadThroughput:1048576})
    const unexpected=[]
    page.on('request',r=>{if(!r.url().startsWith(a.origin+'/')&&!/^(?:blob:|data:)/.test(r.url()))unexpected.push('unexpected origin')})
    page.setDefaultTimeout(20000)
    await timed(page,'signIn',()=>page.goto(a.origin+'/crm',{waitUntil:'commit'}),'input[name=login]',!i)
    await page.locator('input[name=login]').fill(a.input.email)
    await page.locator('input[name=password]').fill(a.input.password)
    await timed(page,'dashboard',()=>page.locator('.sign-in-submit').click(),'.ym[data-page=overview] .ym-page-heading',!i)
    await timed(page,'inbox',()=>page.goto(a.origin+'/crm?view=service',{waitUntil:'commit'}),'[data-bs=staff]',!i)
    await timed(page,'return',()=>page.reload({waitUntil:'commit'}),'[data-bs=staff]',!i)
    await session.send('Network.clearBrowserCache')
    await timed(page,'visit',()=>page.goto(a.origin+'/visit?lang=uk',{waitUntil:'commit'}),'[data-bs=name]',!i)
    assert.equal(unexpected.length,0)
    await context.close()
    console.log(JSON.stringify({sample:i+1}))
  }
  console.log(JSON.stringify({latency,...(process.env.BOS_TIMING_SAMPLES==='1'?{timings:reporting}:{}),results:Object.fromEntries(Object.entries(reporting).map(([k,t])=>[k,stats(t)]))}))
}finally{while(cleanup.length)await cleanup.pop()()}
