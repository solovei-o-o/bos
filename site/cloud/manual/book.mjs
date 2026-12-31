// The same source catalog powers the online guide and a standalone,
// searchable reference. Nothing in this file reads a configured workspace.
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {readFileSync as file} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {posix} from 'node:path'
import {inlineCspHash} from '../../../tools/file-digest.mjs'
import {escape,markdown} from '../../guide/library.mjs'

const read=name=>file(new URL(name,import.meta.url),'utf8')
const {buildSync}=createRequire(new URL('../../../app/package.json',import.meta.url))('esbuild')
const strings={
 uk:['Довідник офлайн','Пошук за запитанням','Мова меню','Нічого не знайдено','Очистити запит','Результати','Розділи','До пошуку','Мова статті'],
 en:['Offline guide','Ask a question','Menu language','No matching sections','Clear query','Results','Contents','Back to search','Article language'],
 ru:['Справочник офлайн','Поиск по вопросу','Язык меню','Ничего не найдено','Очистить запрос','Результаты','Разделы','К поиску','Язык статьи'],
 he:['מדריך לא מקוון','חיפוש לפי שאלה','שפת התפריט','לא נמצאו תוצאות','ניקוי החיפוש','תוצאות','תוכן עניינים','חזרה לחיפוש','שפת המאמר']
}
export const offlineLabel=lang=>strings[lang][0]

// A single .md download no longer lives next to the source directory.
// Reference articles on the public guide. Keep system paths as plain text.
export function forGuide(id,raw){
  if(id!=='care')return raw
  const titleEnd=raw.indexOf('\n')
  return raw.slice(0,titleEnd)+'\n\n**Офіси 10.1.0 з майстра Ubuntu 24.04.** Перед переходом на 10.4.0 один раз [оновіть утиліту на сервері](https://b10s.click/install/x/#update/uk). Цей крок зберігає копію утиліти й залишає офіс доступним. Якщо файл змінений вручну, перевірте зміни з адміністратором. Перемикайте версію офісу окремо після перевірки резервної копії.'+raw.slice(titleEnd)
}

export function forDownload(source,raw,catalog,base){
  let fenced=false
  const files=new Map(catalog.map(([id,path])=>[path,id]))
  return raw.split('\n').map(line=>{
    if(line.trimStart().startsWith('```'))fenced=!fenced
    if(fenced)return line
    return line.replace(/`[^`\n]*`|\[([^\]\n]+)\]\(([^)\s]+)\)/g,(all,label,url)=>{
      if(!url||url.startsWith('#')||url.startsWith('https://'))return all
      const target=posix.normalize(posix.join(posix.dirname(source),url.split('#')[0]))
      const id=files.get(target)
      if(id)return '['+label+']('+base+'/guide/'+id+'/)'
      // In an installed kit START.html is next to the launcher. There is
      // deliberately no unsigned copy of the wizard on a public origin.
      if(target==='engine/START.html')return '`START.html`'
      assert.match(target,/^(?:app|macOS|engine|tools)\/[\w./-]+$/)
      assert(!target.includes('..'))
      read('../../../'+target)
      return label+' (`'+target+'`)'
    })
  }).join('\n')
}

export function buildBook(version,catalog,{company=false}={}){
 // A new company's reference should open with its own local instructions.
 // The product template retains its original policy and project roadmap.
 if(company)catalog=catalog.filter(([id])=>!['principles','openai'].includes(id))
 const article=([id,path,lang,title])=>{
   const raw=forGuide(id,read('../../../'+path))
   const body=['license','notice'].includes(id)?'<h1>'+escape(title)+'</h1><pre dir="ltr">'+escape(raw)+'</pre>'
     :markdown(path,raw,'#',catalog)
   const pathLink='#'+id+'/'
   assert(body.includes('<h1>'),id+' has no title')
   return '<article class="article" id="'+id+'/" data-key="'+id+'" data-title="'+escape(title)+
    '" lang="'+lang+'" dir="ltr" tabindex="-1"><div class="by"><a href="'+pathLink+'">'+escape(title)+
    '</a><span>'+lang.toUpperCase()+'</span></div>'+body+'</article>'
 }
 const links=catalog.map(([id,,locale,title])=>'<a href="#'+id+'/"><bdi lang="'+locale+'">'+escape(title)+
   '</bdi><small>'+locale.toUpperCase()+'</small></a>').join('')
 const pages=catalog.map(article).join('\n')
 const style=read('../../guide/guide.css')+'\n'+read('book.css')
 const js=buildSync({entryPoints:[fileURLToPath(new URL('find.js',import.meta.url))],
   bundle:true,write:false,platform:'browser',format:'iife',target:'es2022',minify:true,charset:'utf8',
   legalComments:'none',define:{BOOK_WORDS:JSON.stringify(strings)}}).outputFiles[0].text
 assert(!/<\/script/i.test(js)&&!/<\/style/i.test(style))
 const csp=["default-src 'none'","connect-src 'none'","object-src 'none'","base-uri 'none'","form-action 'none'",
   'style-src '+inlineCspHash(style),'script-src '+inlineCspHash(js)].join('; ')
 const html=`<!doctype html>
<html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">
<title>bOS ${version} · ${offlineLabel('uk')}</title><style>${style}</style></head>
<body class="doc">
<aside id="manual">
 <div class="mark"><a href="#workspace/" aria-label="bOS ${version}" dir="ltr"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10"/></svg>bOS <small>${version}</small></a>
   <select id="lang" aria-label="Мова меню"><option value="uk">УКР</option><option value="en">EN</option><option value="ru">РУС</option><option value="he">עב</option></select></div>
 <div class="finder" hidden>
   <label for="q">${offlineLabel('uk')}</label>
   <div><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 6 6"/></svg>
    <input id="q" dir="auto" maxlength="128" type="text" autocomplete="off" spellcheck="false" aria-controls="index" aria-keyshortcuts="Control+k Meta+k">
    <kbd dir="ltr" id="hotkey" aria-hidden="true"></kbd><button id="empty" type="button" hidden>×</button></div>
   <span id="summary" role="status"></span>
 </div>
 <nav id="index">${links}</nav>
</aside>
<main>${pages}<a id="back" href="#manual">${strings.uk[7]} ↑</a></main>
<script>${js}</script></body></html>`
 return html
}
