// Generate an independent Wrangler project from the reviewed public website.
// No account is selected or written by this tool.
import {readFileSync,writeFileSync,realpathSync,mkdirSync,readdirSync,lstatSync,existsSync,renameSync,mkdtempSync,rmSync} from 'node:fs'
import {join,dirname,basename,resolve,isAbsolute} from 'node:path'
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {verifiedImage} from './image.mjs'
import {demoFile} from '../src/worker.mjs'
import {guide} from '../guide/build.mjs'
import {audit} from '../../tools/catalog.mjs'
const [web,output,pin,origin,worker,alias,...rest]=process.argv.slice(2)
assert(alias===undefined||alias==='--www')
const www=alias==='--www'
assert(web&&output&&isAbsolute(output)&&!rest.length&&!existsSync(output))
assert(/^[a-z][a-z0-9-]{1,48}$/.test(worker))
const site=new URL(origin)
assert(site.origin===origin&&site.protocol==='https:'&&!site.port&&/^[a-z0-9]+[a-z0-9.-]*\.[a-z]{2,}$/.test(site.host))
if(www)assert(!site.hostname.startsWith('www.')&&site.hostname.length<=249,'Use the canonical apex')
const input=realpathSync(web),parent=realpathSync(dirname(output)),target=join(parent,basename(output))
assert(!existsSync(target)&&!target.startsWith(input+'/'))
const report=audit(join(input,'download'),pin)
const read=f=>readFileSync(f,'utf8')
const meta=JSON.parse(read(join(input,'download/manifest.json')))
assert(meta.edition==='bos'&&meta.mac.distribution==='preview'&&meta.mac.notarized===false)
const plist=read(resolve(import.meta.dirname,'../../macOS/Window/Info.plist'))
const build=Number(/<key>CFBundleVersion<\/key>\s*<string>(\d+)<\/string>/.exec(plist)?.[1])
assert(meta.release==='8.0.0'&&meta.mac.build===build&&!meta.previous)
const from=new URL(/rel="canonical" href="([^"]+)"/.exec(read(join(input,'index.html')))[1]).origin
const reviewed=new Set(['index.html','styles.css','install.css','install.js','explore.css','explore.js','mac.js',
  'public.css','portal.js','spatial.js','logo.svg','sitemap.xml','robots.txt'])
const admissible=f=>reviewed.has(f)||/^((en|he|ru)\/)?(install\/)?index\.html$/.test(f)||
  /^assets\/(?:(?:manrope|heebo)-[a-z]+-wght-normal\.woff2|(?:manrope|heebo)-license\.txt)$/.test(f)||
  /^images\/[a-z0-9-]+\.(png|webp)$/.test(f)||f.startsWith('download/')||!!demoFile('/'+f)
const temp=mkdtempSync(join(parent,'.bos-edge-'))
const write=(p,v)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,v,{flag:'wx'})}
const hasher=createHash('sha256')
try{
  const pub=join(temp,'public')
  for(const rel of readdirSync(input,{recursive:true}).sort()){
    const path=join(input,rel),s=lstatSync(path)
    assert(!s.isSymbolicLink(),'Link in site '+rel)
    if(s.isDirectory()||/^(?:(?:en|he|ru)\/)?guide\//.test(rel))continue
    assert(admissible(rel)&&s.isFile()&&s.size<=25*1024*1024&&s.nlink===1,'Review '+rel)
    const text=/\.(?:html|xml|txt)$/.test(rel)&&!rel.includes('download/')&&!rel.includes('demo/')
    write(join(pub,rel),text?read(path).replaceAll(from,origin):readFileSync(path))
  }
  guide(pub,pin,origin)
  // Only version the two large, public, compiled demo resources whose names
  // do not already contain a build hash. HTML and session state stay uncached.
  const versions={}
  for(const [entry,asset] of [['demo/index.js','/demo/workspace.js'],['demo/desk/index.html','/demo/app.css']]){
    const path=join(pub,entry),source=read(path)
    assert.equal(source.split(asset).length,2,'Review demo reference in '+entry)
    const hash=createHash('sha256').update(readFileSync(join(pub,asset))).digest('hex')
    versions[asset]=hash
    writeFileSync(path,source.replace(asset,asset+'?v='+hash))
  }
  const files=[]
  for(const rel of readdirSync(pub,{recursive:true}).sort()){
    const p=join(pub,rel),s=lstatSync(p)
    if(s.isDirectory())continue
    assert(s.size<=25*1024*1024&&s.isFile()&&/^[a-zA-Z0-9+_./-]+$/.test(rel),rel)
    files.push('/'+rel)
    const b=readFileSync(p)
    hasher.update(rel+'\0'+createHash('sha256').update(b).digest('hex')+'\n')
  }
  for(const f of ['index.html','install/index.html','guide/index.html','demo/index.html','demo/desk/index.html','demo/workspace.js','download/catalog.json'])assert(files.includes('/'+f))
  const image=verifiedImage(meta.mac,new Set(files)),digest=createHash('sha256')
  for(const {path,length} of image.segments){
    const part=readFileSync(join(pub,path))
    assert.equal(part.length,length)
    digest.update(part)
  }
  assert.equal(digest.digest('hex'),meta.mac.sha256)
  const config={name:worker,main:'./src/index.mjs',compatibility_date:'2026-12-01',workers_dev:false,preview_urls:false,
    assets:{directory:'./public',binding:'ASSETS',run_worker_first:true,html_handling:'none',not_found_handling:'none'},
    dev:{host:'127.0.0.1',ip:'127.0.0.1',port:4632},
    observability:{enabled:false},routes:[{pattern:site.hostname,custom_domain:true}]}
  if(www)config.routes.push({pattern:'www.'+site.hostname,custom_domain:true})
  write(join(temp,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n')
  write(join(temp,'src/index.mjs'),"import {distribution} from '../edge/worker.mjs'\nexport default distribution("+JSON.stringify({origin,files,versions,version:meta.release,build:meta.mac.build,www,mac:meta.mac})+")\n")
  write(join(temp,'src/worker.mjs'),read(resolve(import.meta.dirname,'../src/worker.mjs')))
  write(join(temp,'edge/worker.mjs'),read(join(import.meta.dirname,'worker.mjs')))
  write(join(temp,'edge/image.mjs'),read(join(import.meta.dirname,'image.mjs')))
  const result={origin,worker,build:meta.mac.build,objects:files.length,downloads:report.files,pin,inventory:hasher.digest('hex')}
  write(join(temp,'receipt.json'),JSON.stringify(result,null,2)+'\n')
  write(join(temp,'catalog.mjs'),read(resolve(import.meta.dirname,'../../tools/catalog.mjs')))
  const checked={receipt:result,files:{}}
  for(const name of ['receipt.json','wrangler.jsonc','src/index.mjs','src/worker.mjs','edge/image.mjs','edge/worker.mjs','catalog.mjs']){
    checked.files[name]=createHash('sha256').update(readFileSync(join(temp,name))).digest('hex')
  }
  const verify=read(join(import.meta.dirname,'verify-template.mjs'))
  write(join(temp,'verify.mjs'),'const checked='+JSON.stringify(checked,null,2)+'\n'+verify)
  renameSync(temp,target)
  console.log(JSON.stringify(result))
}finally{rmSync(temp,{recursive:true,force:true})}
