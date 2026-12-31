import test from 'node:test'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {fixture,engine,fits} from './service-browser.mjs'
import {stats} from './workload.mjs'

const writer=p=>p.locator('form.im-writer:visible')
const thread=p=>p.locator('.ym-thread:visible')
const text=p=>writer(p).locator('textarea:visible')
const close=async p=>{
  for(let i=0;i<4&&await p.locator('dialog[open]').count();i++)await p.keyboard.press('Escape')
}

test('Staff from a phone and a desktop use a private department conversation, keeping drafts separate',{timeout:135000},async t=>{
  const {a,staff,client:phone,member,issues}=await fixture(t,{mobile:true,config:false})
  const colleague=await member('finance','Finances')
  const times=[[],[]]
  let watches=0
  const track=p=>p.on('response',res=>{if(new URL(res.url()).pathname==='/api/team/chat-watch'&&res.status()===200)watches++})
  for(const p of [staff,phone])track(p)
  await phone.goto(a.origin+'/crm')
  await phone.locator('input[name=login]').fill(colleague.credentials.email)
  await phone.locator('input[name=password]').fill(colleague.credentials.password)
  await phone.locator('.sign-in-submit').click()
  await phone.locator('.ym .ym-page-heading').first().waitFor()
  async function open(p){
    await p.goto(a.origin+'/crm?view=chat&room=finance')
    await text(p).waitFor()
    await close(p)
    await fits(p)
  }
  await Promise.all([open(staff),open(phone)])
  const send=async (p,destination,index,cycle)=>{
    const body='TEST-'+index+'-chat-'+cycle+'-end'
    await text(p).fill(body)
    const t=performance.now()
    await writer(p).locator('button[type=submit]:visible').click()
    await thread(destination).getByText(body,{exact:true}).first().waitFor()
    times[index].push(performance.now()-t)
    assert.equal(a.db.prepare('SELECT count(*) n FROM lg_team_messages WHERE body=? AND channel=?').get(body,'finance').n,1)
  }
  const rounds=Number(process.env.BOS_TEST_PAIRS||3)
  assert.ok(Number.isSafeInteger(rounds)&&rounds>=1&&rounds<=12)
  for(let n=0;n<rounds;n++){
    const draft='TEST phone pending '+n
    await text(phone).fill(draft)
    await send(staff,phone,0,n)
    assert.equal(await text(phone).inputValue(),draft)
    assert.equal((await staff.locator('body').textContent()).includes(draft),false)
    await send(phone,staff,1,n)
    assert.equal(a.db.prepare('SELECT count(*) n FROM lg_team_messages WHERE body=?').get(draft).n,0)
  }
  for(const page of [staff,phone]){
    await fits(page)
    assert.equal(await page.evaluate(()=>[localStorage,sessionStorage].some(s=>JSON.stringify(s).includes('TEST-'))),false)
  }
  assert.deepEqual(issues,[])
  console.log(JSON.stringify({engine,watches,deskToPhone:stats(times[0]),phoneToDesk:stats(times[1])}))
  if(!process.env.BOS_COMPARE_LEGACY)assert.ok(watches>=rounds*2)
})
