// Public and signed-in quoting. Trap every network request before it leaves the browser.
import {createRequire} from 'node:module'
import {mkdtempSync,readFileSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {synthetic,token} from './mock.mjs'
import {makeUI} from '../ui/build.mjs'
import {issuer,prefix} from '../logic.mjs'
import {hour} from '../prices.mjs'

const engine=process.argv[2]||'chromium'
const browserType=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')[engine]
const dir=mkdtempSync(join(tmpdir(),'bos-x-quote-'))
const release='a'.repeat(64),base=issuer+prefix
const files=await makeUI(dir,'public',release)
const evidence=process.env.BOS_EVIDENCE
if(evidence)mkdirSync(evidence,{recursive:true})
const browser=await browserType.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}: {})})
const ctx=await browser.newContext({viewport:{width:1440,height:940},locale:'uk-UA'})
let mode='ok',prices=0
const errors=[],requests=[]
const market=async()=>{
  ++prices
  if(mode==='offline')throw Error('offline')
  const at=Date.now(),gpu={gpu:'RTX 5000Ada',region:'South Korea, KR',ram:32760,hourly:.4377777777777778,
    storage:2/15,down:1/768,up:1/768,ends:at+2203*hour}
  if(mode==='short')return {at,offers:[{...gpu,ends:at+719*hour}],additional:[
    {...gpu,gpu:'RTX A6000',region:'Finland, FI',ram:49140,hourly:.527,storage:.56},
    ...Array.from({length:6},(_,i)=>({...gpu,gpu:'L40S',region:'New York, US',ram:46068,hourly:.63+i*.005,storage:.49}))
  ]}
  return {at,offers:mode==='empty'?[]:mode==='changed'?[gpu]:[
    {...gpu,gpu:'RTX 5090',hourly:.4,region:'South Korea, KR',ends:at+115*hour,down:.007},
    gpu,{...gpu,gpu:'RTX A6000',region:'Virginia, US',hourly:.5555555555555556,ram:49140,storage:4/15,down:1/256,up:1/256},
    {...gpu,gpu:'A40',region:'Belgium, BE',ram:46068,hourly:.563333333},
    {...gpu,gpu:'RTX 4090',region:'Munich, DE',ram:49140,hourly:.2}
  ]}
}
const test=synthetic({release,files,market,staticFile:async f=>new Response(readFileSync(join(dir,f)))})
await ctx.route('**/*',async r=>{
  const q=r.request(),url=new URL(q.url())
  if(url.origin!==issuer||!url.pathname.startsWith(prefix)||url.search) {
    errors.push('Unexpected request')
    return r.abort('failed')
  }
  const route=url.pathname.slice(prefix.length)
  if(route==='market.json'){
    assert.equal(q.method(),'GET')
    assert.equal(q.postData(),null)
    for(const field of ['authorization','cookie','referer','x-bos-setup'])assert.equal((await q.allHeaders())[field],undefined)
  }
  if(route.startsWith('api/')){
    requests.push(route)
    assert.equal(route,'api/options')
  }
  const result=await test.app(new Request(url,{method:q.method(),body:q.postData(),headers:await q.allHeaders()}))
  await r.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())})
})
const page=await ctx.newPage()
const el=selector=>page.locator(selector)
page.setDefaultTimeout(7500)
page.on('pageerror',err=>errors.push(err.message))
page.on('console',msg=>{if(/Content Security Policy|violates the following|Refused to/.test(msg.text()))errors.push(msg.text())})
const ready=()=>el('.schedules').waitFor()
const period=s=>el('[data-period="'+s+'"]').click()
const amt=async()=>Number((await el('.amount').innerText()).match(/\d+\.\d+/)[0])
async function snap(tag){
  await page.evaluate(()=>document.fonts.ready)
  const width=page.viewportSize().width
  const over=await page.evaluate(()=>[...document.querySelectorAll('.panel,.panel *,.cost-page,.cost-page *')].filter(e=>e.clientWidth>5&&e.scrollWidth-e.clientWidth>3&&e.nodeName!=='INPUT').map(e=>[e.className,e.scrollWidth,e.clientWidth]).slice(0,8))
  assert.equal(await page.evaluate(()=>document.scrollingElement.scrollWidth),width)
  // Playwright injects an inline style to sync WebKit screenshots. Keep CSP
  // enforcement on both browsers and take visual captures on Chromium only.
  if(evidence&&engine==='chromium')await page.screenshot({path:join(evidence,engine+'-'+tag+'.png'),fullPage:true,caret:'initial'})
  assert.deepEqual(over,[],tag+' clipped: '+JSON.stringify(over))
}
try{
  await page.goto(base+'#cost/uk')
  await ready()
  assert.match(page.url(),/#cost\/uk$/)
  assert.equal(await el('.gpu-option').count(),3)
  assert.match(await el('.bill-part.compute').innerText(),/5000 Ada/)
  assert.equal(await el('[data-period=auto]').getAttribute('aria-pressed'),'true')
  assert.equal(await el('[name=sessions]').inputValue(),'12')
  assert.equal(await el('[name=pause]').inputValue(),'5')
  assert.equal(await el('[name=onDays]').inputValue(),'22')
  assert.match(await el('.bill-part.compute').innerText(),/48\.57/)
  await snap('auto')
  await el('.tune summary').click()
  await el('.basis input').check()
  assert.equal(await amt(),80.76)
  assert.match(await el('.saving').innerText(),/367\.24/)
  assert.match(await el('.stop-note').innerText(),/88\.22/)
  await el('.team-usage input[type=range]').focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await el('[name=sessions]').inputValue(),'13')
  assert.equal(await amt(),82.48)
  await el('[name=sessions]').fill('4')
  assert.equal(await amt(),67)
  await el('[name=active]').fill('0.5')
  assert.equal(await amt(),64.18)
  await el('[name=active]').fill('5')
  await el('[name=sessions]').fill('36')
  assert.equal(await amt(),122.06)
  await el('[name=sessions]').fill('0')
  assert.equal(await amt(),60)
  assert.match(await el('.wire.bill-part').innerText(),/0 GB/)
  await el('[name=sessions]').fill('12')
  await el('[name=pause]').selectOption('2')
  assert.equal(await amt(),75.13)
  await el('[name=pause]').selectOption('30')
  assert.equal(await amt(),127.7)
  await el('[name=idle]').fill('6')
  assert.equal(await el('.stop-note').count(),0)
  assert.equal(await el('.saving.extra').count(),1)
  await el('[name=idle]').fill('')
  await el('[name=active]').fill('720')
  await el('[name=onDays]').fill('30')
  assert.equal(await amt(),367.24)
  assert.equal(await el('.usage-notice').count(),1)
  await el('.restore').click()
  assert.equal(await amt(),80.76)
  await el('[name=warm]').fill('0')
  await el('[name=initial]').fill('0')
  assert.equal(await amt(),78.81)
  await el('.period-switch button').last().click()
  assert.equal(await el('[name=onDays]').inputValue(),'20')
  assert.match(page.url(),/#cost\/uk\/auto\/28$/)
  assert.match(await el('.compute.bill-part').innerText(),/40 год/)
  await el('.period-switch button').first().click()
  await el('.tune button').click()
  await el('.tune summary').click()
  for(const [w,h,l] of [[1280,720,'uk'],[1024,768,'en'],[900,740,'ru'],[800,700,'he'],[360,800,'uk'],[320,700,'he'],[320,700,'ru'],[375,740,'en']]){
    await page.setViewportSize({width:w,height:h})
    await el('header select').selectOption(l)
    await page.waitForFunction(lang=>document.documentElement.lang===lang&&location.hash==='#cost/'+lang,l)
    await snap('auto-'+l+w)
  }
  await page.setViewportSize({width:1440,height:940})
  await el('header select').selectOption('uk')
  assert.deepEqual(requests,[])
  assert.equal(prices,1)
  await period('month')
  assert.match(page.url(),/#cost\/uk\/month$/)
  await snap('month')
  await el('.tune summary').click()
  await el('.basis input').check()
  assert.equal(await amt(),367.24)
  await el('.gpu-option').nth(1).click()
  assert.equal(await amt(),452.12)
  await period('work')
  assert.equal(await amt(),135.13)
  assert.equal(await el('.idle.bill-part').count(),1)
  await el('[name=work]').fill('90')
  await el('[name=idle]').fill('0.5')
  assert.equal(await amt(),117.69)
  await el('[name=down]').fill('120')
  assert.equal(await amt(),117.81)
  await snap('custom')
  await el('.tune button').click()
  await period('trial')
  assert.equal(await amt(),1.07)
  assert.equal(await el('.gpu-option').count(),4)
  assert.equal(await el('.idle.bill-part').count(),0)
  assert.match(page.url(),/#cost\/uk\/trial$/)
  await el('.tune summary').click()
  await snap('trial')
  await el('.gpu-option').first().focus()
  await page.keyboard.press('ArrowDown')
  assert.equal(await el('.gpu-option input').nth(1).isChecked(),true)
  await page.reload()
  await ready()
  assert.equal(await el('[data-period="trial"]').getAttribute('aria-pressed'),'true')
  await period('work')
  await el('.gpu-option').last().click()
  mode='changed'
  await el('.cost-tools div button').click()
  await el('.positions .cost-message').waitFor()
  assert.equal(await el('.gpu-option').count(),1)
  mode='ok'
  await el('.cost-tools div button').click()
  await el('.gpu-option').nth(2).waitFor()
  await period('work')
  for(const [w,h,l] of [[1280,720,'uk'],[1024,768,'en'],[900,700,'ru'],[800,700,'he'],[360,800,'uk'],[320,700,'he'],[320,700,'ru'],[375,740,'en']]){
    await page.setViewportSize({width:w,height:h})
    await el('header select').selectOption(l)
    await page.waitForFunction(lang=>document.documentElement.lang===lang&&location.hash==='#cost/'+lang+'/work',l)
    if(w===800||w===320)await el('.tune:not([open]) summary').count().then(async n=>{if(n)await el('.tune summary').click()})
    await snap('work-'+l+w)
  }
  await page.setViewportSize({width:1440,height:900})
  await el('header select').selectOption('uk')
  await el('.sheet .cta').click()
  await el('#token').waitFor()
  assert.deepEqual(requests,[])
  await el('#token').fill(token)
  await el('.cost-link').click()
  await ready()
  assert.equal(await el('#token').count(),0)
  assert.ok(!page.url().includes(token))
  await page.goBack()
  await el('#token').waitFor()
  assert.equal(await el('#token').inputValue(),token)
  assert.deepEqual(requests,[])
  await el('form .cta').click()
  await el('fieldset .cost-link').waitFor()
  await el('.terms input').check()
  assert.equal(await el('form .cta').isEnabled(),true)
  await el('fieldset .cost-link').click()
  await ready()
  assert.match(await el('.bill-part.vps').innerText(),/DigitalOcean/)
  await period('month')
  await el('.tune summary').click()
  await el('.basis input').check()
  assert.equal(await amt(),327.24)
  await el('.cost-tools .back').click()
  assert.equal(await el('.terms input').isChecked(),false)
  assert.equal(await el('form .cta').isDisabled(),true)
  await snap('quoted')
  assert.deepEqual(requests,['api/options'])
  assert.deepEqual(test.orders,[])
  assert.deepEqual(await page.evaluate(()=>[...Object.keys(localStorage),...Object.keys(sessionStorage)]),[])
  mode='offline'
  await page.goto(base+'#cost/en')
  await page.waitForFunction(()=>document.documentElement.lang==='en'&&location.hash==='#cost/en').catch(async e=>{
    console.error(await page.evaluate(()=>[location.hash,document.documentElement.lang,document.querySelector('h1')?.innerText]))
    throw e
  })
  await page.reload()
  await ready()
  assert.match(await el('.cost-message').innerText(),/unavailable/)
  assert.equal(await el('.cost-tools bdi').count(),0)
  await snap('unavailable')
  mode='short'
  await el('.cost-tools div button').click()
  await el('.market-note').waitFor()
  assert.equal(await el('.gpu-option').count(),4)
  assert.equal(await el('.market-switch button').last().getAttribute('aria-pressed'),'true')
  assert.match(await el('.sheet .cta').innerText(),/Refresh/)
  await snap('market-only')
  await el('.offer-more').click()
  assert.equal(await el('.gpu-option').count(),7)
  await el('.gpu-option').last().click()
  await el('.offer-more').click()
  assert.equal(await el('.gpu-option').count(),5)
  assert.equal(await el('.gpu-option input:checked').count(),1)
  await el('.other-period').click()
  assert.match(page.url(),/#cost\/en\/auto\/28$/)
  assert.equal(await el('.gpu-option').count(),1)
  assert.equal(await el('[name=onDays]').inputValue(),'20')
  await period('month')
  assert.match(page.url(),/#cost\/en\/month\/28$/)
  assert.match(await el('.compute.bill-part').innerText(),/672/)
  assert.equal(await el('.market-switch button').first().getAttribute('aria-pressed'),'true')
  await period('work')
  assert.match(await el('.compute.bill-part').innerText(),/160/)
  await page.reload()
  await ready()
  await snap('four-weeks')
  assert.equal(await el('.period-switch button').last().getAttribute('aria-pressed'),'true')
  await el('.period-switch button').first().click()
  await el('.market-note').waitFor()
  await el('.market-switch button').first().click()
  assert.equal(await el('.gpu-option').count(),0)
  await el('.market-switch button').last().click()
  assert.equal(await el('.gpu-option').count(),4)
  mode='empty'
  await el('.cost-tools div button').click()
  await el('.vacant').waitFor()
  assert.equal(await el('.gpu-option').count(),0)
  mode='ok'
  await el('.cost-tools div button').click()
  await el('.positions label').first().waitFor()
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,['api/options'])
  console.log(engine,'PASS, public queries',prices,'options',requests.length,'orders',test.orders.length)
}finally{
  await browser.close()
  rmSync(dir,{recursive:true,force:true})
}
