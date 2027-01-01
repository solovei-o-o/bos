import {workerOrigin} from '../../../tools/worker-origin.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {readFile,mkdir} from 'node:fs/promises'
import {activityMarkup} from '../activity-view.mjs'
import {markup} from '../thread-view.mjs'
import {workspaceKit} from '../workspace-plugin.mjs'
import {fixture,edgeHost,credentials} from './harness.mjs'
import {office} from './preview.mjs'
import {installPlan} from '../../../app/lib/openai-catalog.mjs'
import {workspaceVersion} from '../../../app/lib/workspace-version.mjs'
const modules=createRequire(new URL('../../../app/package.json',import.meta.url))
const {unzipSync,strFromU8}=modules('fflate')
const page='/crm?view=workspace-team',route='/api/bos/workspace-config'
const hash=v=>createHash('sha256').update(v).digest('hex')
const check=(files,origin,machine)=>{
  assert.equal(Object.keys(files).length,10)
  const data=JSON.parse(files['workspace/launch.json'])
  const prefix='plugins/'+data.name+'/'
  const manifest=JSON.parse(files[prefix+'plugin.json'])
  const mcp=JSON.parse(files[prefix+'mcp.json'])
  const {plugins:[entry]}=JSON.parse(files['.agents/plugins/marketplace.json'])
  assert.deepEqual(mcp.mcpServers,{[data.name]:{url:machine+'/mcp',type:'streamable-http'}})
  assert.equal(data.access,'focus:read')
  assert.deepEqual(data.optionalAccess,['dot:assist'])
  assert.equal(data.activity,data.launch+'&panel=activity')
  assert.equal(manifest.extensions['com.openai'].onboardingSkill,'./skills/bos-setup/SKILL.md')
  assert.equal(entry.policy.installation,'INSTALLED_BY_DEFAULT')
  assert.equal(entry.policy.authentication,'ON_INSTALL')
  assert.equal(entry.name,manifest.name)
  assert.equal(data.version,workspaceVersion)
  assert.equal(data.launch,origin+'/crm?view=space&mode=cloud')
  const pages={thread:'thread',overview:'dashboards&report=overview',search:'search',apps:'apps',connectors:'connectors',mcp:'mcp'}
  assert.deepEqual(Object.keys(data.desktop).sort(),Object.keys(pages).sort())
  for(const [name,value] of Object.entries(pages)){
    const address=data.launch+'&scene=orbit&desk='+value
    assert.equal(data.desktop[name],address)
    for(const doc of ['README.md',prefix+'skills/bos-setup/SKILL.md',prefix+'skills/bos-workspace/SKILL.md']){
      assert.ok(files[doc].includes(']('+address+')'))
    }
  }
  assert.equal(manifest.homepage,origin)
  for(const path of ['skills/bos-setup/SKILL.md','skills/bos-workspace/SKILL.md'])assert.ok(files[prefix+path].includes(data.launch))
  assert.doesNotMatch(JSON.stringify(files),/money\s?station|[a-z0-9]+@example\.test|bearer\s+\S+|#bos-live=|#join=|whsec_|password\s?=|(?:\b[a-f0-9]{64}\b.*https)/i)
  const sums=files['SHA256SUMS'].trim().split('\n')
  assert.equal(sums.length,Object.keys(files).length-1)
  for(const line of sums){
    const [sum,key]=line.split('  ')
    assert.equal(hash(files[key]),sum)
  }
}
test('Both host cards announce the web version used in the install kit',()=>{
  for(const html of [activityMarkup,markup])assert.ok(html.includes("version:'"+workspaceVersion+"'"))
})
test('Workspace · tenant-specific kit never includes a login, public URL override, runtime hooks or another brand',()=>{
  const a=workspaceKit('Test Studio','https://office.example',workerOrigin('office-a','dev'))
  const b=workspaceKit('Example Company','https://product.example',workerOrigin('office-b','dev'))
  check(a,'https://office.example',workerOrigin('office-a','dev'))
  check(b,'https://product.example',workerOrigin('office-b','dev'))
  const plan=installPlan(),all=[...plan.standard,...plan.availability,...plan.prerequisites]
  assert.equal(new Set(all).size,all.length)
  assert.equal(plan.standard.length,68)
  assert.doesNotMatch(JSON.stringify(b),/Test Studio|office\.example|office-a\./)
  assert.notEqual(JSON.parse(a['workspace/launch.json']).name,JSON.parse(b['workspace/launch.json']).name)
  for(const wrong of ['http://x.test','https://x.test/','https://x.test#join=123','https://127.0.0.1','https://foo@bar.test'])
    assert.throws(()=>workspaceKit('Studio',wrong,workerOrigin('office-a','dev')))
  for(const bad of ['https://a.example',workerOrigin('office-a','dev').replace('https:', 'http:'),workerOrigin('office-a','dev')+'/extra'])
    assert.throws(()=>workspaceKit('Studio','https://office.example',bad))
})
test('Workspace · only the current owner obtains the generated kit, with no transfer of account information',async t=>{
  const f=await fixture({bindings:{...credentials(),BOS_MACHINE_ORIGIN:edgeHost,BOS_DOT_AUTO:'first-owner'}})
  t.after(f.close)
  await f.all()
  const status=await f.request('buyer',route,{op:'status'})
  assert.equal(status.mode,'first-owner')
  assert.equal(status.owner,false)
  assert.ok(!status.vendor&&!status.server)
  for(const user of ['buyer','finance','visitor'])assert.equal((await f.call(user,route,{op:'kit'})).status,403)
  assert.equal((await f.call('owner',route,{op:'kit',name:'other'})).status,400)
  const invite=await f.code('assistant')
  const {files}=await f.request('owner',route,{op:'kit'})
  check(files,f.bindings.BOS_PUBLIC_URL,edgeHost)
  for(const p of [invite,f.config.BOS_MASTER,f.bindings.BOS_INSTANCE,f.bindings.BOS_EDGE_LINK])assert.ok(!JSON.stringify(files).includes(p))
  assert.deepEqual((await f.request('owner',route,{op:'kit'})).files,files)
  assert.equal((await f.me('owner')).people.length,3)
})
for(const engine of ['chromium','webkit'])test(engine+' · the workspace owner downloads the private kit from Team, a member can only connect',async t=>{
  const f=await office({dot:true})
  const browser=await modules('playwright-core')[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})})
  t.after(async()=>{await browser.close();await f.dispose()})
  for(const user of ['owner','finance']){
    const p=await browser.newPage({locale:'uk-UA',acceptDownloads:true,viewport:{width:1250,height:840}})
    const failures=[]
    p.on('pageerror',err=>failures.push(err.message))
    const origin=f.bindings.BOS_PUBLIC_URL
    await p.route('**/*',async r=>{
      const u=new URL(r.request().url())
      if(u.protocol==='blob:')return r.continue()
      if(u.origin!==origin)return r.abort()
      const response=await r.fetch({url:f.urls[user]+u.pathname+u.search})
      return r.fulfill({response})
    })
    p.setDefaultTimeout(5800)
    await p.goto(origin+page,{waitUntil:'domcontentloaded'})
    await p.locator('.workspace-setup[data-install=pinned] summary').click()
    await p.locator('.workspace-setup[open] .setup-body').waitFor()
    await p.locator('[data-settings]').waitFor()
    assert.equal(await p.locator('[data-settings]').getAttribute('href'),'https://chatgpt.com/plugins')
    if(user==='owner'){
      const toggle=p.locator('.setup-disclose')
      await toggle.click()
      const filter=p.locator('.setup-plan input')
      assert.equal(await p.locator('.setup-results li').count(),72)
      await filter.fill('Snowflake')
      assert.deepEqual(await p.locator('[data-pack=prerequisites] li').allTextContents(),['Snowflake'])
      assert.equal(await p.locator('.setup-results li').count(),1)
      await toggle.click()
      const ready=p.waitForEvent('download')
      await p.locator('[data-kit]').click()
      const download=await ready
      assert.match(download.suggestedFilename(),/^bos-cloud-[a-f0-9]{12}-[.\d]+\.zip$/)
      const zipped=unzipSync(new Uint8Array(await readFile(await download.path())))
      const files=Object.fromEntries(Object.entries(zipped).map(([k,v])=>[k,strFromU8(v)]))
      check(files,f.bindings.BOS_PUBLIC_URL,edgeHost)
      const prop=p.waitForEvent('download')
      await p.locator('[data-native-kit]').click()
      const upload=await prop
      assert.match(upload.suggestedFilename(),/^bos-cloud-[a-f0-9]{12}-[.\d]+-chatgpt\.zip$/)
      const plugin=unzipSync(new Uint8Array(await readFile(await upload.path())))
      const path='plugins/'+JSON.parse(files['workspace/launch.json']).name+'/'
      assert.deepEqual(Object.keys(plugin).sort(),['mcp.json','plugin.json','skills/bos-setup/SKILL.md','skills/bos-workspace/SKILL.md'])
      for(const [k,v] of Object.entries(plugin))assert.equal(strFromU8(v),files[path+k])
      const config=JSON.parse(strFromU8(plugin['plugin.json'])).extensions['com.openai']
      assert.deepEqual(config.interface.capabilities,['Read','Write'])
    }else{
      assert.equal(await p.locator('[data-kit],[data-native-kit],.setup-plan').count(),0)
      assert.equal(await p.getByText('Admin Console').count(),0)
    }
    if(process.env.BOS_EVIDENCE){
      await mkdir(process.env.BOS_EVIDENCE,{recursive:true})
      await p.screenshot({path:join(process.env.BOS_EVIDENCE,engine+'-workspace-'+user+'.png')})
    }
    assert.deepEqual(failures,[])
    await p.goto('about:blank')
    await p.unrouteAll({behavior:'wait'})
    await p.close()
  }
})
