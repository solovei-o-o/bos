import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {readFile,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'

const base=new URL(process.env.BOS_URL??'http://127.0.0.1:4632').origin
const host=process.env.BOS_ORIGIN??'https://b10s.click'
const shots=process.env.BOS_SHOTS
const pw=createRequire(new URL('../../app/package.json',import.meta.url))('playwright-core')

for(const engine of ['chromium','webkit'])test(engine+' • from the website to a verified local setup',{timeout:220000},async()=>{
  const b=await pw[engine].launch({headless:true,...engine==='chromium'?{channel:'chrome'}:{}})
  const work=await mkdtemp(join(tmpdir(),'bos-first-run-'))
  const errors=[]
  try{
    const p=await b.newPage({reducedMotion:'reduce',acceptDownloads:true})
    p.setDefaultTimeout(9000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('favicon.ico'))errors.push(r.status()+' '+r.url())})
    p.on('request',r=>{if(!r.url().startsWith(base+'/')||!['GET','HEAD'].includes(r.method()))errors.push('unexpected request '+r.method()+' '+new URL(r.url()).origin+' '+r.resourceType())})
    const fit=async(lang,state,width)=>{
      await p.setViewportSize({width,height:width<=500?844:956})
      await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0)})
      const bad=await p.evaluate(()=>[...document.querySelectorAll('html,main,.actions,.route,.route h1,.hero,nav,.cta,.progress-row,.launch-links,.verify-input,summary')].filter(e=>e.getClientRects().length&&e.clientWidth>0&&e.scrollWidth>e.clientWidth+3).map(e=>[e.tagName,e.className,e.scrollWidth,e.clientWidth]))
      if(shots&&engine==='chromium'&&[390,1440].includes(width)&&['uk','he'].includes(lang))await p.screenshot({path:join(shots,'launch-'+lang+'-'+state+'-'+width+'.jpg'),quality:87})
      if(bad.length)errors.push([lang,state,width,bad])
    }
    const across=async(l,s)=>{for(const w of [320,390,768,820,1024,1440])await fit(l,s,w)}
    for(const lang of ['uk','en','he','ru']){
      const root=lang==='uk'?'/':'/'+lang+'/'
      assert.equal((await p.goto(base+root)).status(),200)
      assert.equal(await p.locator('html').getAttribute('dir'),lang==='he'?'rtl':'ltr')
      assert.equal(await p.locator('#language').inputValue(),lang)
      assert.equal(await p.locator('#workspace-demo').getAttribute('href'),'/demo/?lang='+lang)
      assert.equal(await p.locator('#hero-mac').getAttribute('href'),root+'install/')
      await across(lang,'home')
      await p.locator('#hero-mac').click()
      await p.waitForURL(base+root+'install/')
      const roles=['new','team','server'],drafts=new Set()
      for(const role of roles){
        if(role!=='new')await p.locator('[data-choice="'+role+'"]').click()
        const panel=p.locator('[data-route]:visible')
        assert.equal(await panel.getAttribute('id'),'view-'+role)
        assert.equal(await p.locator('[data-choice][aria-current]').getAttribute('data-choice'),role)
        assert.equal(await p.locator('h1:visible').count(),1)
        await across(lang,role)
        if(role==='server')continue
        const link=new URL(await panel.locator('.setup-chat').getAttribute('href'))
        if(await panel.getAttribute('id')==='team'){
          assert.equal(await panel.locator('.cloud-start a').getAttribute('href'),'https://chatgpt.com/')
          assert((await panel.locator('.cloud-start').textContent()).includes('$bos-workspace'))
          assert(link.searchParams.get('prompt').indexOf('$bos-workspace')<link.searchParams.get('prompt').indexOf('~/Developer/bOS'))
        }
        assert.equal(link.protocol,'codex:')
        assert.equal(link.hostname,'new')
        const request=link.searchParams.get('prompt')
        assert(request.includes(host+'/download/bOS-8.0.0-source.bundle')&&request.includes('start-mac.sh office')&&request.includes('~/Developer/bOS')&&request.match(/[a-f0-9]{64}/))
        assert.match(request,/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/v8\.0\.0-build\.\d+/)
        assert.equal(await panel.locator('.handoff pre').textContent(),request)
        assert(!drafts.has(request))
        drafts.add(request)
        await panel.locator('.handoff summary').click()
        await fit(lang,'codex-'+role,320)
        await panel.locator('.handoff summary').click()
        const trial=panel.locator('.try-demo a').last()
        assert.equal(await trial.getAttribute('href'),'/demo/?lang='+lang+'&view=finance')
        for(const shot of await p.locator('[data-shot]:visible').all()){
          await shot.click()
          assert.equal(await shot.getAttribute('aria-pressed'),'true')
          await p.locator('[data-preview]').evaluate(img=>img.decode())
          assert.equal(await p.locator('[data-preview]').getAttribute('src'),await shot.getAttribute('data-src'))
        }
      }
      await p.goBack()
      assert.equal(await p.locator('[data-route]:visible').getAttribute('data-route'),'team')
      const change=lang==='uk'?'/he/install/':'/install/'
      await p.selectOption('select',change)
      await p.waitForURL(base+change+'#team')
      await p.waitForSelector('#view-team:visible')
    }
    await p.goto(base+'/')
    await p.selectOption('#language','he')
    await p.waitForURL(base+'/he/')
    assert.equal(await p.locator('[data-follow]').getAttribute('href'),'/he/install/')
    await p.goto(base+'/install/#new')
    for(const box of await p.locator('.list input').all())await box.check()
    assert.equal(await p.locator('progress').evaluate(e=>e.value),4)
    await p.locator('.list input').first().uncheck()
    assert.equal(await p.locator('progress').evaluate(e=>e.value),3)
    const panel=p.locator('#view-new')
    const [download]=await Promise.all([p.waitForEvent('download',{timeout:35000}),panel.locator('a.mac').click()])
    const target=join(work,'preview.dmg')
    assert.match(download.suggestedFilename(),/^Workspace-bOS-8\.0\.0-\d+-macOS-arm64\.dmg$/)
    await download.saveAs(target)
    const buf=await readFile(target)
    await panel.locator('.verify summary').click()
    const input=panel.locator('input[type=file]')
    const hash=createHash('sha256').update(buf).digest('hex')
    assert.equal(hash,await input.getAttribute('data-expected'))
    const requests=[]
    p.on('request',r=>requests.push(r.url()))
    await input.setInputFiles(target)
    await panel.locator('output[data-status=ok]').waitFor()
    const verify=async bytes=>{
      const altered=join(work,'changed.dmg')
      await writeFile(altered,bytes)
      await input.setInputFiles(altered)
      await panel.locator('output[data-status=other]').waitFor()
    }
    await verify(buf.subarray(0,16))
    buf[13]^=1
    await verify(buf)
    assert.deepEqual(requests,[])
    await p.locator('[data-choice=team]').click()
    assert.equal(await panel.locator('.verify output').textContent(),'')
    assert.deepEqual(errors,[])
  }finally{
    await b.close()
    await rm(work,{recursive:true,force:true})
  }
})
