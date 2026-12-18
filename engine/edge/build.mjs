import {catalogue} from '../runtime/lab/files.mjs'
import {readFileSync,writeFileSync,mkdirSync,realpathSync,existsSync,cpSync,lstatSync,rmSync} from 'node:fs'
import {createRequire} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {dirname,join,resolve} from 'node:path'
import {createHash} from 'node:crypto'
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
export async function bundle(entry,debug=false){
  const code=await build({entryPoints:[join(import.meta.dirname,entry)],bundle:true,format:'esm',platform:'node',target:'es2023',
    nodePaths:[join(app,'node_modules')],external:['cloudflare:workers','node:*'],write:false,legalComments:'inline',minify:!debug,
    define:{'import.meta.env.DEV':'false','process.env.NODE_ENV':'"production"','__BOS_EDGE_TEST__':String(debug)},
    plugins:[{name:'primary',setup(b){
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
        {resolveDir:app,loader:'ts',contents:readFileSync(join(parent,'src/server.ts'),'utf8')+"\nexport {planningCatalog,visibleEntries} from './server/core-planning.ts'\nexport {requests as readRequests} from './server/team/requests.ts'\nexport {personalProgress} from './server/team/astra.ts'\n"})
    }}]})
  return code.outputFiles[0].text
}
export function pages(out){
  const web=join(parent,'dist/web'),root=join(out,'files')
  const {index,entry}=JSON.parse(readFileSync(join(parent,'dist/runtime/web.json'),'utf8'))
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
    const doc='<!doctype html><html data-bos-server="1" lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"><meta name="theme-color" content="#12141c"><link rel="icon" href="/ym-notify/mark.svg"><title>bOS Workspace</title><link rel="stylesheet" href="/'+css+'?v='+version+'" integrity="sha384-'+index[css].id+'"></head><body><div id="root"></div><script type="module" src="'+entry+'" integrity="sha384-'+index[entry.slice(1)].id+'"></script></body></html>'
    writeFileSync(join(root,area+'.html'),doc)
  }
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===realpathSync(process.argv[1])){
  const out=resolve(process.argv[2])
  mkdirSync(out,{recursive:true})
  pages(out)
  const source=await bundle('worker.mjs')
  if(gzipSync(source).length>2.9*1024*1024||source.includes('TEST Office'))throw Error('Invalid release bundle')
  writeFileSync(join(out,'worker.mjs'),source)
  const name=process.env.BOS_OFFICE_NAME||'bos-company-office'
  if(!/^[a-z0-9-]{3,58}$/.test(name))throw Error('Invalid Worker name')
  const config={name,main:'worker.mjs',compatibility_date:'2026-12-18',compatibility_flags:['nodejs_compat'],workers_dev:true,preview_urls:false,
    assets:{directory:'./files',binding:'FILES',run_worker_first:true,html_handling:'none',not_found_handling:'none'},
    durable_objects:{bindings:[{name:'COMPANY',class_name:'Office'}]},migrations:[{tag:'v1',new_sqlite_classes:['Office']}],
    observability:{enabled:true,head_sampling_rate:0.02,logs:{enabled:true,invocation_logs:false},traces:{enabled:true,head_sampling_rate:0.01}}}
  writeFileSync(join(out,'wrangler.jsonc'),JSON.stringify(config,null,2)+'\n')
  console.log({bytes:Buffer.byteLength(source),gzip:gzipSync(source).length})
}
