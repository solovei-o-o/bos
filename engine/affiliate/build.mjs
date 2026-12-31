import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
const {build}=createRequire(new URL('../../app/package.json',import.meta.url))('esbuild')
export async function make(folder,host,worker,account){
  assert(/^[a-z0-9-]{1,63}\.dataconect\.com$/.test(host)&&/^[a-z][a-z0-9-]{1,52}$/.test(worker)&&/^[0-9a-f]{32}$/.test(account))
  assert(resolve(folder)===folder&&!folder.startsWith(resolve(import.meta.dirname,'../..')+'/'))
  mkdirSync(folder,{mode:0o700})
  const target=resolve(process.env.CARGO_TARGET_DIR||join(import.meta.dirname,'../../.cache/relay'))
  execFileSync('cargo',['build','--locked','--target','wasm32-wasip1','--release','--features','affiliate','--target-dir',target],{
    cwd:join(import.meta.dirname,'../edge/relay'),env:{...process.env,BOS_AFFILIATE_TLS_HOST:host},stdio:'inherit'})
  const bytes=readFileSync(join(target,'wasm32-wasip1/release/bos_flex_tls.wasm'))
  const module=new WebAssembly.Module(bytes),keys=WebAssembly.Module.exports(module).map(e=>e.name)
  assert(keys.includes('affiliate_begin')&&!keys.includes('begin')&&!keys.includes('invalid_origin')&&bytes.includes(Buffer.from(host)))
  assert(WebAssembly.Module.imports(module).every(e=>e.module==='wasi_snapshot_preview1'))
  writeFileSync(join(folder,'affiliate.wasm'),bytes)
  const code=await build({entryPoints:[join(import.meta.dirname,'worker.mjs')],bundle:true,format:'esm',platform:'node',target:'es2023',
    external:['cloudflare:workers','cloudflare:sockets','node:*','./affiliate.wasm'],write:false,legalComments:'inline',minify:true,define:{__AFFILIATE_HOST__:JSON.stringify(host)}})
  writeFileSync(join(folder,'destination.mjs'),code.outputFiles[0].text)
  const config={name:worker,account_id:account,main:'destination.mjs',compatibility_date:'2026-12-18',compatibility_flags:['nodejs_compat'],
    workers_dev:true,preview_urls:false,durable_objects:{bindings:[{name:'RECEIPTS',class_name:'Receipts'}]},
    migrations:[{tag:'v1',new_sqlite_classes:['Receipts']}],observability:{enabled:false,logs:{enabled:false,invocation_logs:false},traces:{enabled:false}}}
  writeFileSync(join(folder,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n')
}
if(import.meta.main)await make(...process.argv.slice(2))
