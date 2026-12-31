import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
const {build}=createRequire(new URL('../../app/package.json',import.meta.url))('esbuild')
export async function make(folder,worker,account,profile="inbox"){
  assert(['inbox','verification','central'].includes(profile))
  assert(/^[a-z][a-z0-9-]{1,52}$/.test(worker)&&/^[0-9a-f]{32}$/.test(account))
  assert(resolve(folder)===folder&&!folder.startsWith(resolve(import.meta.dirname,'../..')+'/'))
  const code=await build({entryPoints:[join(import.meta.dirname,profile+'.mjs')],bundle:true,format:'esm',platform:'node',target:'es2023',
    external:['cloudflare:workers','node:*'],write:false,legalComments:'inline',minify:true,metafile:true})
  const src=code.outputFiles[0].text
  assert(!/repost\.php|dataconect\.com|cloudflare:sockets|ApiPassword|XMLHttpRequest|new WebSocket|node:(?:https?|tls|dgram|child_process)/i.test(src))
  // There is one inbound handler. No outgoing fetch or network sender.
  assert.equal((src.match(/\bfetch\s*\(/g)||[]).length,1)
  assert(!Object.keys(code.metafile.inputs).some(path=>/doctor|dispatch|relay/.test(path)))
  mkdirSync(folder,{mode:0o700})
  writeFileSync(join(folder,'inbox.mjs'),src)
  const config={name:worker,account_id:account,main:'inbox.mjs',compatibility_date:'2026-12-18',compatibility_flags:['nodejs_compat'],
    workers_dev:true,preview_urls:false,durable_objects:{bindings:[{name:'INBOX',class_name:'Inbox'}]},
    migrations:[{tag:'v1',new_sqlite_classes:['Inbox']}],observability:{enabled:false,logs:{enabled:false,invocation_logs:false},traces:{enabled:false}}}
  writeFileSync(join(folder,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n')
}
if(import.meta.main)await make(...process.argv.slice(2))
