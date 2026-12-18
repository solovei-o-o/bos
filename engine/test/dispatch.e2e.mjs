import {strict as assert} from 'node:assert'
import test from 'node:test'
import {fixture,bs,fill,click,lang,fits,snap} from './service-browser.mjs'
import {dispatch} from './dispatch.mjs'
test('Worker and receiving team return results on mobile without exposing link credentials or an office session',async t=>{
  const ctx=await fixture(t,{mobile:true})
  const {client:p,a,issues}=ctx
  const {jobId,deliveryId,change}=await dispatch(ctx)
  const watch=[]
  p.on('request',req=>{
    const u=new URL(req.url())
    if(u.pathname.includes('/api/')&&process.env.DEBUG_DISPATCH){
      const h=req.headers()
      console.log(req.method(),u.pathname,{cookie:!!h.cookie,origin:h.origin??'missing',site:h['sec-fetch-site'],auth:!!h.authorization,form:h['content-type']})
    }
    if(u.pathname.includes('/api/'))watch.push({path:u.pathname,cookie:!!req.headers().cookie,query:!!u.search})
  })
  const open=async worker=>{
    const uri=await change(worker)
    await p.goto(uri.href)
    await bs(p,'dispatch-state').waitFor()
    assert.equal(new URL(p.url()).hash,'')
    assert.equal(await p.evaluate(token=>JSON.stringify([sessionStorage,localStorage]).includes(token),uri.hash.slice(1)),false)
    await fits(p)
  }
  try{
    await open(true)
    await lang(p,'uk')
    await snap(p,'worker-start')
    await click(p,'dispatch-send')
    await fill(p,'dispatch-report','Обстеження виконано · TEST')
    await snap(p,'worker-report')
    await click(p,'dispatch-send')
    await p.getByText('Обстеження виконано · TEST',{exact:true}).first().waitFor()
    await p.locator('.bs-dispatch textarea').waitFor({state:'detached'})
    assert.equal(a.db.prepare('SELECT status FROM lg_field_jobs WHERE id=?').get(jobId).status,'completed')
    await open(false)
    await lang(p,'he')
    await p.setViewportSize({width:335,height:718})
    await bs(p,'dispatch-choice').selectOption('rejected')
    await fill(p,'dispatch-report','Test · Duplicate request')
    await fits(p);await snap(p,'referral-he')
    await lang(p,'en')
    await bs(p,'dispatch-choice').selectOption('appointment_scheduled')
    await click(p,'dispatch-send')
    await p.waitForFunction(()=>document.querySelector('[data-bs=dispatch-state]')?.textContent==='Meeting booked')
    await snap(p,'referral-saved')
    assert.equal(a.db.prepare('SELECT outcome FROM lg_deliveries WHERE id=?').get(deliveryId).outcome,'appointment_scheduled')
    assert.ok(watch.length>=5&&!watch.some(r=>r.cookie||r.query||!['/api/worker-order','/api/core/client-portal'].includes(r.path)))
    assert.deepEqual(issues,[])
  }catch(e){await snap(p,'dispatch-fail');throw e}
})
