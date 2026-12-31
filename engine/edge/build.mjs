import {catalogue} from '../runtime/lab/files.mjs'
import {readFileSync,writeFileSync,mkdirSync,realpathSync,existsSync,cpSync,lstatSync,rmSync} from 'node:fs'
import {createRequire} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {dirname,join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {fileURLToPath} from 'node:url'
const parent=resolve(import.meta.dirname,'..'), app=resolve(parent,'../app')
const {build}=createRequire(join(app,'package.json'))('esbuild')
function sourcePack(){
  const base=resolve(parent,'..')
  const result={}
  for(const [id,file] of Object.entries(catalogue)){
    if(id==='provider')continue
    const path=join(base,file)
    if(!path.startsWith(base+'/')||realpathSync(path)!==path||!lstatSync(path).isFile()||lstatSync(path).size>28000)throw Error('Unverified source file')
    result[id]=readFileSync(path,'utf8')
  }
  return result
}
function schema(){
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(join(parent,'runtime/schema.sql'),'utf8'))
  const statements=db.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all().map(r=>r.sql)
  db.close()
  return statements
}
export async function bundle(entry,debug=false,relay=false){
  const code=await build({entryPoints:[join(import.meta.dirname,entry)],bundle:true,format:'esm',platform:'node',target:'es2023',
    nodePaths:[join(app,'node_modules')],external:['cloudflare:workers','cloudflare:sockets','node:*'],write:false,legalComments:'inline',minify:!debug,
    define:{'import.meta.env.DEV':'false','process.env.NODE_ENV':'"production"','__BOS_EDGE_TEST__':String(debug)},
    plugins:[{name:'primary',setup(b){
      if(relay){
        b.onResolve({filter:/^\.\/relay\/disabled\.mjs$/},()=>({path:join(import.meta.dirname,'relay/transport.mjs')}))
        b.onResolve({filter:/^\.\/bos_flex_tls\.wasm$/},()=>({path:'./bos_flex_tls.wasm',external:true}))
      }
      b.onResolve({filter:/\/core\.mjs$/},a=>resolve(a.resolveDir,a.path)===join(parent,'runtime/core.mjs')?{path:'core',namespace:'bos'}:null)
      b.onResolve({filter:/^bos:files$/},()=>({path:'files',namespace:'bos'}))
      b.onResolve({filter:/^\.\/syntax\.mjs$/},a=>a.importer.endsWith('/lab/changes.mjs')?{path:'parser',namespace:'bos'}:null)
      b.onLoad({filter:/^files$/,namespace:'bos'},()=>({loader:'js',contents:'export default '+JSON.stringify(sourcePack())}))
      // Parse in the browser build of PostCSS. No Node file readers, source
      // maps from disk, dynamic require or access to the host filesystem.
      b.onLoad({filter:/^parser$/,namespace:'bos'},async()=>{
        const parser=await build({stdin:{contents:"export {parse as readSyntax} from '@babel/parser';export {default as cssSyntax} from 'postcss/lib/parse'",resolveDir:app},
          platform:'browser',bundle:true,format:'esm',write:false,legalComments:'inline',target:'es2023'})
        return {loader:'js',contents:parser.outputFiles[0].text}
      })
      b.onResolve({filter:/^bos:schema$/},()=>({path:'schema',namespace:'bos'}))
      b.onLoad({filter:/.*/,namespace:'bos'},a=>a.path==='schema'?{loader:'js',contents:'export default '+JSON.stringify(schema())}:
        {resolveDir:app,loader:'ts',contents:readFileSync(join(parent,'src/server.ts'),'utf8')})
    }}]})
  return code.outputFiles[0].text
}
export async function pages(out,dot=process.env.BOS_DOT_LINK==='1'){
  const web=join(parent,'dist/web'),root=join(out,'files')
  const {index,entry,routes}=JSON.parse(readFileSync(join(parent,'dist/runtime/web.json'),'utf8'))
  if(existsSync(root)){
    if(!lstatSync(root).isDirectory()||!existsSync(join(out,'bos-office-output')))throw Error('Use an empty directory')
    rmSync(root,{recursive:true})
  }
  mkdirSync(root,{recursive:true})
  writeFileSync(join(out,'bos-office-output'),'7\n')
  for(const [n,item] of Object.entries(index)){
    if(n.includes('..')||n.startsWith('/')||!/^[a-zA-Z0-9_./@-]+$/.test(n))throw Error('Unsafe name')
    if(/^assets\/(?:Trading|Terminal)-/i.test(n))continue
    const bytes=readFileSync(join(web,n))
    if(createHash('sha384').update(bytes).digest('base64')!==item.id)throw Error('Asset mismatch')
    mkdirSync(dirname(join(root,n)),{recursive:true});writeFileSync(join(root,n),bytes)
  }
  for(const area of ['desk','visit']){
    const css=area==='desk'?'app.css':'service.css'
    const version=Buffer.from(index[css].id,'base64').toString('base64url').slice(0,22)
    const warm=area==='desk'?routes.staff.map(path=>'<link rel="modulepreload" href="'+path+'" integrity="sha384-'+index[path.slice(1)].id+'">').join(''):''
    const boot=area==='desk'?readFileSync(join(parent,'../app/managed/boot.html'),'utf8'):''
    const doc='<!doctype html><html data-bos-server="1"'+(dot&&area==='desk'?' data-bos-dot="1"':'')+(area==='desk'&&process.env.BOS_MAIL_SERVICE?' data-bos-mail="1"':'')+' lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"><meta name="theme-color" content="#12141c"><link rel="icon" href="/ym-notify/mark.svg"><title>bOS Workspace</title><link rel="stylesheet" href="/'+css+'?v='+version+'" integrity="sha384-'+index[css].id+'">'+warm+'</head><body><div id="root"></div>'+boot+'<script type="module" src="'+entry+'" integrity="sha384-'+index[entry.slice(1)].id+'"></script></body></html>'
    writeFileSync(join(root,area+'.html'),doc)
  }
  // Release the same seat UI with the office. Its API, sealed inbox and
  // invitation flow still belong exclusively to the authenticated gateway.
  const {compileClient}=await import('../../tools/managed.mjs')
  const client=await compileClient('/assets/bos-seat/')
  const seat=join(root,'assets','bos-seat')
  mkdirSync(seat,{recursive:true})
  for(const [path,[data]] of Object.entries(client.files)){
    if(!/^\/assets\/bos-seat\/[a-f0-9]{24}-[a-z]+\.(?:js|css|svg)$/.test(path))throw Error('Invalid seat asset')
    writeFileSync(join(root,path.slice(1)),data)
  }
  writeFileSync(join(root,'seat.html'),client.index.replace('<html ', '<html data-bos-seat="office" '+(dot?'data-bos-dot="1" ':'')))
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===realpathSync(process.argv[1])){
  const out=resolve(process.argv[2])
  mkdirSync(out,{recursive:true})
  await pages(out)
  const relay=process.env.BOS_FLEXCARD_ROUTE==='relay'
  let wasmSize=0
  if(relay){
    const target=resolve(process.env.CARGO_TARGET_DIR||join(parent,'../.cache/relay'))
    execFileSync('cargo',['build','--locked','--target','wasm32-wasip1','--release','--target-dir',target],{cwd:join(import.meta.dirname,'relay'),stdio:'inherit'})
    const wasm=readFileSync(join(target,'wasm32-wasip1/release/bos_flex_tls.wasm'))
    const module=new WebAssembly.Module(wasm)
    if(WebAssembly.Module.exports(module).some(e=>e.name==='invalid_origin')||
        WebAssembly.Module.imports(module).some(e=>e.module!=='wasi_snapshot_preview1'))throw Error('Unexpected TLS artifact')
    writeFileSync(join(out,'bos_flex_tls.wasm'),wasm)
    wasmSize=gzipSync(wasm).length
  }
  const source=await bundle('worker.mjs',false,relay)
  if(gzipSync(source).length+wasmSize>2.9*1024*1024||source.includes('TEST Office'))throw Error('Invalid release bundle')
  writeFileSync(join(out,'worker.mjs'),source)
  const name=process.env.BOS_OFFICE_NAME||'bos-company-office'
  if(!/^[a-z0-9-]{3,58}$/.test(name))throw Error('Invalid Worker name')
  const config={name,main:'worker.mjs',compatibility_date:'2026-12-18',compatibility_flags:['nodejs_compat'],workers_dev:true,preview_urls:false,
    assets:{directory:'./files',binding:'FILES',run_worker_first:true,html_handling:'none',not_found_handling:'none'},
    durable_objects:{bindings:[{name:'COMPANY',class_name:'Office'}]},migrations:[{tag:'v1',new_sqlite_classes:['Office']}],
    observability:{enabled:true,head_sampling_rate:0.02,logs:{enabled:true,invocation_logs:false},traces:{enabled:true,head_sampling_rate:0.01}}}
  if(process.env.BOS_TELEGRAM_SERVICE){
    const service=process.env.BOS_TELEGRAM_SERVICE
    if(!/^[a-z0-9-]{3,58}$/.test(service)||service===name)throw Error('Invalid bot service')
    config.services=[{binding:'BOT_MANAGER',service,entrypoint:'BotManager'}]
  }
  if(process.env.BOS_DESTINATION_SERVICES){
    const services=process.env.BOS_DESTINATION_SERVICES.split(',')
    if(services.length!==1)throw Error('Invalid destination service list')
    for(const [i,service] of services.entries()){
      if(!/^[a-z][a-z0-9-]{2,57}$/.test(service)||[name,process.env.BOS_TELEGRAM_SERVICE].includes(service))throw Error('Invalid destination service')
      config.services=[...(config.services||[]),{binding:'AIO_DESTINATION_'+i,service,entrypoint:'DestinationStatus'}]
    }
  }
  if(process.env.BOS_MAIL_SERVICE){
    const service=process.env.BOS_MAIL_SERVICE
    if(!/^[a-z][a-z0-9-]{2,57}$/.test(service)||name===service||config.services?.some(x=>x.service===service))throw Error('Invalid mail service')
    config.services=[...(config.services||[]),{binding:'MAIL_SERVICE',service,entrypoint:'OfficeMail'}]
  }
  if(process.env.BOS_FLEXCARD_ROUTE==='gateway')config.vpc_networks=[{binding:'FLEXCARD_EGRESS',network_id:'cf1:network'}]
  else if(!relay&&process.env.BOS_FLEXCARD_ROUTE&&process.env.BOS_FLEXCARD_ROUTE!=='worker')throw Error('Unknown FlexCard route')
  if(relay||config.services?.length)config.observability.traces={enabled:false}
  writeFileSync(join(out,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n')
  console.log({bytes:Buffer.byteLength(source),gzip:gzipSync(source).length})
}
