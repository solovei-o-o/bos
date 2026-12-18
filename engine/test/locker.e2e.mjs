import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fixture,snap} from './service-browser.mjs'

test('Work passwords in a docked panel. Add, blind rotate, authenticated reveal, hide when leaving, timer and deletion.',{timeout:84000},async t=>{
  const {staff:p,a,issues}=await fixture(t)
  const secret=randomUUID(),fresh=randomUUID(),login='demo@store.example'
  const mark=id=>p.locator('[data-lock="'+id+'"]')
  const click=async id=>mark(id).click()
  const input=name=>p.locator('[data-locked] [name='+name+']')
  const confirm=async()=>{
    await input('proof').fill(a.input.password)
    await click('confirm')
    await p.locator('[data-locked] form').waitFor({state:'detached'})
  }
  const change=async key=>{
    await input('login').fill(login)
    await input('secret').fill(key)
    await confirm()
  }
  const hidden=async()=>{
    const found=await p.evaluate(([pass,second,person])=>{
      const text=[document.body.textContent,JSON.stringify(localStorage),JSON.stringify(sessionStorage),location.href,
        ...Array.from(document.querySelectorAll('input'),i=>i.value)].join('|')
      return [pass,second,person].some(s=>text.includes(s))
    },[secret,fresh,login])
    assert.equal(found,false)
  }
  const open=path=>p.evaluate(path=>window.dispatchEvent(new CustomEvent('ym:open',{detail:path,cancelable:true})),path)
  await open('/crm?view=space')
  await p.locator('.b3 canvas[data-calls]').waitFor()
  await open('/crm?view=locker')
  await p.locator('[data-page=locker][data-docked]').waitFor()
  await click('create')
  await input('app').selectOption('adspower')
  await input('label').fill('DEMO · Work account')
  await change(secret)
  await mark('rotate').waitFor()
  await hidden()
  await snap(p,'locker')
  await click('rotate')
  assert.equal(await input('login').inputValue(),'')
  assert.equal(await input('secret').inputValue(),'')
  await change(fresh)
  await p.waitForTimeout(360)
  await click('reveal');await confirm()
  const visible=mark('display')
  await visible.waitFor()
  assert.equal(await visible.locator('input').nth(1).inputValue(),fresh)
  await p.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await visible.waitFor({state:'detached'})
  await hidden()
  await p.setViewportSize({width:375,height:745})
  await click('reveal')
  await snap(p,'locker-phone')
  await confirm();await visible.waitFor()
  await visible.waitFor({state:'detached',timeout:18000})
  await hidden()
  await click('remove');await confirm()
  await mark('remove').waitFor({state:'detached'})
  await hidden()
  assert.deepEqual(issues,[])
})
