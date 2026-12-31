// The website and a portable First-Day.html use the same synthetic scene.
// The portable file has no bootstrap request, guest identity or company credentials.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inlineCspHash} from '../../../tools/file-digest.mjs'
import {join,resolve,dirname} from 'node:path'
import {readFileSync as bytes,writeFileSync as put,mkdirSync as mkdir} from 'node:fs'
import {deskAddress} from '../../../app/lib/workspace-entry.mjs'
import {makeTour} from '../orbit/build.mjs'
import {sceneMarkup,tourPath} from '../orbit/views.mjs'

const read=name=>bytes(join(import.meta.dirname,name),'utf8')
const words=JSON.parse(read('first.json'))
const languages=Object.keys(words)
const short=content=>createHash('sha256').update(content).digest('hex').slice(0,12)
const tag=value=>JSON.stringify(value).replaceAll('<','\\u003c')
const script='(()=>{const lessons='+tag(words)+';\n'+read('coach.js')+'\n})()'
const sheet=read('course.css')
const menu='<aside id="learn"><div class="bound"><div class="wordmark" id="learn-brand"></div>'+
  '<select id="lang-choice" aria-label="Language"><option lang="uk" value="uk">УКР</option><option lang="en" value="en">EN</option>'+
  '<option lang="ru" value="ru">РУС</option><option lang="he" value="he">עברית</option></select>'+
  '<button type="button" id="hide" aria-label="Close"></button></div><div id="train" aria-live="polite"></div>'+
  '<div id="side-note" class="foot"></div></aside><button id="peek" type="button" hidden></button>'
const meta='<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<meta name="referrer" content="no-referrer"><meta name="color-scheme" content="dark">'
const fallback='<noscript>Для вправи потрібен JavaScript. Enable JavaScript to start the exercise.</noscript>'

export function entry(lang){
 assert(languages.includes(lang))
 return {name:words[lang].name,path:tourPath(lang).replace('orbit/','first-day/')}
}

export function publishCourse(root,scene){
 function publish(path,data){
   const file=join(root,path)
   mkdir(dirname(file),{recursive:true})
   put(file,data,{flag:'wx'})
   return path
 }
 const css=publish('/cloud/first-day/coach-'+short(sheet)+'.css',sheet)
 const js=publish('/cloud/first-day/coach-'+short(script)+'.js',script)
 for(const lang of languages){
   const {name,path}=entry(lang)
   const doc='<!doctype html><html lang="'+lang+'" dir="'+(lang==='he'?'rtl':'ltr')+'"><head>'+meta+
     '<title>bOS · '+name+'</title><link rel="icon" href="/logo.svg">'+
     '<link rel="stylesheet" href="'+scene.css+'"><link rel="stylesheet" href="'+css+'">'+
     '<script defer src="'+scene.js+'"></script><script defer src="'+js+'"></script></head>'+
     '<body>'+menu+sceneMarkup(lang)+fallback+'</body></html>\n'
   publish(path+'index.html',doc)
 }
}

// Accept a single explicit HTTPS origin at build time. Never use a query or a
// fragment to select a login destination. A neutral exercise has no login link.
export function officeEntry(origin){
 if(origin===undefined)return ''
 assert.equal(typeof origin,'string')
 const url=new URL(origin)
 assert(url.protocol==='https:'&&[url.origin,url.origin+'/'].includes(origin)&&
   /^[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?$/.test(url.host),'Expected a canonical HTTPS origin without a path, account or parameters')
 return url.origin+deskAddress
}

export function lessonFile(office){
 const link=officeEntry(office)
 const {engine,styles}=makeTour()
 const media=Object.fromEntries(languages.map(lang=>[lang,sceneMarkup(lang)]))
 const boot='(()=>{\nconst lang='+tag(languages)+'.includes(location.hash.slice(1))?location.hash.slice(1):"uk";'+
   'document.documentElement.lang=lang;document.documentElement.dir=lang==="he"?"rtl":"ltr";'+
   'document.title="bOS · "+'+tag(Object.fromEntries(languages.map(l=>[l,entry(l).name])))+'[lang];'+
   'document.querySelector("template").insertAdjacentHTML("beforebegin",'+tag(media)+'[lang]);\n})()'
 const js=[boot,engine,script]
 for(const code of js)assert.doesNotMatch(code,/<\/script/i)
 const css=styles+'\n'+sheet
 assert.doesNotMatch(css,/<\/style|@import|url\(/i)
 const policy="default-src 'none'; script-src "+js.map(inlineCspHash).join(' ')+
   "; style-src "+inlineCspHash(css)+"; img-src data:; connect-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
 const header=meta+'<meta http-equiv="Content-Security-Policy" content="'+policy+'">'+
   '<title>bOS · Orbit</title><style>'+css+'</style>'
 return '<!doctype html><html lang="uk"'+(link?' data-office="'+link.replaceAll('&','&amp;')+'"':'')+'><head>'+header+'</head>'+
  '<body>'+menu+'<template></template>'+fallback+js.map(code=>'<script>'+code+'</script>').join('')+'</body></html>\n'
}

if(process.argv[1]&&resolve(process.argv[1])===import.meta.filename){
 const [file,origin,...extra]=process.argv.slice(2)
 assert(file?.toLowerCase().endsWith('.html')&&!extra.length,'node site/cloud/first-day/build.mjs First-Day.html [https://office.example.org]')
 const result=lessonFile(origin)
 put(file,result,{flag:'wx',mode:0o600})
 console.log(createHash('sha256').update(result).digest('hex'),file)
}
