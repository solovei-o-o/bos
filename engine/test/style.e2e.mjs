import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,click,snap} from './service-browser.mjs'

// Compare the exact same rendered DOM against the desktop bundle on the
// same machine. No stored screenshots, typography snapshots or PII required.
async function compare(p,label,root='.bs-guest'){
  const delta=await p.evaluate(async root=>{
    await document.fonts.ready
    const now=document.querySelector('link[rel=stylesheet]')
    if(!now?.href.includes(root==='.bs-guest'?'/service.css?':'/signin.css?'))throw Error('Missing entry CSS')
    const before=document.createElement('link')
    before.rel='stylesheet';before.href='/app.css'
    const metrics=()=>Array.from(document.querySelectorAll(root+','+root+' *'),el=>{
      const s=getComputedStyle(el),r=el.getBoundingClientRect()
      const props=['color','fontSize','lineHeight','backgroundColor','fontWeight','borderRadius','padding','display','fontFamily','fontVariantNumeric','letterSpacing','fontSynthesis','boxSizing']
      return {node:(el.localName+'.'+(el.getAttribute('class')||'')).slice(0,32),
        ...Object.fromEntries(props.map(k=>[k,s[k]])),width:r.width,height:r.height}
    })
    const standalone=metrics()
    await new Promise((ok,fail)=>{before.onload=ok;before.onerror=fail;document.head.append(before)})
    now.sheet.disabled=true
    const reference=metrics()
    before.remove();now.sheet.disabled=false
    const differences=[],seen=new Set()
    for(let i=0;i<reference.length;i++)for(const prop of Object.keys(reference[i])){
      const a=reference[i][prop],b=standalone[i][prop],k=prop+'/'+a+'/'+b
      if(a===b||typeof a==='number'&&Math.abs(a-b)<1||seen.has(k))continue
      seen.add(k)
      differences.push([reference[i].node,prop,a,b])
    }
    return {count:standalone.length,differences}
  },root)
  console.log(label,delta.count,delta.differences.length,JSON.stringify(delta.differences.slice(0,9)))
  assert.ok(delta.count>8,label)
  return delta.differences.length
}

test('Service entry, conversation and documents keep their layout with only the public CSS',{timeout:60000},async t=>{
  const {client:p,welcome,enter,issues}=await fixture(t,{mobile:true})
  await p.emulateMedia({reducedMotion:'reduce'})
  await welcome()
  const results=[await compare(p,'Phone')]
  await p.setViewportSize({width:1344,height:900})
  results.push(await compare(p,'Desktop'))
  await p.setViewportSize({width:390,height:844})
  await enter()
  results.push(await compare(p,'Conversation'))
  await click(p,'documents')
  await p.locator('[data-bs=upload]').first().waitFor()
  results.push(await compare(p,'Files'))
  assert.deepEqual(issues,[])
  assert.deepEqual(results,[0,0,0,0])
})

test('Cold login and appearance controls use only access styles until login begins',{timeout:52000},async t=>{
  const {a,client:p,issues}=await fixture(t,{mobile:true})
  await p.emulateMedia({reducedMotion:'reduce'})
  const requests=[]
  p.on('request',r=>{if(new URL(r.url()).pathname.endsWith('.css'))requests.push(new URL(r.url()).pathname)})
  await p.goto(a.origin+'/crm',{waitUntil:'commit'})
  const login=p.locator('[name=login]')
  await login.waitFor()
  assert.deepEqual(requests,['/signin.css'])
  const compareLogin=label=>compare(p,label,'.platform-sign-in')
  await snap(p,'login-sm')
  const differences=[await compareLogin('Login')]
  await p.locator('details.appearance-menu summary').click()
  await p.locator('.appearance-settings').waitFor()
  await snap(p,'login-display')
  differences.push(await compareLogin('Appearance'))
  await p.locator('details.appearance-menu summary').click()
  await p.setViewportSize({width:1360,height:890})
  await snap(p,'login-wide')
  differences.push(await compareLogin('Login-wide'))
  await login.fill(a.input.email)
  await p.locator('[name=password]').fill(a.input.password)
  await p.locator('.sign-in-submit').click()
  await p.locator('.ym[data-page=overview] .ym-page-heading').waitFor()
  const theme=p.locator('head link[rel=stylesheet]')
  assert.equal(await theme.count(),1)
  assert.match(await theme.getAttribute('integrity'),/^sha384-/)
  assert.match(await theme.getAttribute('href'),/^\/app.css\?v=/)
  assert.deepEqual(issues,[])
  assert.deepEqual(differences,[0,0,0])
})

test('Interrupted sheet download after a valid login shows a retry, never a second password prompt',{timeout:46000},async t=>{
  const {a,client:p}=await fixture(t)
  let offline=true,credentials=0
  await p.route('**/app.css?v=*',route=>offline?route.abort():route.continue())
  p.on('request',r=>{if(new URL(r.url()).pathname==='/api/leadgen/auth/login')credentials++})
  await p.goto(a.origin+'/crm')
  await p.locator('[name=login]').fill(a.input.email)
  await p.locator('[name=password]').fill(a.input.password)
  await p.locator('.sign-in-submit').click()
  await p.locator('.sign-in-retry').waitFor()
  assert.equal(await p.locator('input[type=password]').count(),0)
  assert.equal(await p.locator('.ym[data-page]').count(),0)
  offline=false
  await p.locator('.sign-in-retry').click()
  await p.locator('.ym[data-page=overview] .ym-page-heading').waitFor()
  assert.equal(credentials,1)
})
