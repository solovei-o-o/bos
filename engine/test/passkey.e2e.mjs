import {test} from 'node:test'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {tenant} from './tenant.mjs'
const require=createRequire(new URL('../../app/package.json',import.meta.url))
const {chromium}=require('playwright-core')

test('On-device passkey creation, HTTP-only session, replay fence, revocation from another login and immediate sign-out', {timeout:110000},async t=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
  t.after(()=>browser.close())
  const a=await tenant(t,{},'localhost')
  const p=await browser.newPage({viewport:{width:392,height:855},ignoreHTTPSErrors:true})
  const cdp=await p.context().newCDPSession(p)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
  p.setDefaultTimeout(10000)
  const issues=[]
  p.on('response',r=>{
    const path=new URL(r.url()).pathname
    if(r.status()>=400&&!(r.status()===401&&path==='/api/leadgen/session'))issues.push([path,r.status()])
  })
  p.on('pageerror',e=>issues.push(e.message.slice(0,128)))
  const go=()=>p.goto(a.origin+'/crm?view=profile&pane=links')
  const login=async()=>{
    await p.goto(a.origin)
    await p.fill('input[name=login]',a.input.email)
    await p.fill('input[name=password]',a.input.password)
    await p.click('.sign-in-submit')
    await p.locator('.ym[data-page=overview]').waitFor()
    await go()
  }
  const key=v=>p.locator('[data-passkey='+v+']')
  const snap=async name=>{if(process.env.BOS_SHOTS)await p.screenshot({path:process.env.BOS_SHOTS+'/key-'+name+'.png',animations:'disabled'})}
  const layout=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  try{
    await login()
    await key('add').click()
    await p.fill('dialog input[name=label]','TEST device')
    await key('confirm').click()
    await p.locator('[data-key-row]').waitFor()
    await layout()
    await snap('registered')
    assert.equal(a.db.prepare('SELECT count(*) AS c FROM lg_bos_login_keys').get().c,1)
    const row=a.db.prepare('SELECT * FROM lg_bos_login_keys').get()
    assert.doesNotMatch(JSON.stringify(row),/TEST device|publicKey|localhost|test-owner/)
    await p.context().clearCookies()
    await p.goto(a.origin)
    await key('login').waitFor()
    await layout()
    await snap('login')
    const req=p.waitForRequest(r=>r.url().includes('auth/passkey/finish?state='))
    await key('login').click()
    const finish=await req
    assert.equal((await finish.response()).status(),200)
    await p.locator('.ym[data-page=overview]').waitFor()
    assert.equal(await p.evaluate(()=>document.cookie.includes('leadgen_session')),false)
    const {cookie,origin}=await finish.allHeaders()
    const response=await a.query(finish.url().slice(a.origin.length),{headers:{origin,cookie},body:finish.postDataJSON()})
    assert.equal(response.status,401)
    assert.equal(a.db.prepare("SELECT count(*) AS c FROM lg_team_sessions WHERE provider='passkey'").get().c,1)
    await go()
    await p.locator('[data-key-row]').waitFor()
    assert.equal(await p.locator('[data-key-row] button').count(),0)
    assert.deepEqual(issues,[])
    const second=await a.query('/api/leadgen/auth/login',{body:{login:a.input.email,password:a.input.password}})
    assert.equal(second.status,200)
    const revoked=await a.query('/api/team/login-keys',{headers:{cookie:second.cookie},body:{action:'remove',id:row.id}})
    assert.equal(revoked.status,200)
    assert.equal(a.db.prepare("SELECT count(*) AS c FROM lg_team_sessions WHERE provider='passkey'").get().c,0)
    await p.goto(a.origin)
    await key('login').waitFor()
    await key('login').click()
    await p.locator('form [role=alert]').first().waitFor()
    assert.equal(await p.locator('.ym[data-page=overview]').count(),0)
  }catch(e){await snap('error');console.log('diagnostics',issues.slice(0,8));throw e}
})
