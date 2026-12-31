// node site/cloud/manual/book.e2e.mjs [Company/Guide.html]
// No host account, browser profile or network connection is needed.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFile,mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {catalog} from '../handbook.mjs'
import {version} from '../kits.mjs'
import {buildBook} from './book.mjs'

const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const dir=await mkdtemp(join(tmpdir(),'bOS Guide · '))
const evidence=process.env.BOS_EVIDENCE
const questions={
 'як запросити колегу':'workspace/1',
 'підключити Hermes':'workspace/12',
 'як підключити OpenClaw':'workspace/12',
 'Qwen Code':'workspace/12',
 'без інтернету':'offline/2',
 'локальна модель':'local/5',
 'дізнатись про рівні':'orbit/4',
 'мій прогрес':'workspace/10',
 'invite employee':'workspace/1',
 'setup Hermes':'workspace/12',
 'install offline':'offline/2',
 MCP:'workspace/12',
 'пригласить коллегу':'workspace/1',
 'דוחות':'workspace/9',
 'שבוע':'workspace/10',
 'גישה':'workspace/1',
 'התקנה ללא אינטרנט':'offline/2',
 'продовжити розробку':'agents/2',
 'зробити бекап':'local/7',
 'відновити офіс':'local/7',
 'чим відрізняються кімната і тред':'orbit/3',
 'праворуч у Codex':'companion/3',
 'що нового':'review/',
 'OpenProject BookStack':'packages/4',
 'BOS_PRIVATE_CONNECTORS_FILE':'packages/5',
 'встановити BitLaunch':'x/2',
 'Uncensored':'x/3',
 'Vast.ai':'x/4',
 'втратив вкладку':'x/7',
 '/flow campaign':'workspace/flow',
 'workflow checklist':'workspace/flow',
 'автопауза GPU':'x/5',
 'תהליך עבודה':'workspace/flow',
 'як розгорнути в іншій компанії':'offline/2'
}
async function inspect(browser,kind,company,file){
 const locale=company?'he-IL':'uk-UA'
 const page=await browser.newPage({locale,offline:true,viewport:{width:1376,height:858}})
 const issues=[]
 try{
  page.setDefaultTimeout(5000)
  page.on('pageerror',error=>issues.push(error.message))
  page.on('console',message=>{if(message.type()==='error')issues.push(message.text())})
  page.on('request',req=>{if(!req.url().startsWith('file:'))issues.push('outbound')})
  const src=pathToFileURL(file).href
  await page.goto(src)
  const q=page.locator('#q')
  await q.waitFor()
  assert.equal(await page.locator('#lang').inputValue(),locale.split('-')[0])
  const amount=catalog.length-(company?2:0)
  const scan=await page.evaluate(()=>{
   const ids=[...document.querySelectorAll('[id]')].map(e=>e.id)
   const articles=[...document.querySelectorAll('article[data-key]')]
   return {count:articles.length,active:articles.find(a=>!a.hidden)?.id,entries:document.querySelectorAll('nav a').length,
     broken:[...document.querySelectorAll('a')].map(a=>a.getAttribute('href')).filter(h=>!(h.startsWith('#')&&ids.includes(h.slice(1)))&&!h.startsWith('https://')),
     unique:ids.length===new Set(ids).size}
  })
  assert.deepEqual(scan,{count:amount,active:'workspace/',entries:amount,broken:[],unique:true})
  const targets={
    'workspace/12':'З’єднати власного агента','workspace/flow':'Від команди в треді до виконаного завдання',
    'orbit/flow':'Процеси в кімнаті','review/changes-10-2':'Робочі процеси у 10.2.0',
    'review/changes-10-3':'Окреме встановлення у 10.3.1','packages/4':'Підключення сервісів',
    'agents/packages':'Installing optional applications and service connectors',
    'agents/flow':'Work through a checklist','companion/flow':'Показати процес',
    'agents/7':'Where to make changes','x/2':'BitLaunch з окремим GPU','x/5':'Автопауза GPU'
  }
  for(const [id,title] of Object.entries(targets)){
    assert.equal(await page.evaluate(id=>document.getElementById(id)?.textContent,id),title,id)
  }
  const active=page.locator('article:not([hidden])')
  const go=async(key)=>{
   await page.waitForFunction(id=>location.hash==='#'+id&&document.activeElement?.id===id,key)
   assert.equal(await active.getAttribute('id'),key.split('/')[0]+'/')
  }
  for(const [request,id] of Object.entries(questions)){
   await q.fill(request)
   assert.equal(await page.locator('#index a').first().getAttribute('href'),'#'+id,request)
   assert.equal(page.url(),src)
  }
  await q.press('Enter')
  await go('offline/2')
  await page.keyboard.press('Control+k')
  assert.equal(await q.evaluate(el=>document.activeElement===el),true)
  await q.fill('MCP')
  await q.press('ArrowDown')
  assert.equal(await page.locator('nav :focus').getAttribute('href'),'#workspace/12')
  await page.keyboard.press('Enter')
  await go('workspace/12')
  await page.goBack()
  await go('offline/2')
  await page.goForward()
  await go('workspace/12')
  await page.keyboard.press('/')
  await q.press('Escape')
  assert.equal(await page.locator('#index a').count(),amount)
  await q.fill('MCP 86739127')
  assert.equal(await page.locator('#index a').count(),0)
  await q.press('Enter')
  assert.equal(page.url(),src+'#workspace/12')
  await page.locator('#empty').click()
  assert.equal(await q.inputValue(),'')
  for(const [width,height,lang] of [[1440,940,'uk'],[1024,728,'en'],[815,600,'ru'],[800,530,'he'],[360,685,'en'],[320,560,'uk'],[320,466,'he']]){
   await page.setViewportSize({width,height})
   await page.locator('#lang').selectOption(lang)
   assert.equal(await page.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr')
   await q.fill('підключити Hermes')
   await q.press('Enter')
   await go('workspace/12')
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),kind+' search '+width)
   await q.press('Escape')
   const bad=await page.evaluate(()=>{
    const cards=[...document.querySelectorAll('article')]
    for(const a of cards)a.hidden=false
    const failures=cards.filter(a=>a.scrollWidth>a.clientWidth+1).map(a=>a.dataset.key)
    for(const a of cards)a.hidden=a.id!=='workspace/'
    return failures
   })
   assert.deepEqual(bad,[],kind+' article '+width+': '+bad)
   if(evidence&&kind==='chromium'&&!company&&[1440,320].includes(width)){
    await q.press('Control+k')
    await page.screenshot({path:join(evidence,'manual-'+lang+'-'+width+'.png')})
   }
  }
  assert.deepEqual(issues,[])
  console.log(kind,company?'company':'public',amount,'articles',Object.keys(questions).length,'queries, 7 layouts, no broken anchors or outbound requests')
 }finally{await page.close()}
}

try{
 if(evidence)await mkdir(evidence,{recursive:true})
 const local=join(dir,'Офіс.html'),official=join(dir,'bOS.html')
 const own=buildBook(version,catalog,{company:true})
 assert.doesNotMatch(own,/moneystation/i)
 if(process.argv[2])assert.equal((await readFile(resolve(process.argv[2]),'utf8'))===own,true,'unexpected company manual')
 await writeFile(local,own)
 await writeFile(official,buildBook(version,catalog))
 for(const kind of ['chromium','webkit']){
   const browser=await browsers[kind].launch({headless:true,...(kind==='chromium'?{channel:'chrome',args:['--disable-background-networking']}:{})})
   try{await inspect(browser,kind,false,official);await inspect(browser,kind,true,local)}finally{await browser.close()}
 }
}finally{await rm(dir,{recursive:true,force:true})}
