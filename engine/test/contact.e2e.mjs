import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,snap,bs,click,fill,fits} from './service-browser.mjs'
test('Change the clock from the lead and plan from client time in the same case, disambiguating DST',{timeout:73000},async t=>{
  const {a,staff:s,client,desk,welcome,enter,issues}=await fixture(t,{timezone:'Asia/Tokyo'})
  await welcome();await enter();await desk()
  try{
    a.db.prepare("UPDATE lg_leads SET phone='+18505550198'").run()
    await click(s,'case')
    const path=s.url()
    await click(s,'lead')
    await bs(s,'client-time').waitFor()
    assert.equal(await s.locator('[data-bs=client-time] [data-zone]').count(),2)
    await click(s,'zone-edit')
    await bs(s,'zone-pick').selectOption('America/Los_Angeles')
    await click(s,'zone-save')
    await s.locator('[data-bs=client-time] [data-zone="America/Los_Angeles"]').waitFor()
    await snap(s,'client-clock')
    await s.goto(path)
    await click(s,'team')
    await s.locator('[data-bs=follow-zones] [data-zone="America/Los_Angeles"]').click()
    await fill(s,'follow-at','2027-03-14T02:16')
    await click(s,'follow-save')
    await s.locator('.bs-pane [role=alert]').filter({hasText:'годинника'}).waitFor()
    await fill(s,'follow-at','2027-11-07T01:21')
    await bs(s,'follow-fold').waitFor()
    await click(s,'follow-save')
    assert.equal(a.db.prepare('SELECT follow_at FROM bos_rooms').get().follow_at,null)
    await bs(s,'follow-fold').selectOption('2027-11-07T09:21:00.000Z')
    await fill(s,'next-step','TEST · walkthrough')
    await click(s,'follow-save')
    await bs(s,'follow-calendar').waitFor()
    assert.equal(a.db.prepare('SELECT follow_at FROM bos_rooms').get().follow_at,'2027-11-07T09:21:00.000Z')
    await s.setViewportSize({width:390,height:820})
    await bs(s,'follow-at').scrollIntoViewIfNeeded()
    await fits(s);await snap(s,'client-follow')
    assert.equal(await bs(client,'client-time').count(),0)
    assert.deepEqual(issues,[])
  }catch(e){await snap(s,'client-clock-failed');console.log(issues);throw e}
})

test('A welcome from a CRM shortcut is read in the client chat, and its receipt follows the case',{timeout:75000},async t=>{
  const {a,staff:s,client,desk,welcome,enter,issues}=await fixture(t,{mobile:true})
  await welcome();await enter();await desk()
  try{
    await click(s,'case')
    const path=s.url()
    await click(s,'lead')
    await s.locator('.lead-page-header').press('Shift+F10')
    await s.getByRole('menuitem',{name:'Привітання',exact:true}).click()
    await click(s,'greeting-mail')
    await bs(s,'greeting-block').waitFor()
    assert.equal(await bs(s,'greeting-prepare').count(),0)
    await click(s,'greeting-room')
    await bs(s,'greeting-lang').selectOption('en')
    await bs(s,'greeting').getByText(/Welcome · /).waitFor()
    await click(s,'greeting-prepare')
    await snap(s,'greeting')
    // Rapid scrolling can deliver both edges in one frame. Delay the real
    // observer until after the first delivery ending *outside* the viewport.
    await client.evaluate(()=>{
      const Native=IntersectionObserver
      window.IntersectionObserver=class extends Native{
        constructor(run,opts){
          if(!opts?.root?.matches('[data-bs=thread]')){super(run,opts);return}
          super((batch,watcher)=>{
            if(window.resumeGreeting===true){run(batch,watcher);return}
            window.resumeGreeting=()=>{
              window.resumeGreeting=true
              const latest=batch.at(-1)
              if(latest.isIntersecting)run([{isIntersecting:false},latest],watcher)
            }
            run([{isIntersecting:true},{isIntersecting:false}],watcher)
          },opts)
        }
      }
    })
    await click(s,'greeting-confirm')
    await client.getByText(/Your conversation with our team/).first().waitFor()
    await bs(s,'greeting-status').waitFor()
    await s.goto(path)
    await click(s,'quick')
    await click(s,'quick-greeting')
    await client.waitForFunction(()=>typeof window.resumeGreeting==='function')
    await s.locator('[data-bs=greeting-status][data-status=posted]').waitFor()
    await client.evaluate(()=>window.resumeGreeting())
    await s.locator('[data-bs=greeting-status][data-status=read]').waitFor()
    await snap(s,'greeting-seen')
    assert.equal(a.db.prepare('SELECT count(*) n FROM bos_welcome').get().n,1)
    await click(client,'quick')
    assert.equal(await bs(client,'quick-greeting').count(),0)
    await client.keyboard.press('Escape')
    assert.deepEqual(issues,[])
  }catch(e){await snap(s,'greeting-failed');await snap(client,'greeting-failed-guest');console.log(issues);throw e}
})

test('Inbox shortcuts open the right conversation from mouse, keyboard and long touch while preserving filters',{timeout:85000},async t=>{
  const {a,staff:s,owner,desk,start,issues}=await fixture(t)
  try{
    const first=await start('Jess DEMO'),second=await start('Yan DEMO')
    await desk()
    const rows=s.locator('.bs-case-list [data-bs=case]')
    const row=rows.filter({hasText:'Jess'})
    await click(s,'desk-filters')
    await bs(s,'case-order').selectOption('registration')
    await bs(s,'case-archive').selectOption('open')
    await bs(s,'case-advisor').waitFor()
    assert.match(await rows.first().innerText(),/Yan/)
    await click(s,'desk-filters')
    await row.click({button:'right'})
    await snap(s,'inbox-menu')
    await click(s,'case-menu-browser')
    await bs(s,'browse-start').waitFor()
    assert.equal(new URL(s.url()).searchParams.get('case'),first.room)
    assert.equal(a.db.prepare('SELECT count(*) n FROM bos_view_log').get().n,0)
    await click(s,'inbox')
    await click(s,'desk-filters')
    assert.equal(await bs(s,'case-order').inputValue(),'registration')
    assert.equal(await bs(s,'case-archive').inputValue(),'open')
    await click(s,'filters-clear')
    await click(s,'desk-filters')
    await rows.filter({hasText:'Yan'}).press('Shift+F10')
    await click(s,'case-menu-greeting')
    await bs(s,'greeting-prepare').waitFor()
    assert.equal(new URL(s.url()).searchParams.get('case'),second.room)
    await click(s,'inbox')
    await s.setViewportSize({width:390,height:820})
    const finger={pointerType:'touch',pointerId:42,isPrimary:true,clientX:75,clientY:360}
    await row.dispatchEvent('pointerdown',finger)
    await row.dispatchEvent('pointermove',{...finger,clientY:409})
    await s.waitForTimeout(560)
    assert.equal(await bs(s,'case-menu-team').count(),0)
    await row.dispatchEvent('pointerdown',finger)
    await row.dispatchEvent('pointermove',{pointerType:'mouse',pointerId:1,isPrimary:true,clientX:104,clientY:390})
    await row.dispatchEvent('pointerup',{...finger,pointerId:43,isPrimary:false})
    await bs(s,'case-menu-team').waitFor()
    await snap(s,'inbox-phone')
    await click(s,'case-menu-team')
    await bs(s,'follow-at').waitFor()
    assert.equal(new URL(s.url()).searchParams.get('case'),first.room)
    await fits(s)
    assert.deepEqual(issues,[])
  }catch(e){await snap(s,'inbox-actions-failed');console.log(issues);throw e}
})
