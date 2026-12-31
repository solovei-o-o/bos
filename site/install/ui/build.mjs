import {createRequire} from 'node:module'
import {join,resolve} from 'node:path'
import {mkdirSync,renameSync,writeFileSync,readFileSync,copyFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
const here=import.meta.dirname
const site=resolve(here,'../..'),app=resolve(site,'../app'),modules=join(app,'node_modules')
const {build}=createRequire(join(app,'package.json'))('esbuild')
const get=file=>readFileSync(file,'utf8').trim()
const digest=file=>'sha384-'+createHash('sha384').update(readFileSync(file)).digest('base64')
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',
  woff2:'font/woff2',txt:'text/plain; charset=utf-8',svg:'image/svg+xml',webp:'image/webp'}
export async function makeUI(dest,page,release,packages=[],source=null){
  assert.ok(page==='claim'||page==='public'&&/^[a-f0-9]{64}$/.test(release))
  mkdirSync(dest,{recursive:true})
  const js=join(dest,'main.js')
  const css=join(dest,'x.css')
  const legal=['react','react-dom','scheduler','lucide-react'].map(p=>p+'\n'+get(join(modules,p,'LICENSE'))).join('\n\n')
  writeFileSync(join(dest,'notices.txt'),legal+'\n')
  await build({entryPoints:[join(here,page+'.jsx')],bundle:true,jsx:'automatic',platform:'browser',minify:true,charset:'utf8',
    define:{'process.env.NODE_ENV':'"production"',BOS_STARTERS:JSON.stringify(packages),BOS_TEMPLATE:JSON.stringify(page==='public'?source:null),BOS_INSTALL_DIGEST:JSON.stringify(release??'')},legalComments:'inline',outfile:js,
    nodePaths:[modules],target:['es2022','safari17']})
  for(const name of readdirSync(join(site,'launch/assets')).filter(n=>/^(manrope|heebo).+\.(woff2|txt)$/.test(n)))
    copyFileSync(join(site,'launch/assets',name),join(dest,name))
  copyFileSync(join(site,'public/logo.svg'),join(dest,'logo.svg'))
  copyFileSync(join(site,'install/public/office-x.webp'),join(dest,'office-x.webp'))
  if(page==='public')writeFileSync(css,get(join(here,'x.css'))+'\n'+get(join(here,'cost.css'))+'\n'+get(join(here,'maintenance.css'))+'\n')
  else copyFileSync(join(here,'x.css'),css)
  writeFileSync(css,get(css)+'\n'+get(join(app,'components/team/store/picker.css'))+'\n')
  // A tab can receive HTML from one edge and fetch JS on a different one.
  // Never reuse a public script URL with a different integrity attribute.
  const uiFile=file=>{
    if(page!=='public')return file
    const src=join(dest,file)
    const fingerprint=createHash('sha256').update(readFileSync(src)).digest('hex')
    const name='ui-'+fingerprint+'.'+file.split('.').pop()
    renameSync(src,join(dest,name))
    return name
  }
  const styles=uiFile('x.css'),program=uiFile('main.js')
  const html='<!doctype html><html lang="uk"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0a0c15">'+
    '<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">'+
    '<title>bOS X · '+(page==='claim'?'Доступ власника':'Свій офіс з ШІ')+'</title>'+
    '<link rel="icon" href="./logo.svg"><link rel="stylesheet" href="./'+styles+'" integrity="'+digest(join(dest,styles))+'">'+
    '<link rel="preload" href="./office-x.webp" as="image"><link rel="preload" href="./manrope-cyrillic-wght-normal.woff2" as="font" type="font/woff2" crossorigin>'+
    '<script src="./'+program+'" defer integrity="'+digest(join(dest,program))+'"></script></head><body><div id="root"></div><noscript>Увімкніть JavaScript для встановлення bOS X.</noscript></body></html>'
  writeFileSync(join(dest,'index.html'),html)
  const files={}
  for(const f of readdirSync(dest)){
    if(f==='bin'&&page==='public')continue
    const type=mime[f.split('.').pop()]
    if(!type)throw Error('Unexpected public file '+f)
    files[f]={type,immutable:page==='public'&&(f===styles||f===program)}
  }
  return files
}
if(import.meta.main)await makeUI(resolve(process.argv[2]),process.argv[3]||'public',process.argv[4])
