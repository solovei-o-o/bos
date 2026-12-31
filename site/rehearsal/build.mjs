import {createRequire} from 'node:module'
import {join,resolve,basename} from 'node:path'
import {readFileSync as read,writeFileSync as write,mkdirSync,rmSync,readdirSync,cpSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const here=import.meta.dirname,app=resolve(here,'../../app'),engine=resolve(here,'../../engine'),out=join(here,'dist')
const require=createRequire(join(app,'package.json')),{build}=require('esbuild')
const qa=process.argv.includes('--qa')
const desk=join(out,'desk'),web=join(engine,'dist/web')
const script=readdirSync(join(web,'assets')).filter(f=>/^bos-main-[\w-]+\.js$/.test(f))
assert.equal(script.length,1)
rmSync(out,{recursive:true,force:true})
mkdirSync(desk,{recursive:true})
const content=f=>read(f,'utf8')
const shim=join(here,'crypto.mjs')
await build({entryPoints:[join(here,'run.mjs')],bundle:true,platform:'browser',format:'iife',
  target:'es2022',minify:!qa,legalComments:'external',nodePaths:[join(app,'node_modules')],
  alias:{'node:crypto':shim,'node:buffer':join(here,'buffer.mjs'),'node:util':shim,'node:zlib':join(here,'zip.mjs')},
  inject:[join(here,'buffer.mjs')],loader:{'.sql':'text','.wasm':'binary'},
  define:{'process.env.NODE_ENV':'"production"',__LOCAL_QA__:String(qa)},
  outfile:join(out,'workspace.js'),
  plugins:[{name:'in-memory-only',setup(b){
    b.onLoad({filter:/\/sql-wasm\.js$/},args=>({contents:content(args.path).replace('require("node:fs")','Object.freeze({})')}))
    b.onResolve({filter:/\/core\.mjs$/},args=>args.path.endsWith('/core.mjs')?{path:join(engine,'dist/runtime/core.mjs')}:null)
    b.onLoad({filter:/\/core\.mjs$/},args=>{
      const original=content(args.path)
      assert.match(original,/^import \{createRequire as mkRequire/)
      return {contents:original.slice(original.indexOf('\n')+1)}
    })
    b.onLoad({filter:/\/check-receipt\.mjs$/},args=>{
      const original=content(args.path)
      assert.match(original,/\nfunction read\(path,max\)/)
      return {contents:original.split('\nfunction read(path,max)')[0].replace(/^import .+from 'node:(fs|url)'$/gm,'')}
    })
    b.onLoad({filter:/\/runtime\/sql\.mjs$/},args=>{
      const s=content(args.path)
      assert.ok(s.includes('export class CompanyDB')&&s.includes('export function connect'))
      return {contents:s.slice(s.indexOf('class Query'),s.indexOf('function parameters'))+
        'const parameters=(_,args)=>args\n'+s.slice(s.indexOf('export class CompanyDB'),s.indexOf('export function connect'))}
    })
  }}]})
const names=['app.css','assets','ym-auth','ym-studio','ym-notify','licenses','service.css','signin.css']
for(const name of names)cpSync(join(web,name),join(out,name),{recursive:true,filter:file=>!file.endsWith('.br')})
for(const f of readdirSync(join(out,'assets'))){
  if(!f.endsWith('.js'))continue
  const path=join(out,'assets',f)
  let s=content(path)
  // Only rewrite static, build-time asset paths. Application routes are
  // virtual; a real origin never receives a workspace request.
  s=s.replace(/(["'\x60])\/(ym-(?:auth|studio|notify)|assets)\//g,'$1/demo/$2/')
  // Vite stores preload dependencies without the public base, adding
  // "/" later. Avoid touching relative module imports or application links.
  s=s.replace(/(__vite__mapDeps=[^\n]+?m\.f=\[)([^\]]*)\]/g,
    (_,head,list)=>head+list.replaceAll('"assets/','"demo/assets/')+']')
  write(path,s)
}
for(const name of ['app.css','signin.css','service.css']){
  const path=join(out,name)
  write(path,content(path).replaceAll('/ym-','/demo/ym-').replaceAll('/assets/','/demo/assets/'))
}
for(const file of ['frame.js','frame.html','index.html','index.js','demo.css']){
  if(existsSync(join(here,file)))write(join(file.startsWith('frame')?desk:out,file==='frame.html'?'index.html':file),content(join(here,file)).replaceAll('BOS_ENTRY_FILE',script[0]))
}
if(process.argv.includes('--self-hosted')){
  const f=join(out,'index.js')
  write(f,content(f).replace("localePath+'install/'","'/#install'").replace('href=localePath',"href='/'"))
}
const licenses=[]
for(const name of ['sql.js','buffer','base64-js','ieee754','fflate']){
  const base=join(here,'node_modules',name),pkg=JSON.parse(content(join(base,'package.json')))
  const license=readdirSync(base).find(s=>/^licen[cs]e(\..+)?$/i.test(s))
  assert.ok(license,name)
  licenses.push(pkg.name+' '+pkg.version+'\n'+content(join(base,license)))
}
for(const dep of ['ciphers','hashes','post-quantum'])licenses.push('@noble/'+dep+'\n'+content(join(app,'node_modules/@noble',dep,'LICENSE')))
write(join(out,'NOTICES.txt'),licenses.join('\n\n'))
console.log(qa?'Local rehearsal':'Browser demo',script[0],read(join(out,'workspace.js')).length)

if(process.argv.includes('--self-hosted')||process.argv.includes('--distribution')){
  assert.ok(!qa)
  const target=join(here,'../public/demo')
  if(existsSync(target)){
    assert.ok(existsSync(join(target,'workspace.js'))&&existsSync(join(target,'desk/frame.js')),'Refuse to replace an unrelated folder')
    rmSync(target,{recursive:true})
  }
  cpSync(out,target,{recursive:true})
}
