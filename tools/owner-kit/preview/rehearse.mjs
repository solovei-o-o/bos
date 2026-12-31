import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {realpathSync,readdirSync} from 'node:fs'
import {chromium} from '../vendor/playwright-core/index.mjs'
import {verifiedFiles} from '../../bOS-X/Company/Server/verify.mjs'

const company=resolve(import.meta.dirname,'../../bOS-X/Company')
const signer='@@PIN@@'
const args=process.argv.slice(2)
assert.ok(args.every(a=>['--review','--on-device'].includes(a)))
const review=args.includes('--review'),onDevice=args.includes('--on-device')
const checked=verifiedFiles(signer,join(company,'Server'))
assert(checked.status.verifiedPin&&checked.status.release==='@@VERSION@@')
let shutting=false,child,browser
const cleanup=[],abort=new AbortController()
const done=Promise.withResolvers()
const end=()=>{if(shutting)return;shutting=true;done.resolve()}
for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,end)
process.umask(0o077)
// No reservations, external keys, connected assets or sync in this rehearsal.
globalThis.fetch=async()=>{throw new Error('Offline preview')}
const {makeOffice}=await import('./seed.mjs')
const ask='Що потребує уваги на початку дня? Дай коротке зведення українською, спираючись лише на числа у звіті.'
const warning='ДЕМО · Тимчасова компанія. Використовуйте лише вигадані приклади. Не вводьте справжніх ключів і паролів.'
const lang='uk-UA'
const create=async (office,person,isOwner)=>{
  const {a}=office
  // Self-signed, freshly generated local TLS is confined to this disposable
  // browser context. External navigations and service workers are disabled.
  assert.match(a.origin,/^https:\/\/127\.0\.0\.1:[0-9]+$/)
  const c=await browser.newContext({locale:lang,ignoreHTTPSErrors:true,serviceWorkers:'block',acceptDownloads:false,
    viewport:review?{width:1410,height:940}:null,colorScheme:'dark'})
  await c.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),path=u.pathname
    if(u.origin!==a.origin)return r.abort('blockedbyclient')
    if(!['GET','HEAD'].includes(req.method())){
      if(/^\/api\/(?:bos\/(?:connectors|care|development|locker|crew-join)|leadgen\/phone|team\/(?:mail|auth\/start))/.test(path)||
          (path==='/api/bos/agents'&&['models','provider'].includes(req.postDataJSON()?.action))){
        return r.fulfill({status:403,json:{code:'preview_only',message:'Offline rehearsal'}})
      }
    }
    return r.continue()
  })
  if(c.routeWebSocket)await c.routeWebSocket('**/*',ws=>ws.close())
  const p=await c.newPage()
  c.on('page',opened=>{if(opened!==p)void opened.close().catch(()=>{})})
  p.setDefaultTimeout(15500)
  p.on('close',()=>{if(!review&&browser.contexts().every(ctx=>!ctx.pages().some(tab=>!tab.isClosed())))end()})
  p.on('pageerror',err=>{if(review)console.error('Page error',err.message.slice(0,100))})
  const m=await p.goto(a.origin+'/crm')
  assert.equal(m.status(),200)
  await p.locator('input[name=login]').fill(person.email)
  await p.locator('input[name=password]').fill(person.password)
  await p.locator('.sign-in-submit').click()
  if(isOwner){
    await p.locator('.ym[data-page=overview]').waitFor()
    await p.goto(a.origin+'/crm?view=agentHub')
    await p.locator('[data-bos=agents] .ah-tree').waitFor()
    await p.locator('[data-agent-prompt]').fill(onDevice?ask:'Старт дня · зібрати показники команди, завдань і воронки')
  }else{
    await p.locator('.ia-lock .ia-browser input').fill('Studio Mac')
    await p.locator('.ia-browser [type=submit]').click()
    await office.pair((await p.locator('.ia-code').innerText()).replace(/\s/g,'').toLowerCase())
    await p.locator('.ia-browser button').click({timeout:800}).catch(()=>{})
    await p.locator('[data-office-edition=focus]').waitFor()
    await p.locator('[data-tool=agents]').click()
    await p.locator('[data-agent-tab=requests]').click()
    await p.locator('[data-delivery=waiting]').waitFor()
  }
  return p
}
async function selftest(office,main,employee){
 const out=realpathSync(process.env.BOS_EVIDENCE)
 const delivery=realpathSync(resolve(company,'../..'))
 assert(out!==delivery&&!out.startsWith(delivery+'/')&&readdirSync(out).length===0,'Use an empty QA folder outside the kit')
 const snap=async(p,id)=>{await p.waitForTimeout(360);await p.screenshot({path:join(out,id+'.png'),animations:'disabled'})}
 const step=async(p,id)=>{const a=p.locator(id).first();await a.waitFor();await a.click()}
 const close=async p=>{await p.keyboard.press('Escape');await p.locator('dialog[open]').waitFor({state:'hidden'})}
 const {a,rev}=office
 const nav=async(view,ready)=>{await main.goto(a.origin+'/crm?view='+view);await main.locator(ready).waitFor()}
 const map=main.locator('[data-bos=agents]')
 const child=employee.locator('dialog[open]')
 assert(await map.locator('[data-agent-id]').count()===6)
 assert.equal(await employee.locator('[data-tool=ledger]').count(),0)
 assert.equal(await employee.locator('[data-agent-tab=services]').count(),0)
 await snap(main,'map');await snap(employee,'colleague')
 if(onDevice)await map.locator('.ah-consent input[type=checkbox]').check()
 await step(main,'[data-agent-action=run]')
 const modal=main.locator('dialog[open]')
 await modal.locator('[data-agent-phase=ready]').nth(3).waitFor({timeout:84000})
 await snap(main,'result')
 if(onDevice)assert((await main.locator('dialog[open] [data-agent-answer]').innerText()).length>25)
 await close(main)
 await step(main,'[data-agent-tab=requests]')
 await main.locator('[data-delivery=waiting]').waitFor()
 await step(employee,'[data-delivery=waiting]')
 await step(employee,'dialog[open] [data-agent-action=run]')
 await child.locator('[data-agent-phase=ready]').waitFor()
 await close(employee)
 await employee.locator('[data-delivery=review]').waitFor({timeout:12800})
 await employee.locator('[data-delivery=review]').click()
 await child.locator('textarea').fill('Тестовий прототип перевірено. Залишилася перевірка воронки.')
 await main.locator('[data-delivery=review]').waitFor({timeout:5000})
 const assigned=performance.now()
 await child.locator('[type=submit]').click()
 await employee.locator('[data-delivery=shared]').waitFor()
 await main.locator('[data-delivery=shared]').waitFor({timeout:5000})
 console.log('Both windows show shared report (ms)',Math.round(performance.now()-assigned))
 await step(main,'[data-delivery=shared]')
 assert((await modal.innerText()).includes('Тестовий прототип перевірено'))
 await snap(main,'shared')
 await close(main)
 await nav('accessMap','[data-bos=access-map] .ia-forest')
 await step(main,'.ia-screen')
 assert.match(await main.locator('.ia-outcome').innerText(),/Studio Mac/)
 await snap(main,'access')
 await step(main,'[data-iam=matrix]')
 await main.locator('[data-iam-matrix]').waitFor()
 await snap(main,'matrix')
 await nav('processStudio&diagram='+rev,'[data-bos=processStudio]')
 await main.getByText('Перший запуск клієнта',{exact:true}).or(main.locator('input[value="Перший запуск клієнта"]')).first().waitFor()
 await snap(main,'studio')
 await nav('erp','[data-bos=erp]')
 await snap(main,'erp')
 await nav('space&mode=cloud&scene=orbit&desk=apps','[data-webdesk=apps]')
 await step(main,'[data-item=agentHub]')
 await main.locator('[data-bench] canvas[data-dock=ready]').waitFor()
 await main.locator('[data-terminal-app] [data-bos=agents] .ah-tree').waitFor()
 await snap(main,'desk')
 assert.equal(await main.evaluate(()=>fetch('https://outside.invalid/blocked').then(()=>false,()=>true)),true)
 if(onDevice){const n=a.db.prepare('select sum(tokens) qty from bos_ai_usage').get().qty;assert(n>0);console.log('On-device tokens',n)}
 console.log('Verified owner + restricted employee, modules, private report, shared response, access, funnel, ERP, 3D.',onDevice?'Qwen 4B':'Counters')
}

try{
  console.log(warning)
  console.log('Готую локальні ролі, процес, агентів та доручення.')
  let agent
  if(onDevice){
    console.log('Завантажую Qwen 4B з диска. Платні сервіси вимкнені.')
    const {alias,runModel}=await import('../../bOS-X/Company/Server/runtime/x/runner.mjs')
    const {localWorker}=await import('../../bOS-X/Company/Server/runtime/local-model.mjs')
    child=await runModel({path:join(company,'AI'),model:'4b',signal:abort.signal})
    agent=localWorker({model:alias('4b'),processor:{type:'server',model:'4b'},exchange:(...params)=>child.exchange(...params)})
  }
  const office=await makeOffice({after(fn){cleanup.push(fn)}},agent)
  if(shutting)throw Error('Closed')
  browser=await chromium.launch({channel:'chrome',headless:review,chromiumSandbox:true,handleSIGINT:false,handleSIGTERM:false,handleSIGHUP:false,
    args:['--disable-background-networking','--disable-sync','--no-default-browser-check','--no-first-run','--disable-extensions','--disable-component-update','--disable-default-apps','--disable-notifications']})
  browser.on('disconnected',end)
  const colleague=await create(office,office.worker,false)
  const main=await create(office,office.a.input,true)
  await main.bringToFront()
  if(review)await selftest(office,main,colleague)
  else{
    console.log('Власник · у карті агентів підтвердьте обраний режим і натисніть «Запустити». У Studio є воронка з тестом на 1 000 звернень.')
    console.log('Працівниця · в іншому вікні відкрийте доручення, запустіть перевірку й поділіться власним висновком.')
    console.log('Щоб завершити, закрийте обидва тестові вікна або натисніть Ctrl+C тут. Сеанс обмежено 60 хвилинами.')
    const deadline=setTimeout(end,3600000)
    try{await done.promise}finally{clearTimeout(deadline)}
  }
}catch(e){
  if(review)throw e
  if(!shutting){
    process.exitCode=1
    console.error('Перевірте наявність Google Chrome і вільної пам’яті. Для режиму лічильників без моделі запустіть bash "Try bOS.command" --counters.')
  }
}finally{
  shutting=true
  await browser?.close().catch(()=>{})
  for(const fn of cleanup.reverse())await fn()
  abort.abort()
  await child?.stop()
  console.log('Тестове середовище закрито.')
}
