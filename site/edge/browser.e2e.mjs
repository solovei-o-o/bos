// Real browser checks for the public Worker. Do not install page.route
// here. Playwright routing disables the browser's ordinary HTTP cache.
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {test} from 'node:test'

const {chromium}=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')
const base=new URL(process.env.BOS_URL??'http://127.0.0.1:4632')
assert(base.protocol==='https:'||['127.0.0.1','localhost'].includes(base.hostname))
assert(!base.username&&!base.password&&base.href===base.origin+'/')

test('First and returning visitors can reach the 3D chat with no external scripts or stored session',{timeout:95000},async t=>{
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
  t.after(()=>b.close())
  const ctx=await b.newContext({viewport:{width:1200,height:860},locale:'uk-UA',serviceWorkers:'block'})
  const page=await ctx.newPage(),unexpected=[],results=[]
  page.on('pageerror',e=>unexpected.push(e.name))
  page.on('request',r=>{
    const u=new URL(r.url())
    if(['data:','blob:','about:'].includes(u.protocol))return
    if(u.origin!==base.origin||!['GET','HEAD'].includes(r.method())||u.pathname.startsWith('/api/')){
      unexpected.push([r.method(),u.origin,r.resourceType()])
    }
  })
  page.on('response',r=>{
    if(r.status()>=400)unexpected.push([r.status(),new URL(r.url()).pathname])
  })
  for(let pass=0;pass<2;pass++){
    const start=Date.now()
    const response=await page.goto(base.origin+'/demo/?lang=uk',{timeout:30000})
    assert(response.ok())
    assert.match(response.headers()['cache-control'],/no-store/)
    await page.locator('main[aria-busy=false]').waitFor({timeout:30000})
    await page.locator('iframe').first().contentFrame().locator('.b3-console textarea').first().waitFor()
    const resources=(await Promise.all(page.frames().map(f=>f.evaluate(()=>
      performance.getEntriesByType('resource').map(e=>{
        const u=new URL(e.name)
        return {path:u.pathname,query:u.search,bytes:e.transferSize,size:e.decodedBodySize}
      })
    )))).flat()
    const code=resources.filter(e=>e.path.startsWith('/demo/assets/')||['/demo/workspace.js','/demo/app.css'].includes(e.path))
    for(const path of ['/demo/workspace.js','/demo/app.css']){
      const main=code.find(e=>e.path===path)
      assert.ok(main&&main.size>100000,path)
      assert.match(main.query,/^\?v=[a-f0-9]{64}$/)
      if(pass)assert.equal(main.bytes,0,'Unexpected redownload of '+path)
    }
    const bytes=code.reduce((n,e)=>n+e.bytes,0)
    results.push(bytes)
    t.diagnostic('Load '+(pass+1)+', 3D chat ready in '+(Date.now()-start)+' ms. Code transfer '+bytes+' bytes.')
    assert.deepEqual(unexpected,[])
    // The desk shadows both Web Storage interfaces with in-memory maps for
    // its own locale. Inspect the unmodified parent and the browser store.
    assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0])
    const state=await ctx.storageState({indexedDB:true})
    assert.equal(state.origins.some(o=>o.localStorage.length||o.indexedDB?.length),false)
    assert.equal(state.cookies.length,0)
    await page.goto('about:blank')
  }
  assert.ok(results[0]>100000&&results[1]<results[0]*0.25)
})
