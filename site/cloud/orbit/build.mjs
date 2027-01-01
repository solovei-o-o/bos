import {createRequire} from 'node:module'
import {join,resolve,dirname} from 'node:path'
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {tourHTML,tourPath} from './views.mjs'
import {story} from './story.mjs'
const app=resolve(import.meta.dirname,'../../../app')
const {buildSync}=createRequire(join(app,'package.json'))('esbuild')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,12)
export function makeTour(root,video){
 const path='/cloud/orbit/'
 function publish(file,bytes){
   const dest=join(root,file)
   mkdirSync(dirname(dest),{recursive:true})
   write(dest,bytes)
   return file
 }
 const result=buildSync({
   absWorkingDir:import.meta.dirname,entryPoints:['tour.ts'],target:'es2022',write:false,platform:'browser',format:'iife',
   minify:true,bundle:true,metafile:true,legalComments:'inline',nodePaths:[join(app,'node_modules')]
 })
 const out=result.outputFiles[0].contents
 // Only the renderer and synthetic camera cues belong in this distribution.
 assert(out.length<1050000)
 for(const input of Object.keys(result.metafile.inputs)){
   assert(!/(engine\/|server-seat|CloudSpace|company-store|local-storage|\/plugins\/)/i.test(input),input)
 }
 assert.doesNotMatch(Buffer.from(out).toString('utf8'),/\/api\/bos|#bos-live=|moneystation|\.yudmedia\./i)
 const sheet=read(join(import.meta.dirname,'tour.css'))
 const license=read(join(app,'node_modules/three/LICENSE'),'utf8')
 const licensed=Buffer.concat([Buffer.from('/*! '+license.replaceAll('*/','* /')+' */\n'),out])
 if(root===undefined)return {engine:licensed.toString('utf8'),styles:sheet.toString('utf8')}
 const js=publish(path+'scene-'+hash(licensed)+'.js',licensed)
 const css=publish(path+'scene-'+hash(sheet)+'.css',sheet)
 for(const lang of Object.keys(story)){
   const s=story[lang]
   assert.equal(s.chapters.length,9)
   assert.equal(s.rooms.length,7)
   publish(tourPath(lang)+'index.html',tourHTML(lang,js,css,video))
 }
 return {js,css}
}
