import test from 'node:test'
import assert from 'node:assert/strict'
import {desktop} from './desktop-fixture.mjs'
import {snap} from './service-browser.mjs'
import {operations} from '../../app/lib/activity-tool.mjs'

test('Core · each real agent stage reaches the orbital console without private inputs or synthetic rewards',{timeout:61000},async t=>{
  const {a,p,issues}=await desktop(t,'owner','apps',{width:1459,height:926})
  await p.locator('[data-item=agentHub]').click()
  await p.locator('[data-bench] canvas[data-dock=ready]').waitFor()
  const map=p.locator('[data-terminal-app] [data-bos=agents]'),panel=p.locator('.ah dialog[open]')
  const action=s=>map.locator('[data-agent-action="'+s+'"]').click({timeout:5600})
  await action('bundle')
  await action('install-set')
  await map.locator('[data-agent-id]').nth(3).waitFor()
  const secret='TEST-secret-not-for-scene'
  await map.locator('[data-agent-prompt]').fill(secret)
  await action('run')
  await panel.locator('[data-agent-phase=ready]').nth(3).waitFor({timeout:6500})
  await p.keyboard.press('Escape')
  const rows=a.db.prepare("select * from bos_work_events where event like 'agent.%' order by seq").all()
  const codes=rows.map(r=>r.event)
  assert.ok(codes.includes('agent.queued')&&codes.includes('agent.synthesize')&&codes.at(-1)==='agent.ready',JSON.stringify(codes))
  assert.equal(codes.filter(e=>e.startsWith('agent.observe.')).length,3)
  assert.equal(JSON.stringify(rows).includes(secret),false)
  const receipts=p.locator('.ob-timeline [data-frame-step=receipt]')
  await receipts.nth(codes.length-1).waitFor({timeout:9000})
  assert.equal(await receipts.count(),codes.length)
  assert.equal((await p.locator('.ob-timeline').innerText()).includes(secret),false)
  assert.equal(await p.locator('.ob-goal progress').getAttribute('value'),'0')
  await p.locator('[data-bench][data-object="agentHub"][data-cue="answer"]').waitFor({timeout:2000})
  for(const [k,event] of [...codes].reverse().entries()){
    const item=receipts.nth(k)
    await item.click()
    const {object}=operations[event]
    await p.locator('[data-bench][data-object="'+object+'"][data-cue="replay"]').waitFor({timeout:3000})
    assert.equal(await item.getAttribute('aria-pressed'),'true')
    if(event==='agent.observe.tasks'||event==='agent.synthesize'){
      await p.waitForTimeout(820)
      await snap(p,'agents-scene-'+event.split('.').at(-1))
    }
  }
  assert.deepEqual(issues,[])
})

test('Core · prepare, launch, reopen a private room result and preview a task without submitting to Dot',{timeout:68500},async t=>{
  const {a,p,issues}=await desktop(t,'owner','thread',{width:1459,height:926})
  const prompt='TEST · Ранкове зведення'
  const box=p.locator('.wd-thread [data-room-ask=dot]')
  const outside=[]
  p.on('request',req=>{
    if(req.postData()?.includes('TEST')&&new URL(req.url()).pathname!=='/api/bos/agents')outside.push(new URL(req.url()).pathname)
  })
  await p.locator('[data-room-link=dot]').click()
  await p.locator('.wd-thread [data-core-open]').waitFor({timeout:7500})
  await box.fill('/core '+prompt)
  await box.press('Enter')
  const core=p.locator('[data-core-line]')
  await core.waitFor({timeout:6600})
  assert.equal(await core.locator('[data-agent-prompt]').inputValue(),prompt)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_runs').get().n,0)
  await core.locator('[data-agent-action=run]').click()
  await core.locator('[data-agent-phase=ready]').waitFor({timeout:5400})
  assert.equal(await core.locator('.ah-message').first().textContent(),prompt)
  await snap(p,'agents-thread-result')
  await p.locator('[data-core-back]').click()
  assert.equal(await box.inputValue(),'')
  await p.locator('[data-room-link=plan]').click()
  await p.locator('[data-room-ask=plan]').waitFor()
  await p.locator('[data-core-open]').click()
  await core.waitFor()
  assert.equal(await p.locator('[data-core-history]').count(),0)
  await p.locator('[data-core-back]').click()
  await p.locator('[data-room-link=dot]').click()
  await p.locator('[data-core-open]').click()
  await core.locator('[data-core-history]').click()
  await core.locator('[data-core-entry]').click()
  await core.locator('[data-core-task]').click()
  await p.locator('[data-task-preview]').waitFor()
  assert.equal(await p.locator('[data-task-preview] input').first().inputValue(),prompt)
  assert.equal(a.db.prepare('select count(*) n from bos_ai_runs').get().n,1)
  assert.deepEqual(outside,[])
  assert.deepEqual(issues,[])
})

test('Core · reach each local MCP guide and return without granting access',{timeout:61000},async t=>{
  const {a,p,issues}=await desktop(t,'owner','apps',{width:1380,height:840})
  const grants=()=>a.db.prepare('select count(*) n from ym_frontier_grants').get().n
  const initial=grants()
  await p.locator('[data-item=agentHub]').click()
  const hub=p.locator('[data-terminal-app] [data-bos=agents]')
  const mcp=p.locator('[data-webdesk=mcp]')
  const writes=[]
  p.on('request',req=>{
    if(req.method()!=='POST')return
    const path=new URL(req.url()).pathname
    // Each terminal mounts the service notification poll, a read-only POST.
    if(path==='/api/bos/clients'&&req.postDataJSON()?.action==='signals')return
    if(/\/(frontier|crew|crew-join|clients)$/.test(path))writes.push(path)
  })
  await hub.locator('[data-agent-clients]').click({timeout:8400})
  for(const name of ['codex','openclaw','hermes','qwencode']){
    await mcp.locator('[data-item='+name+']').click({timeout:7700})
    await mcp.locator('[data-setup-agent='+name+']').waitFor({timeout:6000})
    await mcp.locator('[data-agent-center]').click()
    await hub.locator('[data-agent-clients]').waitFor({timeout:7000})
    if(name!=='qwencode')await hub.locator('[data-agent-clients]').click()
  }
  assert.equal(grants(),initial)
  assert.deepEqual(writes,[])
  assert.deepEqual(issues,[])
})
