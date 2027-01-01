import {test} from 'node:test'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
import {randomUUID} from 'node:crypto'
import {connector} from '../../macOS/frontier-mcp.mjs'
const engine=process.env.BOS_BROWSER??'chromium'
const product=require('playwright-core')[engine]
test('Company → Tracker → external site → CRM. Private desktop, mobile, RTL and account branding', {timeout:130000},async t=>{
  const browser=await product.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:null)})
  const a=await tenant(t,{company:"Forma Studio · DEMO"}),issues=[]
  t.after(async()=>browser.close())
  const p=await browser.newPage({viewport:{width:1384,height:924},ignoreHTTPSErrors:true})
  p.setDefaultTimeout(8500)
  const fail=str=>{issues.push(str);console.log(str.slice(0,270))}
  p.on('response',r=>{const path=new URL(r.url()).pathname
    if(r.status()>=400&&!(r.status()===401&&path==='/api/leadgen/session'))fail(r.status()+' '+path)})
  p.on('pageerror',e=>fail(e.message))
  p.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/i.test(e.text()))fail(e.text().slice(0,280))})
  await p.route('**/*',r=>{
    if(![a.origin,'null'].includes(new URL(r.request().url()).origin)){fail('external request '+new URL(r.request().url()).host);return r.abort()}
    return r.continue()
  })
  const snap=async name=>{if(process.env.BOS_SHOTS)await p.screenshot({path:process.env.BOS_SHOTS+'/bos-'+name+'-'+engine+'.png',animations:'disabled'})}
  const fit=async()=>{
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('dialog[open],.ym-inner,.ym-card,.ym-bottom,.sign-in-card,.sign-in-topbar')]
      .filter(f=>f.clientWidth&&f.scrollWidth>f.clientWidth+4).map(f=>f.className)),[])
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  }
  try{
    await p.goto(a.origin)
    await p.locator('input[name=login]').waitFor()
    await fit()
    await p.locator('input[name=login]').fill(a.input.email)
    await p.locator('input[name=password]').fill(a.input.password)
    await p.locator('.sign-in-submit').click()
    await p.locator('[data-webdesk=thread] .wd-logo').click()
    await p.locator('.ym[data-page=overview] .ym-page-heading').waitFor()
    await p.locator('.ym-home-agent').waitFor({state:'attached'})
    await fit()
    await p.keyboard.press('Escape')
    if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape')
    const one=x=>p.locator(x).first()
    const act=id=>p.locator('[data-bos="'+id+'"]')
    const menu=async()=>{await p.locator('[data-bos=suite]:visible,[data-bos=phone-suite]:visible').first().click()
      await act('visual').waitFor()}
    const go=async module=>{
      await p.locator('[data-suite="'+module+'"]>button').click()
    }
    const locale=async lang=>{
      await p.locator('.ya-locale select').first().selectOption(lang)
      await p.locator('html[lang="'+lang+'"]').waitFor({state:'attached'})
      await p.locator('.ya-locale select:not([disabled])').first().waitFor({state:'attached'})
      await p.waitForTimeout(190)
    }
    await menu()
    await act('visual').click()
    await p.fill('input[name=mark]','FS')
    await p.click('.bc-config button[data-tone=mint]')
    await act('brand-save').click()
    await p.locator('[data-brand=mint]').waitFor()
    assert.equal(await act('company').locator('i').innerText(),'FS')
    await fit()
    await locale('en')
    await go('Tracker')
    await p.locator('.buyer-performance').waitFor()
    await one('.buyer-tracker-actions a[href*=createCampaign]').click()
    await p.locator('[name=campaignName]').fill('North · Demo')
    await p.locator('[name=target]').fill('https://example.com/north?utm_medium=paid')
    const create=p.waitForResponse(r=>r.url().includes('/buying/campaigns')&&r.request().method()==='POST')
    await act('link-save').click()
    assert.equal((await create).status(),201)
    const row=p.locator('[data-bos-link]')
    await row.waitFor()
    const url=new URL(await row.locator('.bp-url>input').inputValue())
    const cid=await row.getAttribute('data-bos-link')
    assert.equal(url.searchParams.get('cid'),cid)
    assert.equal(url.searchParams.get('utm_source'),'meta')
    assert.equal(url.searchParams.get('utm_medium'),'paid')
    await row.locator('.bp-url button').click()
    await row.locator('.buyer-campaign-link').getByText(/Copied|manually|Скопійовано|вручну/i).first().waitFor()
    await fit()
    p.on('dialog',dialog=>dialog.accept())
    await row.locator('[data-archived=false]').click()
    await row.locator('[data-archived=true]').click()
    await row.locator('[data-archived=false]').waitFor()
    const login=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
    const ownerApi=async(path,body)=>(await a.query(path,{body,headers:{cookie:login.cookie}})).data
    const sourceId=(await ownerApi('/api/leadgen/buying/campaigns?channel=meta')).sources[0].id
    const key=await ownerApi('/api/admin/leadgen/intake-keys',{action:'rotate',sourceId})
    const send=async(path,body)=>{
      const resp=await a.query('/v1/'+path,{body,server:true,headers:{authorization:'Bearer '+key.token}})
      assert.equal(resp.status,201)
    }
    // Synthetic events in an isolated disposable test tenant. No outside traffic.
    for(let n=0;n<25;n++)await send('visits',{cid,visitId:randomUUID(),device:n%4===0?'desktop':'mobile',utm_source:'meta',utm_medium:'paid'})
    for(let n=0;n<6;n++)await send('leads',{cid,firstName:'Demo',lastName:'Example '+String.fromCharCode(n+65),
      phone:'+1202555011'+n,zip:'90210',address:'TEST site',externalId:'demo-'+randomUUID(),
      consent:{allowed:true,capturedAt:new Date().toISOString(),textVersion:'test-only'}})
    await row.locator('a[href*="traffic"]').click()
    await p.locator('.buyer-score-table tbody tr').first().waitFor()
    const cells=await one('.buyer-score-table tbody tr').innerText()
    assert.match(cells,/North · Demo/);assert.match(cells,/\b25\b/);assert.match(cells,/\b6\b/)
    await fit()
    await snap('tracker')
    await p.locator('.buyer-report-tools a').first().click()
    await p.locator('[data-bos-link][data-selected=true]').waitFor()
    await p.setViewportSize({width:375,height:802})
    await fit();await snap('link-phone')
    await p.setViewportSize({width:1384,height:924})
    await menu();await go('CRM')
    await p.locator('.ym[data-product=CRM]').waitFor()
    await p.getByText(/^6$/).first().waitFor()
    await fit();await snap('crm')
    await menu();await fit()
    assert.equal(await act('company').locator('i').innerText(),'FS')
    await snap('suite')
    const simulate=await connector('codex',async(url,init)=>{
      const u=new URL(url)
      const reply=await a.query(u.pathname+u.search,{body:JSON.parse(init.body)})
      return Response.json(reply.data,{status:reply.status})
    })
    const rpc=(method,params={})=>simulate({jsonrpc:'2.0',method,params,id:1})
    const call=async(name,args={})=>JSON.parse((await rpc('tools/call',{name,arguments:args})).result.content[0].text)
    await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'TEST',version:'1'}})
    const {code}=await call('bos_pair')
    await p.locator('[data-connector=local-agent]').click()
    await p.locator('.bf-agents input[dir=ltr]').fill(code)
    await p.locator('[data-scope=sales]').click()
    await p.locator('[data-scope=traffic]').click()
    await p.locator('.bf-check input').check()
    await p.locator('.bf-grant').click()
    await p.locator('.bf-revoke').waitFor()
    assert.equal((await call('bos_my_day')).error,'access_denied')
    const sales=await call('bos_sales_summary')
    const traffic=await call('bos_traffic_summary')
    assert.equal(sales.area,'sales',sales.error)
    assert.equal(traffic.area,'traffic',traffic.error)
    assert.equal(sales.today.total,6)
    assert.equal(traffic.today.visits,25)
    assert.equal(traffic.today.submitted,6)
    for(const marker of [a.input.email,a.input.company,'North','Demo',cid,'+120255501','90210']){
      assert.ok(!JSON.stringify({sales,traffic}).includes(marker))
    }
    const review=await call('bos_request_review',{area:'sales',choice:'intake'})
    assert.match(review.id,/^[a-f0-9-]{36}$/)
    await p.locator('.bf nav button').last().click()
    await p.locator('.bf-row[data-ready=true] .ym-primary').first().click()
    await p.locator('[data-bos-report=sales]').waitFor()
    assert.equal((await call('bos_review_status',{id:review.id,area:'sales'})).decision,'opened')
    await snap('agent')
    await p.locator('[data-report=traffic]').click()
    await p.locator('[data-bos-report=traffic]').waitFor()
    if(engine==='chromium'){
      const image=p.waitForEvent('download')
      await p.locator('[data-export=counts]').click()
      const receipt=await image
      assert.match(receipt.suggestedFilename(),/^bOS-traffic-.*png$/)
      assert.equal(await receipt.failure(),null)
      await receipt.delete()
    }
    await p.locator('.bf nav button').nth(2).click()
    await p.locator('.bf-revoke').click()
    await p.locator('.bf-revoke').waitFor({state:'hidden'})
    assert.equal((await call('bos_sales_summary')).error,'access_denied')
    await p.keyboard.press('Escape')
    await p.locator('.bf').waitFor({state:'hidden'})
    await go('Workspace')
    await p.locator('.ym-home-agent').waitFor({state:'attached'})
    await p.waitForTimeout(270)
    await fit();await snap('workspace')
    for (const [text,area,width] of [['/traffic','traffic',1296],['дай мені апдейт по лідам','sales',390],['דוח תנועה','traffic',375],['сводка по заявкам','sales',1260]]) {
      await p.setViewportSize({width,height:873})
      const box=p.locator('.aj-compose textarea:visible').first()
      await box.fill(text)
      await box.press('Enter')
      await p.locator('[data-bos-report="'+area+'"]').waitFor()
      await fit()
      await p.keyboard.press('Escape')
      await p.locator('.bf').waitFor({state:'hidden'})
    }
    await p.keyboard.press('Escape')
    if(await p.locator('dialog[open]').count())await p.keyboard.press('Escape')
    await menu()
    for(const lang of ['he','ru','uk','en']){
      await p.setViewportSize({width:1192,height:882})
      await locale(lang)
      assert.equal(await p.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr')
      for(const width of [1120,820,375,330]){
        await p.setViewportSize({width,height:810})
        await fit()
        if(width===375)await snap('suite-'+lang)
      }
    }
    assert.equal(p.context().pages().length,1)
    assert.deepEqual(issues,[])
  }catch(e){
    await snap('suite-fail')
    console.log(p.url().split('?')[0],(await p.locator('body').innerText()).slice(250,670))
    throw e
  }
})
