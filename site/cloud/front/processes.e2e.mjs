import {createRequire} from 'node:module'
import {statSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {strict as assert} from 'node:assert'
import {base,locales} from './content.mjs'
import {products} from '../../../app/lib/product-suite.ts'
import {workflowCatalog} from '../../../app/lib/product-flows.ts'
const engines=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const host='https://office.example.test',root=resolve(process.argv[2],'public')
const product=process.argv[3]||'chromium'
assert(['webkit','chromium'].includes(product))
const browser=await engines[product].launch({headless:true,...product==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null})
try{
  const p=await browser.newPage({viewport:{width:1440,height:940}})
  const issues=[]
  p.setDefaultTimeout(5500)
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',e=>{if(e.type()==='error')issues.push(e.text())})
  await p.route('**/*',async r=>{
    const url=new URL(r.request().url()),f=resolve(root,'.'+decodeURIComponent(url.pathname))
    if(url.origin!==host||r.request().method()!=='GET'||(!f.startsWith(root+'/')&&f!==root)){
      issues.push('Unexpected request')
      return r.abort()
    }
    const asset=statSync(f).isDirectory()?join(f,'index.html'):f
    await r.fulfill({path:asset,headers:{'Cache-Control':'no-store'}})
  })
  const at=s=>p.locator(s)
  const screenshot=async suffix=>{
    if(process.env.BOS_EVIDENCE)await p.screenshot({path:join(process.env.BOS_EVIDENCE,product+'-'+suffix+'.png'),animations:'disabled'})
  }
  for(const locale of locales){
    await p.goto(host+base(locale))
    assert.equal(await at('nav [data-open-catalog]').getAttribute('href'),'/install/x/#apps/'+locale)
    await at('nav [data-process-link]').click()
    await p.waitForURL(host+base(locale)+'#workflows')
    await p.waitForFunction(()=>document.querySelector('[data-lang]').hash==='#workflows')
    await at('#workflows').waitFor()
    await p.evaluate(()=>document.fonts.ready)
    const flows=workflowCatalog(locale)
    assert.deepEqual(await at('[data-part]').evaluateAll(nn=>nn.map(n=>n.dataset.part)),[...products])
    assert.equal(await at('[data-walk]').count(),flows.length)
    let visited=0
    for(const name of products){
      const button=at('[data-part='+name+']')
      await button.focus()
      await button.press('Enter')
      assert.equal(await button.getAttribute('aria-pressed'),'true')
      const active=at('[data-process='+name+']')
      await active.waitFor()
      assert.equal(await active.locator('[data-whole]').getAttribute('href'),'/install/x/#apps/'+locale+'/add/'+name)
      const options=flows.filter(f=>f.product===name)
      assert.equal(await button.locator('small').innerText(),String(options.length))
      for(const row of options){
        if(options.length>1)await active.locator('select').selectOption(row.id)
        const panel=at('[data-walk='+row.id+']')
        await panel.waitFor()
        assert.equal(await panel.locator('[data-flow-link]').getAttribute('href'),'/install/x/#apps/'+locale+'/flow/'+row.id)
        const count=row.steps.length
        assert.equal(await at('[data-walk]:visible').count(),1)
        assert.deepEqual(await panel.locator('li label span').allTextContents(),row.steps.map(s=>s.label))
        assert.equal(await panel.locator('code').textContent(),'/flow '+row.id)
        const boxes=panel.locator('input')
        for(let i=0;i<count;i++)await boxes.nth(i).check()
        assert.equal(await panel.locator('output').innerText(),count+' / '+count)
        assert.equal(await panel.getAttribute('data-done'),'true')
        await panel.locator('[data-restart]').click()
        assert.equal(await panel.locator('output').innerText(),'0 / '+count)
        visited++
      }
    }
    assert.equal(visited,flows.length)
    await at('[data-part=Tracker]').click()
    await at('[data-process=Tracker] select').selectOption('campaign')
    await at('[data-walk=campaign] input').first().check()
    for(const width of [1440,1024,883,780,390,320]){
      await p.setViewportSize({width,height:width<680?824:885})
      const header=await at('header').evaluate(el=>{
        const parts=[...el.querySelectorAll('.wordmark,nav,.right')].map(e=>e.getBoundingClientRect()).filter(b=>b.width>0).sort((a,b)=>a.left-b.left)
        return parts.every((r,i)=>r.height<=el.clientHeight&&r.left>=0&&r.right<=innerWidth&&(!i||r.left>=parts[i-1].right+3))
          ?'':JSON.stringify(parts.map(b=>[b.left,b.right,b.height]))
      })
      assert.equal(header,'',locale+' header '+width+' '+header)
      if(width===390){
        await at('.mobile summary').click()
        await at('.mobile [data-process-link]').click()
        assert.equal(await at('.mobile[open]').count(),0)
      }
      await at('#workflows').evaluate(el=>el.scrollIntoView({block:'center'}))
      const outside=await at('#workflows').evaluate(root=>[root,...root.querySelectorAll('button,.guide-flow,.guide-command,li')].filter(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2).map(el=>el.tagName+' '+el.clientWidth+'/'+el.scrollWidth))
      assert.deepEqual(outside,[],locale+' '+width+' '+outside)
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false)
      if(width===1440||width===390)await screenshot(locale+'-'+width)
    }
    assert.deepEqual(await p.evaluate(()=>[document.cookie,localStorage.length,sessionStorage.length]),['',0,0])
    await p.reload()
    await at('#workflows').waitFor()
    assert.equal(await at('#workflows input:checked').count(),0)
    await p.setViewportSize({width:1440,height:940})
    console.log(product,locale,visited,'workflows tested')
  }
  assert.deepEqual(issues,[])
}finally{await browser.close()}
