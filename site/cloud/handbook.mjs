// The cloud guide uses the same article renderer as the Mac handbook.
// Never patch a file under /download. Old installers verify that catalog.
import {strict as assert} from 'node:assert'
import {existsSync,readFileSync as file} from 'node:fs'
import {posix,join} from 'node:path'
import {cover,layout} from '../guide/build.mjs'
import {docs,markdown} from '../guide/library.mjs'
import {labels} from '../guide/strings.mjs'
import {kitCopy,version} from './kits.mjs'
import {messages} from './messages.mjs'
import {buildBook,forDownload,offlineLabel,forGuide} from './manual/book.mjs'

const first=[
  ['workspace','engine/instructions/desktop.md','uk','Перший день у вебофісі'],
  ['x','engine/instructions/x.md','uk','bOS X · Установка з сайту, BitLaunch, Vast.ai і Qwen'],
  ['packages','engine/instructions/packages.md','uk','Модулі, застосунки й конектори · Інсталяція'],
  ['care','engine/instructions/care.md','uk','Резервні копії, сповіщення та оновлення'],
  ['local','engine/instructions/local-company.md','uk','Встановлення в мережі компанії'],
  ['offline','engine/instructions/portable.md','uk','Переносний комплект без інтернету'],
  ['orbit','docs/ORBIT.md','uk','Orbit · Кімнати, треди й дашборди'],
  ['agents','docs/AGENT-DEVELOPMENT.md','en','Codex, OpenClaw, Hermes Agent & Qwen Code'],
  ['review','docs/PRODUCT-REVIEW-X.md','uk','Що нового у bOS X · 10.3.1'],
  ['review-84','docs/PRODUCT-REVIEW-8.4.md','uk','Архів · Перевірки 8.4.1'],
  ['companion','docs/codex-companion.md','uk','Бічна панель Codex'],
  ['chatgpt','docs/chatgpt-workspace.md','uk','ChatGPT Workspace']
]
const current=new Set(['about','development','agent','server','managed','infinity','installation','principles','openai'])
const articles=[...first,...docs.filter(([id])=>current.has(id))]
export const catalog=[...articles,...docs.filter(([id])=>!current.has(id))]
const base='https://b10s.click'
const names={
 uk:['Розширити bOS','Завантаж код або доручи локальному агенту підготувати окрему копію.','Звір хеш вихідного коду окремо від підпису сервера й адаптерів.','Що потрібно для входу, розгортання і розробки. Мову документа вказано біля назви.'],
 en:['Extend bOS','Download the code or ask a local agent to prepare a separate copy.','Verify the source checksum separately from the server and adapter signature.','Access, setup and development. Each document lists its language.'],
 ru:['Расширить bOS','Скачай код или попроси локального агента подготовить отдельную копию.','Сверяй хеш исходного кода отдельно от подписи сервера и адаптеров.','Вход, установка и разработка. Язык документа указан рядом с названием.'],
 he:['הרחבת bOS','אפשר להוריד את הקוד או לבקש מסוכן מקומי להכין עותק נפרד.','יש לאמת את גיבוב המקור בנפרד מהחתימה של השרת והמתאמים.','גישה, התקנה ופיתוח. שפת המסמך מצוינת לצד שמו.']
}
export const guideSlugs=first.map(d=>d[0])
export function setupPrompt(lang,{file,hash}){
  assert.equal(file,'bOS-'+version+'.bundle')
  const cmd='git -c core.hooksPath=/dev/null clone --branch main ./'+file+' bOS'
  return {cmd,value:messages[lang][30]+'\n\n'+base+'/cloud/files/'+file+'\nSHA-256 '+hash+'\n'+cmd}
}
export function publishGuides(pub,languages,langPath,write,pin,source){
  const edited=new Set(),created=new Set()
  const books=new Map()
  const guideFile='/cloud/files/bOS-'+version+'-guide.html'
  write(join(pub,guideFile),buildBook(version,catalog))
  const download=lang=>'<a class="more" data-handbook href="'+guideFile+'" download>'+offlineLabel(lang)+' ↓</a>'
  for(const [id,path] of articles){
    const raw=forGuide(id,file(new URL('../../'+path,import.meta.url),'utf8'))
    // Preserve all established download paths. A downloaded article may
    // be on its own. Local full-text navigation lives in the HTML book.
    const dest='/cloud/files/'+(id==='principles'||id==='openai'?posix.basename(path):'manual/'+path)
    books.set(id,{raw,dest})
    write(join(pub,dest),forDownload(path,raw,catalog,base))
  }
  for(const [,path] of docs){
    if(!path.startsWith('engine/instructions/'))continue
    const raw=file(new URL('../../'+path,import.meta.url))
    assert(raw.equals(file(join(pub,'download/handbook',path))))
    write(join(pub,'cloud/files/manual',path),forDownload(path,raw.toString(),catalog,base))
  }
  for(const lang of languages){
    const guide=langPath(lang)+'guide/',t=labels[lang],k=kitCopy[lang]
    const [local,checkout,sha,intro]=names[lang]
    const release={version,handbook:download(lang),request:setupPrompt(lang,source).value,catalog,
      labels:{tag:'bOS Web · '+version,local,checkout,sha,intro,live:k.intro}}
    function article(id,body){
      const rel=guide.slice(1)+(id?id+'/':'')+'index.html'
      const path=join(pub,rel)
      if(existsSync(path))edited.add(rel)
      else{assert(guideSlugs.includes(id));created.add(rel)}
      write(path,body)
    }
    article('',cover(lang,base,pin,source.file,source.hash,release))
    for(const [id,path,locale,title] of articles){
      const {raw,dest}=books.get(id)
      const content=markdown(path,raw,guide,catalog)
      article(id,layout(lang,id+'/',title,base,
        '<article class="article"><div class="group"><a href="'+guide+'#library">'+t.back+'</a>'+
        '<a href="'+dest+'" download>'+t.text+' ↓</a>'+download(lang)+'</div>'+
        '<div class="source" dir="ltr" lang="'+locale+'">'+content+'</div></article>',release))
    }
  }
  assert.equal(edited.size,(current.size+1)*languages.length)
  assert.equal(created.size,guideSlugs.length*languages.length)
  return {edited,created}
}
