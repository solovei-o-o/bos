import {useEffect,useState,useRef} from 'react'
import {ArrowLeft,Download,FileCode2,ShieldCheck,Sparkles} from 'lucide-react'
import {api} from '../api'
import {surfaceVersion} from '../../lib/surface-release'
import {useDraftGuard} from '../draft-guard'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {showSidecar} from '../../lib/server-seat'
import './development.css'

type Edit={before:string;after:string;line:number}
type Preview={summary:string;parser:string;edits:Edit[]}
type Draft={preview:Preview;outdated:boolean;stamp:string;text:string;created:number}
type File={file:string;path:string;text:string;draft:Draft|null;base:string}
type Review={receipt:string;preview:Preview}
const endpoint='/api/bos/development'
const post=<T,>(value:object)=>api<T>(endpoint,{method:'POST',body:JSON.stringify(value)})
function saveCopy(item:File){
  const saved=item.draft
  if(!saved||saved.outdated)return
  const part=(text:string,prefix:string)=>{
    const end=text.endsWith('\n')
    const lines=(end?text.slice(0,-1):text).split('\n')
    return {count:lines.length,block:lines.map(l=>prefix+l+'\n').join('')+(end?'':'\\ No newline at end of file\n')}
  }
  const a=part(item.text,'-'),b=part(saved.text,'+')
  const content=`diff --git a/${item.path} b/${item.path}\n--- a/${item.path}\n+++ b/${item.path}\n@@ -1,${a.count} +1,${b.count} @@\n${a.block}${b.block}`
  const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}))
  const link=document.createElement('a')
  link.href=url; link.download='bOS-'+item.file+'-'+item.base.slice(0,8)+'.patch'
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)
}

export default function ServerLab({exit,finance=false,workspace=false}:{workspace?:boolean;exit:()=>void;finance?:boolean}){
 const w=words(useI18n().locale)
 const [note,write]=useState(''),[status,mark]=useState<'ready'|'busy'|'failed'|'sent'>('ready')
 const [advanced,expand]=useState(false)
 const request=useRef(''),pending=useRef(false)
 useDraftGuard(!!note.trim()||status==='busy')
 if(!finance&&!workspace)return <Editor exit={exit}/>
 const busy=status==='busy'
 async function share(){
   if(pending.current||!note.trim())return
   pending.current=true
   request.current||=crypto.randomUUID()
   mark('busy')
   try{
     await api('/api/core/comms',{method:'POST',body:JSON.stringify({action:'send',kind:'chat',
       recipientId:'@owner',requestId:request.current,body:workspace?'bOS Workspace\n'+note.trim():'bOS Finance\n'+note.trim()})})
     request.current='';write('');mark('sent')
   }catch{mark('failed')}finally{pending.current=false}
 }
 return <section className="bd-lab bd-finance" data-bos="finance-request">
   <button className="bd-back" type="button" onClick={exit}><ArrowLeft size={15}/>{workspace?'bOS Workspace':'bOS Finance'}</button>
   <form className="bd-request" onSubmit={e=>{e.preventDefault();void share()}}>
     <label htmlFor="bd-note">{workspace?w('Що змінити у bOS?','Что изменить в bOS?','What would you change in bOS?','מה כדאי לשנות ב-bOS?'):w('Що змінити у фінансах?','Что изменить в финансах?','What would you change in Finance?','מה כדאי לשנות בכספים?')}</label>
     <textarea id="bd-note" dir="auto" maxLength={2800} rows={4} disabled={busy} value={note}
       placeholder={w('Наприклад, у звіті потрібен фільтр за валютою','Например, в отчёте нужен фильтр по валюте','For example, filter reports by currency','לדוגמה, סינון דוחות לפי מטבע')}
       onChange={e=>{request.current='';write(e.target.value);mark('ready')}}/>
     <div className="bd-row">
       <button className="ym-btn ym-primary" type="submit" disabled={!note.trim()||busy} data-dev="send-owner">
         {w('Надіслати власнику','Отправить владельцу','Send to owner','שליחה לבעלים')}</button>
       <small>{w('Особистий чат','Личный чат','Private chat','צ׳אט פרטי')}</small>
     </div>
     {status==='sent'&&<p role="status">{w('Пропозицію надіслано. Відповідь прийде в чат.','Предложение отправлено. Ответ придёт в чат.','Sent. Look for a reply in chat.','נשלח. התשובה תגיע בצ׳אט.')}</p>}
     {status==='failed'&&<p role="alert">{w('Не вдалося підтвердити надсилання. Спробуй ще раз.','Отправка не подтверждена. Попробуй ещё раз.','Delivery unconfirmed. Retry.','השליחה לא אושרה. נסו שוב.')}</p>}
   </form>
   <details onToggle={e=>{if(e.currentTarget.open)expand(true)}}>
     <summary>{workspace?w('Правка інтерфейсу','Правка интерфейса','Edit interface','עריכת ממשק'):w('Підготувати правку інтерфейсу','Подготовить правку интерфейса','Edit a Finance view','עריכת ממשק הכספים')}</summary>
     {advanced&&<Editor finance={finance}/>}
   </details>
 </section>
}

function Editor({exit,finance=false}:{exit?:()=>void;finance?:boolean}){
 const w=words(useI18n().locale)
 const [files,list]=useState<Record<string,string>>({})
 const [file,pick]=useState(finance?'reports':'chat'),[current,select]=useState<File>()
 const [text,set]=useState(''),[review,show]=useState<Review>()
 const [issue,error]=useState(''),[busy,wait]=useState(false),[confirm,discard]=useState(false)
 const [tick,load]=useState(0),source=useRef<HTMLTextAreaElement>(null)
 const failed=w('Не вдалося відкрити файл. Оновіть сторінку.','Не удалось открыть файл. Обновите страницу.','File unavailable. Refresh to retry.','הקובץ אינו זמין. רעננו את הדף.')
 useEffect(()=>{
   let live=true
   api<{files:Record<string,string>}>(endpoint).then(v=>{if(live)list(v.files)},()=>{if(live)error(failed)})
   return ()=>{live=false}
 },[failed,tick])
 useEffect(()=>{
   let live=true
   select(undefined);set('');show(undefined);error('');discard(false)
   post<File>({action:'source',file}).then(v=>{if(live)select(v)},()=>{if(live)error(failed)})
   return ()=>{live=false}
 },[file,tick,failed])
 const ask=()=>{
   if(!current)return
   const node=source.current
   const excerpt=node?.value.slice(node.selectionStart,node.selectionEnd)??''
   if(excerpt.length>2300){error(w('Вибери до 2300 символів.','Выбери до 2300 символов.','Select up to 2300 characters.','בחרו עד 2300 תווים.'));return}
   const draft=w('Підготуй зміну й перевірку для файла','Предложи правку и проверку для файла','Propose and check an edit for','הצע שינוי ובדיקה עבור')+' '+current.path+
      '. '+w('Поверни JSON без Markdown. Поле before має збігатися рівно один раз.','Верни JSON без Markdown. Поле before должно совпасть ровно один раз.','Return JSON without Markdown. Match before exactly once.','החזר JSON ללא Markdown. ערך before חייב להתאים פעם אחת בלבד.')+
      '\n{"summary":"…","edits":[{"before":"…","after":"…"}]}\n'+excerpt+'\n'
   showSidecar('dot',draft)
 }
 async function update(action:'review'|'stage'|'discard'){
   if(!current||busy)return
   const args={file,base:current.base,previous:current.draft?.stamp??'',action}
   error('');wait(true)
   try{
     if(action==='discard'){
       await post({...args,confirm:true})
       select({...current,draft:null});discard(false);show(undefined)
     }else{
       const proposal:unknown=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''))
       if(action==='review')show(await post<Review>({...args,proposal}))
       else if(review){
         const result=await post<{draft:Draft}>({...args,proposal,receipt:review.receipt,confirm:true})
         select({...current,draft:result.draft});show(undefined);set('')
       }
     }
   }catch(e){
     const code=(e as {code?:string}).code
     error(code==='stale'?w('Є новіша версія. Прочитай її ще раз.','Есть новая версия. Прочитай её ещё раз.','A newer version exists. Refresh before saving.','קיימת גרסה חדשה. רעננו לפני השמירה.'):
      w('Перевір JSON, синтаксис і унікальність фрагмента before.','Проверь JSON, синтаксис и уникальность фрагмента before.','Check JSON, syntax and that each before matches once.','בדקו את תחביר ה־JSON ואת הייחודיות של before.'))
   }finally{wait(false)}
 }
 const saved=current?.draft
 const preview=review?.preview??saved?.preview
 return <section className="bd-lab bd-server" data-bos="server-development">
   {exit&&<button className="bd-back" type="button" onClick={exit}><ArrowLeft size={15}/>bOS Core</button>}
   {!finance&&<header><h2>{w('Розробка','Разработка','Development','פיתוח')}</h2><bdi>{surfaceVersion} · ChatGPT</bdi></header>}
   <div className="bd-grid">
   <div className="bc-pane">
    <label><FileCode2 size={16}/> {w('Файл релізу','Файл релиза','Release file','קובץ גרסה')}
      <select value={file} disabled={busy} onChange={e=>pick(e.target.value)} dir="ltr">
       {Object.entries(files).map(([id,path])=><option key={id} value={id}>{path}</option>)}
      </select>
    </label>
    {current&&<>
      <textarea className="bd-source" aria-label={current.path} dir="ltr" readOnly ref={source} value={current.text}/>
      <p>{w('Виділи фрагмент і додай опис зміни в Dot. Перед надсиланням переглянь текст.','Выдели фрагмент и опиши изменение в Dot. Проверь текст перед отправкой.','Select a snippet and add your change request in Dot. Review before sending.','בחרו קטע והוסיפו בקשה ב־Dot. בדקו לפני השליחה.')}</p>
      <button data-dev="ask" type="button" className="ym-btn" onClick={ask}><Sparkles size={16}/>Dot</button>
    </>}
   </div>
   <div className="bc-pane">
    <label>{w('Правки від Dot','Изменения от Dot','Changes from Dot','שינויים מ־Dot')}
      <textarea data-dev="proposal" dir="ltr" value={text} maxLength={44000} rows={6} onChange={e=>{set(e.target.value);show(undefined);discard(false)}} disabled={busy}
        placeholder='{"summary":"…","edits":[{"before":"…","after":"…"}]}'/>
    </label>
    <button className="ym-btn" data-dev="review" disabled={!current||!text.trim()||busy} onClick={()=>void update('review')}><ShieldCheck size={15}/>{w('Перевірити','Проверить','Check edits','בדיקת שינויים')}</button>
    {issue&&<p role="alert">{issue} <button onClick={()=>load(tick+1)}>{w('Оновити','Обновить','Reload','רענון')}</button></p>}
    {preview&&<>
      <h3 dir="auto">{preview.summary}</h3>
      {preview.edits.map((e,i)=><div key={i} dir="ltr" data-dev="diff">
       <span>#{e.line} · {preview.parser}</span>
       <pre className="bd-removed">{e.before}</pre><pre className="bd-added">{e.after}</pre>
      </div>)}
      {review?<button className="ym-btn" data-dev="stage" disabled={busy} onClick={()=>void update('stage')}>{saved?w('Замінити мою чернетку','Заменить мой черновик','Replace my draft','החלפת הטיוטה'):w('Зберегти чернетку','Сохранить черновик','Save draft','שמירת טיוטה')}</button>:saved&&current&&<>
       <p>{saved.outdated?w('Базовий файл змінився','Базовый файл изменился','The base file changed','קובץ המקור השתנה'):w('Збережено','Сохранено','Saved','נשמר')} · {new Date(saved.created).toLocaleString()}</p>
       {!saved.outdated?<button className="ym-btn" data-dev="download" onClick={()=>saveCopy(current)}><Download size={15}/>Git patch</button>:<pre dir="ltr">{saved.text}</pre>}
       <button className="ym-btn" disabled={busy} onClick={()=>confirm?void update('discard'):discard(true)}>{confirm?w('Підтвердити видалення','Подтвердить удаление','Confirm deletion','אישור מחיקה'):w('Видалити чернетку','Удалить черновик','Delete draft','מחיקת טיוטה')}</button>
      </>}
    </>}
    <p>{w('Чернетка зберігається окремо. Застосуй Git patch у своїй гілці й перевір перед публікацією.','Черновик сохраняется отдельно. Примени Git patch в своей ветке и проверь перед публикацией.','Drafts are isolated. Apply the Git patch on your branch and test before publishing.','הטיוטה נשמרת בנפרד. יש להחיל את השינוי בענף שלך ולבדוק לפני פרסום.')}</p>
   </div>
   </div>
 </section>
}
