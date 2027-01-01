import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {office} from './preview.mjs'
const {chromium,webkit}=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const scene='/crm?view=space&mode=cloud'
const evidence=process.env.BOS_EVIDENCE
const first='b'.repeat(32),second='e'.repeat(32)
const area=id=>'[data-area="'+id+'"]'

async function open(t,engine,options={}){
  const lab=await office({staff:true,dot:true})
  const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,
    ...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})
  })
  const errors=[]
  const shot=async(name)=>{
    if(!evidence||page.isClosed())return
    await mkdir(evidence,{recursive:true})
    await page.evaluate(()=>document.fonts.ready)
    await page.screenshot({path:join(evidence,engine+'-'+name+'.png')})
  }
  t.after(async()=>{
    try{if(!t.passed)await shot('failed-'+(options.name||'run')).catch(()=>{})}
    finally{await browser.close();await lab.dispose()}
  })
  const page=await browser.newPage({viewport:{width:875,height:768},deviceScaleFactor:1,
    reducedMotion:options.reduce?'reduce':'no-preference',locale:'en-US'})
  const phase=[],requests=[],origins=new Set(Object.values(lab.urls))
  let calls=0
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',m=>{if(/VALIDATE_STATUS|SHADER ERROR|WebGLProgram|SyntaxError/i.test(m.text()))errors.push(m.text().slice(0,200))})
  page.setDefaultTimeout(13000)
  await page.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url())
    if(!origins.has(url.origin)){errors.push('External path '+url.hostname);return r.abort()}
    if(req.method()==='POST'&&url.pathname==='/api/bos/codex'){
      calls++
      const {channel,after}=req.postDataJSON()
      if(channel===second)return r.fulfill({json:{current:{phase:'ready',at:Date.now()},frames:[]}})
      if(channel!==first||url.origin!==lab.urls.owner){
        errors.push('Wrong thread');return r.abort()
      }
      return r.fulfill({json:{current:phase.at(-1),frames:phase.filter(f=>f.at>after)}})
    }
    if(req.method()==='POST')requests.push([url.pathname,req.postDataJSON()?.action])
    return r.continue()
  })
  await page.addInitScript(()=>localStorage.setItem('leadgen.locale.v1','en'))
  const visit=async (role,extra='')=>{
    await page.goto(lab.urls[role]+scene+extra,{waitUntil:'domcontentloaded'})
    await page.locator('[data-cloud=ready]').waitFor()
    await page.locator('[data-log=verified]').waitFor()
    assert.equal(await page.locator('.cw-scene canvas').count(),1)
  }
  const record=async(role,event)=>lab.request(role,'/api/bos/work',{action:'record',event,requestId:randomUUID()})
  const push=async name=>{
    phase.push({phase:name,at:Date.now()})
    await page.locator('[data-pulse="'+name+'"] [data-signal="'+name+'"]').waitFor()
  }
  const check=(allowed=[])=>{
    assert.deepEqual(errors,[])
    const edits=requests.filter(([url,verb])=>verb&&/^(?:create_|update_|reply$|apply$|ask$|submit$)/.test(verb))
    assert.deepEqual(edits,allowed)
  }
  return {lab,page,shot,phase,push,visit,record,check,requests,calls:()=>calls}
}
export {open,scene,first,second,area}
