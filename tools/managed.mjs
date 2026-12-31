// Compile the server-only edition as a single, verifiable Sites ESM Worker.
// The user interface and stage have independent content hashes. No demo seed,
// native device bridge, generic login handlers, or development identity source.
import {readFileSync,writeFileSync,existsSync,realpathSync,cpSync,lstatSync,mkdirSync,renameSync} from 'node:fs'
import {dirname,join,resolve,isAbsolute} from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'
const root=resolve(import.meta.dirname,'..')
const {build}=createRequire(join(root,'app/package.json'))('esbuild')
const client=join(root,'app/managed')
const server=join(root,'engine/managed')
const read=(f)=>readFileSync(f,'utf8')
const digest=s=>createHash('sha256').update(s).digest('hex')
const bundle=async (opt)=> (await build({absWorkingDir:root,platform:'browser',format:'esm',bundle:true,target:['chrome118','safari17','firefox120'],write:false,
  external:['__APP__','__STAGE__'],jsx:'automatic',minify:true,legalComments:'inline',define:{'process.env.NODE_ENV':'"production"'},...opt})).outputFiles[0].text
const js=name=>bundle({entryPoints:[join(client,name)]})
export async function compileClient(prefix='/static/'){
  assert(['/static/','/assets/bos-seat/'].includes(prefix))
  const files={}
  const asset=(name,data,type)=>{
    const path=prefix+digest(data).slice(0,24)+'-'+name
    files[path]=[data,type];return path
  }
  const stage=asset('office.js',await js('stage.ts'),'text/javascript')
  const app=asset('workspace.js',(await js('main.jsx')).replaceAll('__STAGE__',stage),'text/javascript')
  const start=asset('start.js',(await js('entry.mjs')).replaceAll('__APP__',app),'text/javascript')
  const css=asset('workspace.css',await js('style.css'),'text/css')
  const icon=asset('mark.svg',read(join(client,'mark.svg')),'image/svg+xml')
  const index=read(join(client,'shell.html')).replace('__BOOT__',()=>read(join(client,'boot.html'))).replace('__START__',start).replace('__CSS__',css).replace('__ICON__',icon)
  return {index,files}
}
export async function compile(){
  const assets=await compileClient()
  const code=await bundle({stdin:{contents:'import {serve} from "./http.mjs";export default serve('+JSON.stringify(assets)+')',resolveDir:server,loader:'js'}})
  assert.ok(!/demo-seed|bos(?:Demo|DemoState)|fakeIdentity|127\.0\.0\.1|__STAGE__|__APP__|\/v1\/demo\b|PRIVATE KEY-----[a-z0-9]{10}/i.test(code))
  return {code,assets}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===realpathSync(process.argv[1])){
  const [dir,...extra]=process.argv.slice(2)
  assert(dir&&isAbsolute(dir)&&extra.length===0,'Expected path to a Sites ESM checkout')
  const dest=realpathSync(dir)
  assert(!dest.startsWith(root+'/')&&dest!==root&&lstatSync(join(dest,'worker')).isDirectory())
  const path=join(dest,'.openai/hosting.json')
  assert(lstatSync(path).isFile()&&realpathSync(path)===path)
  const m=JSON.parse(read(path))
  assert(m.project_id&&!m.static&&(!m.d1||m.d1==='DB')&&!m.r2&&(!m.capabilities||m.capabilities.every(c=>c==='mcp')))
  const {code,assets}=await compile()
  const migrations=join(dest,'drizzle')
  if(!existsSync(migrations))mkdirSync(migrations,{mode:0o700})
  assert(lstatSync(migrations).isDirectory())
  const source=join(server,'drizzle')
  const {readdirSync}=await import('node:fs')
  for(const name of readdirSync(source)){
    const f=join(migrations,name)
    assert(!existsSync(f)||lstatSync(f).isFile()&&read(f)===read(join(source,name)),'Immutable migration '+name)
    if(!existsSync(f))cpSync(join(source,name),f)
  }
  const atomic=(file,data)=>{
    const tmp=file+'.next'
    writeFileSync(tmp,data,{flag:'wx',mode:0o600});renameSync(tmp,file)
  }
  atomic(path,JSON.stringify({...m,d1:'DB',capabilities:['mcp']},null,2)+'\n')
  atomic(join(dest,'worker/index.js'),code)
  console.log(JSON.stringify({sha256:digest(code),workerBytes:Buffer.byteLength(code),assets:Object.keys(assets.files)}))
}
