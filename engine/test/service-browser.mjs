import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {rooms} from './rooms.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
export const engine=process.env.BOS_BROWSER??'chromium'
const product=require('playwright-core')[engine]
export const bs=(page,id)=>page.locator('[data-bs="'+id+'"]:visible').first()
export const click=(page,id)=>bs(page,id).click()
export const fill=(page,id,v)=>bs(page,id).fill(v)
export const lang=async(page,language)=>{
  await bs(page,'language').selectOption(language)
  await page.locator('html[lang="'+language+'"]').waitFor({state:'attached'})
}
export const snap=async(page,name)=>{
  if(process.env.BOS_SHOTS)await page.screenshot({path:process.env.BOS_SHOTS+'/room-'+name+'-'+engine+'.png',animations:'disabled'})
}
export async function fits(page,skip=[]){
  const issue=await page.evaluate(skip=>({
    width:Math.max(0,document.documentElement.scrollWidth-innerWidth),
    parts:[...document.querySelectorAll('.bs-agent,.bs-agent .bs-compact,.bs-switch,.bs-switch button,.bs-room,.bs-guest,.bs-panel,.bs-pane,.bs-step,.bs-bubble,.bs-entry,.bt,.bs-case-main,.bs-connection,.bs-notice,.bt-chart,.bs-paper,.bt-ticket-line,.bs-guest-bar')].filter(el=>el.getClientRects().length>0&&el.scrollWidth-el.clientWidth>3&&!skip.some(x=>el.matches(x))).slice(0,5)
      .map(el=>[el.className,el.clientWidth,el.scrollWidth])
  }),skip)
  assert.deepEqual(issue,{width:0,parts:[]})
}
export async function fixture(t,opts={}){
  const strictHybrid=process.env.BOS_TEST_HYBRID==='1'
  const {a,configure,start,owner,member}=await rooms(t,{strictHybrid})
  if(strictHybrid){
    await assert.rejects(a.query('/_health',{group:'X25519'}))
    assert.equal((await a.query('/_health',{group:'X25519MLKEM768'})).status,200)
  }
  if(opts.config!==false)await configure()
  const browser=await product.launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking',
    '--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']}:null)})
  const issues=[]
  t.after(async()=>{await browser.close()})
  const page=async(mobile=false,shared)=>{
    const context=shared??await browser.newContext({viewport:mobile?{width:393,height:835}:{width:1384,height:928},
      ...(mobile?{hasTouch:true,isMobile:true}:{}),locale:'uk-UA',timezoneId:mobile?opts.mobileTimezone??opts.timezone:opts.timezone,ignoreHTTPSErrors:true})
    const p=await context.newPage()
    p.setDefaultTimeout(10000)
    const fail=s=>{issues.push(s);console.log(s.slice(0,210))}
    p.on('response',r=>{
      const path=new URL(r.url()).pathname
      if(r.status()>=400&&!(r.status()===401&&path==='/api/leadgen/session'))void r.json().catch(()=>null)
        .then(j=>fail([r.status(),path,r.request().postDataJSON?.()?.action,j?.code].join(' ')))
    })
    p.on('pageerror',e=>fail(e.message))
    p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/i.test(m.text()))fail(m.text().slice(0,210))})
    await p.route('**/*',route=>{
      const u=new URL(route.request().url())
      if(![a.origin,'null'].includes(u.origin)){fail('Offsite '+u.host);return route.abort()}
      return route.continue()
    })
    return p
  }
  const staff=await page()
  await staff.goto(a.origin+'/crm')
  await staff.locator('input[name=login]').fill(a.input.email)
  await staff.locator('input[name=password]').fill(a.input.password)
  await staff.locator('.sign-in-submit').click()
  await staff.locator('.ym[data-page=overview] .ym-page-heading').waitFor()
  await staff.keyboard.press('Escape')
  if(await staff.locator('dialog[open]').count())await staff.keyboard.press('Escape')
  const desk=async(extra='')=>{
    await staff.goto(a.origin+'/crm?view=service'+extra)
    await bs(staff,'staff').waitFor()
  }
  const client=await page(!!opts.mobile)
  async function welcome(){
    await client.goto(a.origin+'/visit?lang=uk')
    await bs(client,'name').waitFor()
    await fits(client)
  }
  async function enter(){
    await fill(client,'name','Марта · DEMO')
    await fill(client,'intro','Вітаю! Хочу узгодити з командою час зустрічі та обговорити план робіт.')
    await click(client,'enter')
    await bs(client,'consent').check()
    await click(client,'enter')
    await bs(client,'message').waitFor()
  }
  return {a,browser,issues,staff,client,welcome,enter,desk,page,owner,start,member}
}
export function simplePDF(){
  const text='BT /F1 21 Tf 36 218 Td (Forma Studio - DEMO) Tj 0 -45 Td (Service plan) Tj ET'
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 380 279] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+text.length+' >>\nstream\n'+text+'\nendstream']
  let pdf='%PDF-1.4\n',off=[]
  for(const [n,p] of objects.entries()){off.push(pdf.length);pdf+=(n+1)+' 0 obj\n'+p+'\nendobj\n'}
  const at=pdf.length
  pdf+='xref\n0 6\n0000000000 65535 f \n'+off.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')
  return Buffer.from(pdf+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF')
}
