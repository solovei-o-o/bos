// Produce a static, offline-capable scene from the same geometry as the
// workspace. Nothing from the office, API, dashboard or tenant is bundled.
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs'
import {join,relative,resolve,sep} from 'node:path'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'

const app=resolve(import.meta.dirname,'../app')
const load=createRequire(join(app,'package.json'))
export async function sceneBytes(){
  const renderer='components/team/space/'
  const permits=new Set(['stage','layout','office','core','pilot','kit','crew','flight',
    'earned','orbit/emblems','orbit/insignia','artifacts','handling',
    'corridors','workpieces','campus','projection'].map(n=>renderer+n+'.ts'))
  // Shared palette, level thresholds and hull types. No profile or network code.
  permits.add('lib/astra.ts')
  const license=readFileSync(join(app,'node_modules/three/LICENSE'),'utf8').trim()
  assert.ok(license.includes('three.js authors')&&!license.includes('*/'))
  const {metafile,outputFiles}=await load('esbuild').build({
    absWorkingDir:app,entryPoints:[renderer+'stage.ts'],write:false,
    format:'iife',globalName:'bOSScene',target:'es2022',platform:'browser',bundle:true,
    minify:true,legalComments:'inline',metafile:true,banner:{js:'/*!\n'+license+'\n*/'}
  })
  for(const file of Object.keys(metafile.inputs)){
    const local=relative(app,resolve(app,file)).split(sep).join('/')
    assert.ok(permits.has(local)||local.startsWith('node_modules/three/'),'Unexpected scene input '+file)
  }
  assert.equal(outputFiles.length,1)
  assert.equal(Object.values(metafile.outputs)[0].imports.length,0)
  const bytes=outputFiles[0].contents
  assert.ok(bytes.length>50000&&bytes.length<1024*1024)
  return bytes
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const bytes=await sceneBytes()
  const file=join(import.meta.dirname,'public/spatial.js'),tmp=file+'.'+randomUUID()+'.tmp'
  try{
    writeFileSync(tmp,bytes,{flag:'wx'})
    renameSync(tmp,file)
  }finally{rmSync(tmp,{force:true})}
  console.log('Standalone bOS 3D ·',bytes.length,'bytes on demand')
}
