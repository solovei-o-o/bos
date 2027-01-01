import {standalone} from './company-connector.mjs'
import {officeChunks} from './browser-chunks.mjs'
import {createRequire} from 'node:module'
import {assetName,assetDigest} from './runtime/asset-index.mjs'
import {brotliCompressSync,constants} from 'node:zlib'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync,mkdirSync,writeFileSync,cpSync,rmSync,statSync,existsSync} from 'node:fs'
import {join,resolve,relative,extname,basename} from 'node:path'
import assert from 'node:assert/strict'
const base=import.meta.dirname,source=resolve(base,'../app'),out=join(base,'dist')
// esbuild records input paths relative to the process cwd. Keep notices
// reproducible whether the caller starts from the repository or engine.
process.chdir(base)
const require=createRequire(join(source,'package.json'))
const read=f=>readFileSync(f,'utf8')
const file=f=>join(base,'src',f)
const write=(f,txt)=>writeFileSync(join(out,f),txt)
const {build}=require('esbuild')
const options=new Set(process.argv.slice(2))
for(const part of options)assert(['server','web'].includes(part),'Usage: node engine/build.mjs [server] [web]')
if(!options.size)rmSync(out,{recursive:true,force:true})
mkdirSync(join(out,'runtime'),{recursive:true})
for(const item of ['package.json','package-lock.json','runtime','instructions','launch.mjs','agents','docker','verify.mjs','compose.yaml','.dockerignore','DEPLOY-WITH-AGENT.md','README.md']){
  if(existsSync(join(base,item)))cpSync(join(base,item),join(out,item),{recursive:true})
}

// The owner can compose a new office without using the public site.
const {collection}=await import('./package-files.mjs')
const packageDir=join(out,'instructions/Packages')
rmSync(packageDir,{recursive:true,force:true})
for(const [path,data] of Object.entries(collection().files)){
  mkdirSync(join(packageDir,path,'..'),{recursive:true})
  writeFileSync(join(packageDir,path),data)
}

// The browser and each desktop agent use the same permission protocol.
write('agents/frontier-mcp.mjs',standalone())

// The new company's first-run UI is part of the signed server archive.
const setup=await import('../site/install/ui/build.mjs')
const setupDir=join(out,'runtime/x/setup')
rmSync(setupDir,{recursive:true,force:true})
write('runtime/x/setup-assets.json',JSON.stringify(await setup.makeUI(setupDir,'claim')))
const deviceFile=join(out,'runtime/x/compute.mjs')
await build({entryPoints:[join(base,'runtime/x/device.mjs')],platform:'node',bundle:true,format:'esm',
  target:'node24',minify:true,legalComments:'inline',outfile:deviceFile})
const {createHash:hashX}=await import('node:crypto')
write('runtime/x/compute.sha256',hashX('sha256').update(readFileSync(deviceFile)).digest('hex')+'\n')

// The portable source carries only the audited, empty schema.
const sql=read(join(base,'runtime/schema.sql'));
const db=new DatabaseSync(':memory:');
db.exec(sql);
const structure=db.prepare("SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all();
assert.ok(structure.length>=200);
for(const {name,type} of structure)if(type==='table')assert.equal(db.prepare('SELECT count(*) n FROM "' + name + '"').get().n,0,name);
db.close();
const loaderFor=id=>extname(id).slice(1)
const include=id=>id.startsWith(source+'/')&&!id.includes('/node_modules/')&&['ts','tsx','js','json','mjs'].includes(loaderFor(id))
// The web build assembles notices for the entire installation. Bootstrap
// the server inputs on a fresh checkout, even for "build.mjs web".
const serverReady=['runtime/core.mjs','runtime/core.mjs.LEGAL.txt','runtime/desk-views.mjs','runtime/lab/syntax.mjs','runtime/cluster/drivers.mjs']
  .every(item=>existsSync(join(out,item)))&&existsSync(join(base,'node_modules/.server-sources'))
if(!options.size||options.has('server')||!serverReady){
  const result=await build({stdin:{contents:read(file('server.ts')),loader:'ts',resolveDir:source,sourcefile:'entry.ts'},bundle:true,
    platform:'node',target:'node24',format:'esm',legalComments:'external',metafile:true,minify:true,
    outfile:join(out,'runtime/core.mjs'),define:{'import.meta.env.DEV':'false','process.env.NODE_ENV':'"production"'},
    banner:{js:"import {createRequire as mkRequire} from 'node:module';const require=mkRequire(import.meta.url);"},
    plugins:[]})
  const desk=await build({entryPoints:[file('desk.mjs')],nodePaths:[join(source,'node_modules')],bundle:true,format:'esm',target:'node24',platform:'node',
    external:['../runtime/*'],metafile:true,outfile:join(out,'runtime/desk-views.mjs')})
  // Node-only reviewer. Keep compiler runtime out of the browser demo and
  // load it only while reviewing a proposed source change in the local office.
  // Optional Kubernetes clients are a separate server-only chunk. Nothing
  // in the browser or a local company imports either network client.
  const cluster=await build({stdin:{contents:"export {Pool} from 'pg';export {createClient} from '@redis/client'",resolveDir:source,sourcefile:'cluster.js'},
    bundle:true,platform:'node',target:'node24',format:'esm',external:['pg-native'],legalComments:'inline',metafile:true,minify:true,
    outfile:join(out,'runtime/cluster/drivers.mjs'),define:{'process.env.NODE_ENV':'"production"'},
    banner:{js:"import {createRequire as mkRequire} from 'node:module';const require=mkRequire(import.meta.url);"}})
  const parser=await build({stdin:{contents:"export {parse as readSyntax} from '@babel/parser';export {default as cssSyntax} from 'postcss/lib/parse'",resolveDir:source,sourcefile:'syntax.js'},
    bundle:true,platform:'node',target:'node24',format:'esm',legalComments:'external',metafile:true,minify:true,
    outfile:join(out,'runtime/lab/syntax.mjs'),define:{'process.env.NODE_ENV':'"production"'},
    banner:{js:"import {createRequire as mkRequire} from 'node:module';const require=mkRequire(import.meta.url);"}})
  writeFileSync(join(base,'node_modules/.server-sources'),Object.keys({...cluster.metafile.inputs,...result.metafile.inputs,...parser.metafile.inputs,...desk.metafile.inputs}).join('\n'))
  console.log('Server',statSync(join(out,'runtime/core.mjs')).size)
}
if(!options.size||options.has('web')){
  const vite=await import(require.resolve('vite'))
  const react=await import(require.resolve('@vitejs/plugin-react'))
  const modules=new Set(),included=new Set(),routes={}
  const entry=join(source,'__bos-entry.tsx')
  const styles=read(join(source,'styles.ts'))
  const staticDir=join(out,'web')
  await vite.build({root:source,configFile:false,publicDir:join(source,'public'),mode:'production',logLevel:'warn',
    resolve:{alias:{'next/image':join(source,'components/local-image.tsx'),react:join(source,'node_modules/react'),'react-dom':join(source,'node_modules/react-dom')}},
    plugins:[{name:'portable',enforce:'pre',resolveId(id){if(id===entry)return entry},
      load(id){if(id===entry)return styles+'\n'+read(file('client.tsx'))},
      generateBundle(_,bundle){
        // Retain local module weights for startup regression analysis.
        // Keep build paths and private manifests out of the distribution.
        const chunks=Object.values(bundle).filter(c=>c.type==='chunk').map(c=>({
          name:c.fileName,imports:c.imports,dynamic:c.dynamicImports,
          modules:Object.entries(c.modules).map(([id,m])=>[relative(source,id),m.renderedLength])
        }))
        writeFileSync(join(base,'node_modules/.web-chunks.json'),JSON.stringify(chunks))
        // Give the browser only this route's static module graph. Never
        // speculate about a session, a customer credential or a lazy module.
        for(const [route,id] of Object.entries({staff:'leadgen/entry',guest:'service/Guest',tour:'service/Tour',job:'service/Dispatch'})){
          const boot=chunks.find(c=>c.modules.some(([path])=>path==='components/'+id+'.tsx'))
          assert.ok(boot,'Unresolved module '+route)
          const plan=new Set()
          const visit=file=>{
            if(!file||plan.has(file)||file.startsWith('assets/bos-main-'))return
            const c=chunks.find(c=>c.name===file)
            assert.ok(c&&file.startsWith('assets/')&&file.endsWith('.js'))
            // Vite removes CSS-only proxy chunks after collecting their styles.
            if(c.modules.length&&c.modules.every(([id])=>id.endsWith('.css')))return
            plan.add(file)
            for(const dep of c.imports)visit(dep)
          }
          visit(boot.name)
          routes[route]=[...plan].map(p=>'/'+p)
        }
        for(const c of Object.values(bundle))if(c.type==='chunk')
          for(const id of Object.keys(c.modules))if(id.includes('/node_modules/'))included.add(relative(base,id.replace(/^\0/,'')))
      },
      transform(code,id){if(!include(id)||id===entry)return;modules.add(relative(source,id));return null}
    },react.default()],
    build:{outDir:staticDir,copyPublicDir:false,assetsDir:'assets',sourcemap:false,emptyOutDir:true,cssCodeSplit:false,
      rolldownOptions:{input:entry,output:{codeSplitting:{groups:[officeChunks(source)]},entryFileNames:'assets/bos-main-[hash].js',assetFileNames:info=>info.names.some(n=>n.endsWith('.css'))?'app.css':'assets/[name]-[hash][extname]'}}}})
  // The visit, handoff and customer pages never run the office shell.
  // Keep the same shared service rules as staff and the original CSS reset,
  // with none of the administrative panels, global utilities or map styles.
  const sheets=readdirSync(join(source,'components/service')).filter(f=>f.endsWith('.css'))
    .filter(f=>f!=='service.css').sort()
  assert.ok(sheets.includes('guest.css')&&sheets.includes('room.css'))
  const imports=['tailwindcss/preflight.css',...['service.css',...sheets].map(name=>'./components/service/'+name)]
  const guestStyles=await build({
    stdin:{contents:imports.map((id,i)=>'@import "' + id + '"'+(!i?' layer(base)':'')+';').join('\n')+
      '\n:root{background:#0c121d;font-synthesis:none;-webkit-font-smoothing:antialiased}',
      resolveDir:source,loader:'css',sourcefile:'customer-entry.css'},
    bundle:true,platform:'browser',minify:true,legalComments:'inline',metafile:true,
    outfile:join(staticDir,'service.css')
  })
  for(const id of Object.keys(guestStyles.metafile.inputs))if(id.includes('node_modules/'))included.add(id)
  // A clean device has no portal cookie. Include the access form, password,
  // invitation, appearance and key sheet without forcing a cold download of the office.
  const login=['display/display','display/platform-colors','display/appearance-settings',
    'corporate/office','i18n/maintenance-notice','auth/sign-in','team/join','service/start-retry']
  const signInStyles=await build({
    stdin:{contents:'@import "tailwindcss/preflight.css" layer(base);\n@import "./app/globals.css";\n'+
      login.map(sheet=>'@import "./components/'+sheet+'.css";').join('\n'),
      resolveDir:source,loader:'css',sourcefile:'login-entry.css'},
    bundle:true,platform:'browser',minify:true,legalComments:'inline',metafile:true,external:['/ym-auth/*'],
    // Retain the same global base rules. Entry controls don't depend on
    // utility generation, animation presets or the full component library.
    plugins:[{name:'login',setup(b){
      b.onLoad({filter:/\/app\/globals\.css$/},args=>({
        contents:read(args.path).replace(/^@import "(?:tailwindcss|tw-animate-css|\.\.\/vendor\/shadcn-tailwind-4\.13\.0\.css)";\s*$/gm,''),loader:'css'
      }))
    }}],outfile:join(staticDir,'signin.css')
  })
  for(const id of Object.keys(signInStyles.metafile.inputs))if(id.includes('node_modules/'))included.add(id)
  writeFileSync(join(base,'node_modules/.bundled-web'),Array.from(included).sort().join('\n'))
  writeFileSync(join(base,'node_modules/.web-sources'),Array.from(modules).join('\n'))
  for(const item of ['ym-studio','ym-notify','ym-auth','licenses'])cpSync(join(source,'public',item),join(staticDir,item),{recursive:true})
  await import('./notices.mjs')
  const entries=readdirSync(join(staticDir,'assets')).filter(s=>/^bos-main-[\w-]+\.js$/.test(s))
  assert.equal(entries.length,1)
  const jsPath='assets/'+entries[0]
  assert.ok(existsSync(join(staticDir,jsPath))&&existsSync(join(staticDir,'app.css')))
  // Only static application code and stock artwork enter this index.
  // Generate every variant once and check it before serving either form.
  const index=Object.create(null)
  let n=0,total=0
  for(const rel of readdirSync(staticDir,{recursive:true}).sort()){
    const path=join(staticDir,rel)
    if(!statSync(path).isFile())continue
    if(!assetName(rel))throw Error('Unexpected asset name')
    const raw=readFileSync(path)
    const row=index[rel]={id:assetDigest(raw)}
    if(raw.length>1280&&/\.(?:m?js|css|svg|json|txt)$/.test(rel)){
      const compressed=brotliCompressSync(raw,{params:{[constants.BROTLI_PARAM_QUALITY]:7}})
      if(compressed.length<raw.length*.94){
        writeFileSync(path+'.br',compressed)
        row.br=assetDigest(compressed)
        n+=compressed.length;total+=raw.length
      }
    }
  }
  assert.ok(included.size>25)
  for(const paths of Object.values(routes))assert.ok(paths.length&&paths.every(p=>index[p.slice(1)]),'Missing route dependency')
  write('runtime/web.json',JSON.stringify({entry:'/'+jsPath,index,routes})+'\n')
  console.log('Browser',statSync(join(staticDir,jsPath)).size,'Brotli',total,'=>',n,'dependencies',included.size)
}
