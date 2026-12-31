import test from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {mkdir} from 'node:fs/promises'
import {office} from './preview.mjs'
import {pluginFor} from '../workspace-plugin.mjs'
import {connect,response} from './dot-client.mjs'
import {path,signed,native} from './native-client.mjs'
import {edgeHost} from './harness.mjs'
const browsers=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const picture=async(p,name)=>{
  if(!process.env.BOS_EVIDENCE)return
  await mkdir(process.env.BOS_EVIDENCE,{recursive:true})
  await p.screenshot({path:join(process.env.BOS_EVIDENCE,name+'.png'),animations:'disabled'})
}

for(const engine of ['chromium','webkit'])test(engine+' · separate owner workstation, cancel, explicit approval and disconnection without affecting ChatGPT',async t=>{
  const f=await office({dot:true})
  const browser=await browsers[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})})
  const failures=[],panels=[]
  t.after(async()=>{
    try{if(!t.passed)for(const [i,p] of panels.entries())await picture(p,engine+'-pair-failed-'+i).catch(()=>{})}
    finally{
      for(const p of panels)if(!p.isClosed())await p.unrouteAll({behavior:'ignoreErrors'})
      await browser.close();await f.dispose()
    }
  })
  const gpt=await connect(f,'owner',undefined,false,true)
  const origin=f.bindings.BOS_PUBLIC_URL
  let next
  const visit=async url=>{
    const p=await browser.newPage({locale:'uk-UA',viewport:{width:1250,height:875},reducedMotion:'reduce'})
    panels.push(p)
    p.on('pageerror',err=>failures.push(err.message))
    p.setDefaultTimeout(11000)
    await p.route('**/*',async r=>{
      const u=new URL(r.request().url())
      if(u.protocol==='blob:')return r.continue()
      // Keep every byte of the test on the local server.
      if(u.origin===edgeHost&&u.pathname==='/oauth/finish'){
        next=u.href
        return r.fulfill({status:200,body:'Return to Codex',contentType:'text/plain'})
      }
      if(u.origin!==origin||u.pathname==='/api/act'){
        failures.push(u.pathname)
        return r.abort()
      }
      return r.fulfill({response:await r.fetch({url:f.urls.owner+u.pathname+u.search})})
    })
    t.diagnostic('loading '+new URL(url).pathname+' '+new URL(url).searchParams.get('view'))
    await p.goto(url,{waitUntil:'domcontentloaded'})
    return p
  }
  const main=await visit(origin+'/crm?view=workspace-team')
  await main.locator('.workspace-setup summary').click()
  await main.locator('.setup-codex .setup-disclose').click()
  const check=op=>f.request('owner',path,{op})
  const open=main.locator('[data-device-open]')
  await open.waitFor()
  assert.deepEqual(await check('codex-status'),{connected:false})
  await open.click()
  await main.locator('.device-command').waitFor()
  assert.equal(await main.locator('.device-command code').textContent(),'codex mcp login '+pluginFor(new URL(main.url()).origin)+' --oauth-client-registration dcr --scopes focus:read')
  await picture(main,engine+'-device')
  const first=await signed(f,true)
  const stop=await visit(first.url)
  const modal=stop.locator('dialog.cw-consent[open]')
  await modal.getByText('Codex · 127.0.0.1:55372').waitFor()
  assert.ok(await modal.locator('button').last().isDisabled())
  await stop.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
  assert.equal(new URL(stop.url()).searchParams.has('connectDot'),false)
  assert.deepEqual(await check('codex-status'),{connected:false})
  assert.equal(next,undefined)
  await stop.unrouteAll({behavior:'ignoreErrors'})
  await stop.close()
  await main.locator('[data-device-refresh]').click({timeout:1200}).catch(()=>{})
  await open.click()
  await main.locator('.device-command').waitFor()
  const flow=await signed(f,true)
  const confirm=await visit(flow.url)
  const auth=confirm.locator('dialog.cw-consent[open]')
  await auth.locator('input').waitFor()
  assert.ok(!await auth.locator('input').isChecked())
  assert.ok(await auth.locator('button').last().isDisabled())
  await confirm.keyboard.press('Control+k')
  assert.equal(await confirm.locator('.cd-picker[open]').count(),0)
  assert.equal(await confirm.locator('dialog[open]').count(),1)
  await picture(confirm,engine+'-device-confirm')
  await auth.locator('input').check()
  await auth.locator('button').last().click()
  await confirm.getByText('Return to Codex').waitFor()
  assert.ok(next)
  const cli=await native(f,flow,next)
  const result=await response(await cli('tools/list'))
  assert.deepEqual(result.result.tools.map(tool=>tool.name).sort(),['bos_cloud_focus','bos_dot_follow','bos_workspace_activity'])
  await main.locator('[data-device-refresh]').click()
  await main.locator('[data-pair=connected]').waitFor()
  await main.locator('[data-device-close]').click()
  await open.waitFor()
  assert.deepEqual(await check('codex-status'),{connected:false})
  assert.notEqual((await cli('ping')).status,200)
  assert.equal((await gpt('ping')).status,200)
  assert.equal((await check('connection')).assist,true)
  assert.deepEqual(failures,[])
})
