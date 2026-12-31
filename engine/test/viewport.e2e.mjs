import {strict as assert} from 'node:assert'
import test from 'node:test'
import {fixture,bs,fill,click,snap,fits} from './service-browser.mjs'

async function keyboard(page,who){
  const input=bs(page,'message')
  await input.waitFor()
  await input.focus()
  await input.fill('Дякую!\nПрикріплю документ до цієї розмови.')
  const viewport=async(top,height)=>{
    await page.evaluate(([top,height])=>{
      const v=window.visualViewport
      for(const [name,val] of Object.entries({offsetTop:top,height}))
        Object.defineProperty(v,name,{configurable:true,value:val})
      v.dispatchEvent(new Event('resize'));v.dispatchEvent(new Event('scroll'))
    },[top,height])
    await page.waitForFunction(([top,height])=>{
      const room=document.querySelector('.bs-room')
      if(height===innerHeight)return !room.closest('[data-keyboard]')
      return room.closest('[data-keyboard]')&&Math.abs(room.getBoundingClientRect().top-top)<2
    },[top,height])
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  for(const [offset,height] of [[0,422],[62,355],[124,284],[0,379]]){
    await viewport(offset,height)
    const r=await input.boundingBox(),s=await bs(page,'send').boundingBox(),h=await page.locator('.bs-conversation').boundingBox()
    assert.ok(h.y>=offset-1&&h.y<offset+4,JSON.stringify({who,h,offset,height}))
    assert.ok(r.y>=h.y+h.height-2&&r.y+r.height<=offset+height,JSON.stringify({who,r,h,offset,height}))
    assert.ok(s.width>=40&&s.height>=40&&s.y+s.height<=offset+height,JSON.stringify({who,s,offset,height}))
    if(height===355)await snap(page,who+'-keyboard')
  }
  await input.evaluate(el=>el.blur())
  await viewport(0,844)
  await fits(page)
  assert.match(await input.inputValue(),/документ/)
  await page.evaluate(()=>window.scrollTo(0,0))
  const s=await bs(page,'send').boundingBox()
  assert.ok(s.y+s.height<=844-(who==='staff'?64:5),JSON.stringify({s,who}))
  await snap(page,who+'-restored')
}
test('Client and staff on mobile keep the conversation header and draft within the visual viewport',async t=>{
  const {staff,client,welcome,enter,desk,issues}=await fixture(t,{mobile:true})
  try {
    for(const p of [staff,client])await p.setViewportSize({width:390,height:844})
    await welcome();await enter()
    await desk();await click(staff,'case')
    await keyboard(client,'client');await keyboard(staff,'staff')
    assert.deepEqual(issues,[])
  }catch(e){
    await snap(client,'failure-viewport-client');await snap(staff,'failure-viewport-staff')
    throw e
  }
})
