import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {fixture,snap} from './service-browser.mjs'

test('Invite through Core, sign in from a clean profile and start in the granted buying desk',{timeout:70000},async t=>{
  const {a,issues,staff:p,client:q}=await fixture(t,{mobile:true,config:false})
  const email='media.tester@example.test',secret=randomUUID()
  await p.goto(a.origin+'/crm?view=suite')
  await p.locator('[data-bos=invite]').click()
  await p.locator('[data-crew-name]').fill('Sam · TEST')
  await p.locator('[data-crew-email]').fill(email)
  const opt=await p.locator('[data-crew-scope] option').filter({hasText:'Meta Ads'}).first().getAttribute('value')
  await p.locator('[data-crew-scope]').selectOption(opt)
  await p.locator('[data-crew-accept]').check()
  await p.locator('[data-crew-create]').click()
  const link=await p.locator('[data-crew-link]').inputValue()
  assert.ok(link.startsWith(a.origin+'/crm?join#'))
  const network=[]
  q.on('request',r=>network.push([r.url().split('#')[0],r.headers().referer??''].join(' ')))
  await q.goto(link)
  const fields=q.locator('.bos-join')
  await fields.locator('input[name=login]').fill(email)
  assert.equal(new URL(q.url()).hash,'')
  assert.equal(await fields.locator('[data-join=openai]').count(),0)
  assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true)
  await snap(q,'join')
  await fields.locator('input[name=password]').fill(secret)
  await fields.locator('[data-join=claim]').click()
  const code=await q.locator('[data-join=code]').innerText()
  assert.equal(network.some(r=>[secret,link.split('#')[1],email,code].some(s=>r.includes(s))),false)
  await p.locator('[data-crew-refresh]').click()
  await p.locator('[data-crew-code]').fill(code)
  await p.locator('[data-crew-activate]').click()
  await p.locator('[data-crew-status]').waitFor()
  await q.locator('.bos-join a').click()
  await q.locator('[name=login]').fill(email)
  await q.locator('[name=password]').fill(secret)
  await q.locator('.sign-in-submit').click()
  try{
    await q.locator('[data-page=aio] [data-outside=aio]').waitFor()
    assert.deepEqual(issues,[])
  }catch(e){
    console.error('New buyer screen',new URL(q.url()).pathname,await q.locator('.ym[data-page]').getAttribute('data-page',{timeout:500}).catch(()=>null),issues.slice(0,5))
    throw e
  }
})
