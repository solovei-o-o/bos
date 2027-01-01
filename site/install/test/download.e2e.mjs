// Optional desktop QA. Even the live pass is restricted to public GET/HEAD
// requests, with no account, checkout, workspace or billing access.
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {Readable} from 'node:stream'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {readFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {issuer,prefix} from '../logic.mjs'
import {application} from '../service.mjs'
import {fileSha256} from '../../../tools/file-digest.mjs'

const [bundle,engine,mode]=process.argv.slice(2)
assert.ok(bundle&&['chromium','webkit'].includes(engine)&&['local','live'].includes(mode))
const out=process.env.BOS_EVIDENCE
if(out)mkdirSync(out,{recursive:true})
const root=resolve(bundle)
const {release,kits,assets,source}=JSON.parse(readFileSync(join(root,'receipt.json')))
const current=JSON.parse(readFileSync(join(root,'selected.json'),'utf8'))
const local=mode==='local'?createServer():null
if(local){local.listen(0,'127.0.0.1');await once(local,'listening')}
const site=local?'http://127.0.0.1:'+local.address().port:issuer
const point=site+prefix
const types={woff2:'font/woff2',js:'text/javascript',html:'text/html; charset=utf-8',svg:'image/svg+xml',css:'text/css',webp:'image/webp'}
const files=Object.fromEntries(Object.keys(assets).map(p=>[p,{type:types[p.split('.').pop()]||'application/octet-stream'}]))
const app=application({site,release,kits,files,staticFile:p=>new Response(readFileSync(join(root,'public',p)))})
local?.on('request',async(req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method))throw Error()
    const reply=await app(new Request(new URL(req.url,site),{method:req.method,headers:req.headers}))
    res.writeHead(reply.status,Object.fromEntries(reply.headers))
    if(!reply.body)return res.end()
    Readable.fromWeb(reply.body).on('error',()=>res.destroy()).pipe(res)
  }catch{res.destroy()}
})
const api=createRequire(new URL('../../../app/package.json',import.meta.url))('playwright-core')
const browser=await api[engine].launch({headless:true,...(engine==='chromium'?{channel:'chrome',args:['--disable-background-networking']}: {})})
const ctx=await browser.newContext({locale:'uk-UA',viewport:{width:1440,height:900},acceptDownloads:true})
const page=await ctx.newPage(),issues=[]
const temp=mkdtempSync(join(tmpdir(),'bos-check-download-'))
page.setDefaultTimeout(15500)
page.on('pageerror',e=>issues.push(e.message))
const shot=async label=>{if(out)await page.screenshot({path:join(out,engine+'-'+label+'.png'),animations:'disabled'})}
await ctx.route('**/*',async r=>{
  const q=r.request(),url=new URL(q.url())
  if(url.origin!==site||!url.pathname.startsWith(prefix)||url.pathname.startsWith(prefix+'api/')||
    !['GET','HEAD'].includes(q.method())||url.search){
    issues.push('Unexpected request '+url.pathname)
    return r.abort()
  }
  return r.continue()
})
try{
  const open=page.locator('.local-kit'),select=open.locator('#device'),edition=open.locator('#edition')
  await page.goto(point+'#local/uk')
  await select.waitFor()
  assert.equal(await page.locator('#token').count(),0)
  assert.equal(await select.locator('option').count(),3)
  assert.equal(await edition.locator('option').count(),2)
  assert.equal(await edition.inputValue(),'4b')
  assert.equal(current.length,6)
  for(const lang of ['uk','ru','he','en']){
    await page.locator('header select').selectOption(lang)
    await page.waitForURL(point+'#local/'+lang+'/'+(lang==='uk'?'4b':'9b'))
    for(const id of ['4b','9b']){
      await edition.selectOption(id)
      for(const [width,height] of [[1440,900],[1280,720],[1024,728],[820,730],[375,780],[320,750]]){
        await page.setViewportSize({width,height})
        await page.evaluate(()=>document.fonts.ready)
        const metrics=await page.evaluate(()=>({w:document.scrollingElement.scrollWidth,
          clipped:Array.from(document.querySelectorAll('.tabs button,.cta')).filter(b=>b.scrollWidth>b.clientWidth+1).length,
          y:document.querySelector('.cta').getBoundingClientRect().bottom}))
        if(lang==='uk'||width===820)await shot(lang+'-'+width+(id==='9b'?'-9b':''))
        assert.ok(metrics.w<=width+1&&!metrics.clipped,JSON.stringify({lang,width,height,metrics}))
        if(width>=1200)assert.ok(metrics.y<=height-3,JSON.stringify({lang,width,height,metrics}))
      }
    }
    await page.locator('.help').click()
    const help=page.locator('dialog')
    await help.locator('summary').click()
    assert.equal(await help.locator('.cards-link a').count(),3)
    assert.ok(!(await help.innerText()).includes('sudo bos-x-link'))
    assert.ok(await help.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({width:1440,height:940})
  await page.locator('header select').selectOption('uk')
  await page.waitForURL(point+'#local/uk/9b')
  await page.getByRole('button',{name:'BitLaunch'}).click()
  await page.locator('#token').fill('synthetic-key-for-tab-change')
  await page.locator('.advanced summary').click()
  await page.getByRole('button',{name:'Локально'}).click()
  await select.waitFor()
  await page.getByRole('button',{name:'BitLaunch'}).click()
  assert.equal(await page.locator('#token').inputValue(),'')
  await shot('cloud')
  await page.locator('.advanced summary').click()
  await page.getByRole('button',{name:'Локально'}).click()
  await page.reload()
  await select.waitFor()
  await page.locator('.help').click()
  const guide=page.locator('dialog')
  if(!await guide.locator('details[open]').count())await guide.locator('summary').click()
  if(source){
    const link=guide.locator('.dev-file')
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:85000}),link.click()])
    assert.equal(download.suggestedFilename(),'bOS-X.bundle')
    assert.equal(await download.failure(),null)
    const file=await download.path()
    assert.equal(fileSha256(file),source.sha)
    const refs=execFileSync('git',['bundle','list-heads',file],{encoding:'utf8'}).trim().split('\n')
    const id=refs.find(r=>r.endsWith(' refs/heads/main'))?.split(' ')[0]
    assert.match(id??'',/^[a-f0-9]{40}$/)
    assert.deepEqual(refs.sort(),[id+' HEAD',id+' refs/heads/main'])
    if(out&&engine==='chromium')await download.saveAs(join(out,'bOS-X.bundle'))
    await download.delete()
    console.log('Verified public source bundle',source.tree)
  }
  await shot('guide')
  await page.keyboard.press('Escape')
  for(const {host,model,sha,file,bytes} of current){
    assert.equal(kits[sha].model,model)
    await edition.selectOption(model)
    assert.equal(await open.locator('.file-result').innerText(),'')
    assert.match(await open.locator('p.note').innerText(),model==='9b'?/12 ГБ/:/7 ГБ/)
    assert.equal(kits[sha].host,host)
    await select.selectOption(host)
    const link=open.locator('a.cta')
    assert.equal(await link.getAttribute('href'),prefix+'kit/'+sha+'.tar.gz')
    assert.ok((await open.innerText()).includes(String(Math.ceil(bytes/1000000))))
    {
      const [download]=await Promise.all([page.waitForEvent('download',{timeout:85000}),link.click()])
      assert.equal(download.suggestedFilename(),file)
      assert.equal(await download.failure(),null)
      assert.equal(fileSha256(await download.path()),sha)
      assert.ok((await open.locator('details[open]').innerText()).includes(sha))
      const input=open.locator('input[type=file]')
      const requests=[]
      // Chrome re-requests the fixed favicon on a model fragment change.
      // No request from the file checker, no query parameters, no upload.
      const observed=r=>{
        if(r.method()==='GET'&&r.url()===point+'logo.svg'&&!r.postData())return
        requests.push(r.method()+' '+new URL(r.url()).pathname)
      }
      page.on('request',observed)
      if(host==='darwin-arm64'){
        await edition.selectOption(model==='4b'?'9b':'4b')
        await open.locator('summary').click()
        await input.setInputFiles(await download.path())
        await open.locator('.file-result.wrongFile').waitFor()
        await edition.selectOption(model)
        await open.locator('summary').click()
        assert.equal(await open.locator('.file-result').innerText(),'')
        const damaged=readFileSync(await download.path())
        damaged[Math.floor(damaged.length/2)]^=1
        const localPath=join(temp,'copy.tar.gz')
        writeFileSync(localPath,damaged)
        await input.setInputFiles(localPath)
        await open.locator('.file-result.wrongFile').waitFor()
        assert.equal(await open.locator('.command').count(),0)
        await input.setInputFiles({name:file,mimeType:'application/gzip',buffer:Buffer.from('incomplete')})
        await open.locator('.file-result.wrongFile').waitFor()
      }
      await input.setInputFiles(await download.path())
      await open.locator('.file-result.checkedFile').waitFor()
      assert.equal(await open.locator('.command').first().innerText(),'bash "Open bOS.command"')
      page.off('request',observed)
      assert.deepEqual(requests,[])
      if(host==='darwin-arm64')await shot('after-'+model)
      if(out&&engine==='chromium'&&mode==='live')await download.saveAs(join(out,file))
      await download.delete()
      console.log(mode,engine,file,bytes,'bytes MATCH')
    }
  }
  assert.deepEqual(issues,[])
  console.log('No file transfers during verification. 2 models × 4 languages × 6 sizes.')
}catch(error){
  await shot('failure').catch(()=>{})
  console.warn(issues.slice(0,3))
  throw error
}finally{
  await browser.close()
  rmSync(temp,{force:true,recursive:true})
  local?.close()
  local?.closeAllConnections()
}
