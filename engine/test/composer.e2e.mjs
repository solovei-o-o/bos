import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import test from 'node:test'
import {fixture,bs,click,fill,snap,fits} from './service-browser.mjs'

const open=async(p,person,room)=>{
  await p.locator('[data-bs=case]:visible').filter({hasText:person}).first().click()
  await p.waitForURL(url=>url.searchParams.get('case')===room)
  await p.locator('.bs-room .bs-contact').filter({hasText:person}).first().waitFor()
  await bs(p,'message').waitFor()
}
const restored=(p,message)=>p.waitForFunction(text=>document.querySelector('[data-bs=message]')?.value===text,message,{timeout:1900})
const privateOnly=async(p,token)=>assert.ok(await p.evaluate(text=>
  ![localStorage,sessionStorage].some(store=>JSON.stringify(store).includes(text)),token))
test('A specialist can switch customers without sending, losing or mixing unsent text. A reload discards the volatile drafts',{timeout:50000},async t=>{
  const {a,staff:p,desk,start,issues}=await fixture(t)
  const alpha=await start('Amber TEST'),blue=await start('Blue TEST')
  const token='TEST-DRAFT-'+randomUUID(),first=token+' · 12:30',other=token+' · 12:45'
  const leaks=[]
  p.on('request',r=>{if((r.postData()??'').includes(token)||r.url().includes(token))leaks.push(new URL(r.url()).pathname)})
  const left=()=>open(p,'Amber',alpha.room),right=()=>open(p,'Blue',blue.room)
  try{
    await desk()
    await left();await click(p,'target');await click(p,'add-decisions')
    await fill(p,'message',first)
    await right()
    assert.equal(await bs(p,'message').inputValue(),'')
    await fill(p,'message',other)
    await left();await restored(p,first)
    await fits(p);await privateOnly(p,token)
    assert.equal(await bs(p,'selected-target').count(),1)
    await snap(p,'restored')
    await right();await restored(p,other)
    assert.equal(await bs(p,'selected-target').count(),0)
    assert.equal(a.db.prepare('SELECT count(*) n FROM bos_events WHERE instr(body,?)>0').get(token).n,0)
    assert.deepEqual(leaks,[])
    await click(p,'send')
    await p.getByText(other,{exact:true}).first().waitFor()
    assert.deepEqual(leaks,['/api/bos/clients'])
    await left();await restored(p,first)
    await right()
    assert.equal(await bs(p,'message').inputValue(),'')
    await p.reload()
    await bs(p,'message').waitFor()
    await left()
    assert.equal(await bs(p,'message').inputValue(),'')
    await privateOnly(p,token)
    assert.deepEqual(issues,[])
  }catch(e){await snap(p,'draft-fail');throw e}
})

test('New messages, history paging and customer access changes while typing keep the draft local and never restore a suspended draft',{timeout:50000},async t=>{
  const {a,staff:p,desk,start,owner,issues}=await fixture(t)
  const client=await start('Ruby TEST'),room=client.room,other=await start('Moon TEST')
  const text='TEST typing '+randomUUID()
  const row=a.db.prepare("SELECT * FROM bos_events WHERE kind='message' AND room=?").get(room)
  const seed=a.db.prepare("INSERT INTO bos_events(room,visibility,author,side,label,kind,body,at) VALUES(?,?,?,?,?,?,?,?)")
  a.db.transaction(()=>{for(let i=1;i<95;i++)seed.run(room,row.visibility,row.author,row.side,row.label,row.kind,JSON.stringify({text:'TEST-seed-'+i}),row.at)})()
  const toggle=disabled=>owner('access',{room,revision:a.db.prepare('SELECT revision FROM bos_rooms WHERE id=?').get(room).revision,disabled})
  try{
    await desk();await open(p,'Ruby',room)
    await bs(p,'message').pressSequentially(text.slice(0,12))
    await client('message',{text:'TEST incoming 1'})
    await bs(p,'message').pressSequentially(text.slice(12),{delay:8})
    await bs(p,'thread').getByText('TEST incoming 1',{exact:true}).waitFor()
    await bs(p,'thread').locator(':scope > button').first().click()
    await bs(p,'thread').getByText('TEST-seed-1',{exact:true}).waitFor()
    await client('message',{text:'TEST incoming 2'})
    await bs(p,'thread').getByText('TEST incoming 2',{exact:true}).waitFor()
    assert.equal(await bs(p,'message').inputValue(),text)
    assert.equal(await bs(p,'send').isEnabled(),true)
    await privateOnly(p,text)
    await open(p,'Moon',other.room)
    await toggle(true);await toggle(false)
    await open(p,'Ruby',room)
    await p.waitForTimeout(230)
    assert.equal(await bs(p,'message').inputValue(),'')
    assert.equal(a.db.prepare('SELECT count(*) n FROM bos_events WHERE instr(body,?)>0').get(text).n,0)
    assert.deepEqual(issues,[])
  }catch(e){await snap(p,'typing-fail');throw e}
})
