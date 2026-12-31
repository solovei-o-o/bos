// Real browser on a fresh isolated bOS office. Only the GPU response is synthetic.
import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap} from './service-browser.mjs'
import {localWorker} from '../dist/runtime/local-model.mjs'

test('A GPU request always shows its route. Escape, draft and disconnect do not submit text',{timeout:125000},async t=>{
  const {a,staff:p,issues}=await fixture(t,{config:false})
  const sent=[],writes=[]
  let status=17
  const processor={type:'vast',model:'35b'}
  const worker=localWorker({model:'bos-x-35b',processor,availability:()=>status,exchange:async packet=>{
    sent.push(packet)
    const text=packet.messages.at(-1).content
    return {choices:[{finish_reason:'stop',message:{role:'assistant',content:text.includes('Return only')?'OK':'Виконано'}}]}
  }})
  a.current.agent?.stop()
  a.current.agent=worker
  t.after(()=>worker.stop())
  p.setDefaultTimeout(15500)
  p.on('request',req=>{
    if(req.url().endsWith('/api/bos/desk/act'))writes.push(req.postDataJSON())
  })
  await p.goto(a.origin+'/')
  const input=p.locator('.wd-thread textarea')
  const badge=p.locator('[data-model-jobs]')
  const review=p.locator('[data-review-compute]')
  const send=review.locator('[data-send-gpu]')
  const draft=review.locator('[data-private-draft]')
  const retry=p.locator('[data-retry-model]')
  const text='Тестова чернетка для наступної зустрічі'
  await badge.filter({hasText:'17%'}).waitFor()
  await input.fill(text)
  await input.press('Enter')
  await review.waitFor()
  assert.equal(await send.count(),0)
  await p.keyboard.press('Escape')
  await review.waitFor({state:'hidden'})
  assert.equal(await input.inputValue(),text)
  assert.equal(writes.length,0)
  await input.press('Enter')
  await draft.click()
  await retry.waitFor()
  assert.equal(writes.length,1)
  assert.equal(writes[0].mode,'draft')
  assert.equal(writes[0].context,false)
  assert.equal(sent.length,0)
  status='ready'
  await p.waitForFunction(()=>{const s=document.querySelector('[data-model-jobs]')?.innerText;return s?.includes('35B')&&s.includes('Vast.ai')&&!s.includes('%')})
  await retry.click()
  await send.waitFor()
  assert.ok((await review.innerText()).includes(text))
  await snap(p,'x-review')
  await p.keyboard.press('Escape')
  await review.waitFor({state:'hidden'})
  assert.equal(sent.length,0)
  await retry.click()
  await send.click()
  await p.locator('[data-reply-text]').filter({hasText:'Виконано'}).waitFor()
  assert.equal(sent.length,1)
  assert.equal(sent[0].messages.at(-1).content,text)
  assert.equal(writes.length,2)
  await input.fill('Синтетичний запит номер два')
  await input.press('Enter')
  await send.waitFor()
  assert.equal(sent.length,1)
  await send.click()
  await p.locator('[data-reply-text]').nth(1).waitFor()
  assert.equal(sent.length,2)
  await p.locator('[data-destination=connectors]').click()
  const row=p.locator('[data-item=local-model]')
  await row.waitFor()
  assert.ok((await row.innerText()).includes('Vast.ai'))
  await row.click()
  const sheet=p.locator('[data-model-sheet]')
  await sheet.waitFor()
  assert.equal(await sheet.locator('details').count(),0)
  assert.ok((await sheet.innerText()).includes('Qwen 35B'))
  await sheet.locator('[data-probe-model]').click()
  await sheet.locator('[data-probe-result=ready]').waitFor()
  assert.equal(sent.length,3)
  assert.doesNotMatch(JSON.stringify(sent[2]),/зустрічі|номер два/)
  await snap(p,'x-connected')
  status='offline'
  await sheet.locator('[data-compute-status=offline]').waitFor()
  assert.equal(sent.length,3)
  assert.deepEqual(issues,[])
})
