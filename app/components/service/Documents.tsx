import {useCallback,useEffect,useRef,useState,type PointerEvent} from 'react'
import {Check,ChevronLeft,ChevronRight,Download,FilePlus2,FileSignature,FileText,LockKeyhole,Paperclip,PenLine,Printer,RotateCcw,ShieldCheck,Upload} from 'lucide-react'
import {inDemo,Back,Copy,errorMessage,Loading,Notice,usePolling,useTerms} from './common'
import type {DeskProps,DocumentInfo,Draft,Reference,Send,Stroke,Version} from './types'
import {Templates} from './Templates'
import {flatten} from './flatten'
import './documents.css'

function saveBlob(data:Blob,name:string){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(data);a.download=name
  document.body.appendChild(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
type DocProps=DeskProps&{selected?:string;select:(id?:string)=>void}
export default function Documents(p:DocProps){
  const {w,c,title,docs,date}=useTerms()
  const {d,selected,select}=p
  const [edit,editor]=useState(false),[upload,pick]=useState(false),[file,view]=useState<Reference>()
  const team=d.self.side==='staff'
  if(file)return <div className="bs-block"><Back go={()=>view(undefined)}/><Pages file={file} send={p.send}/></div>
  if(selected)return <RecordView key={selected} {...p} id={selected}/>
  if(upload)return <UploadView {...p} close={()=>pick(false)}/>
  if(edit&&team)return <Editor {...p} close={()=>editor(false)}/>
  return <div className="bs-block">
    <div className="bs-between"><h3>{title.documents}</h3>
      <div className="bs-row">{!inDemo&&<button type="button" data-bs="upload" onClick={()=>pick(true)} disabled={d.case.disabled}><Upload size={15}/>{w('Додати файл','Добавить файл','Upload','הוספת קובץ')}</button>}
        {team&&<button type="button" data-bs="edit-doc" onClick={()=>editor(true)} disabled={d.case.disabled} className="bs-primary"><FilePlus2 size={15}/>{d.draft?w('Моя чернетка','Мой черновик','My draft','הטיוטה שלי'):w('Створити','Создать','New document','מסמך חדש')}</button>}
      </div>
    </div>
    <p className="bs-hint">{w('Видно обом сторонам. Кожна видана версія зберігається окремо.','Доступно обеим сторонам. Каждая выданная версия сохранена отдельно.','Both sides can see these items. Every issued version is kept separately.','הפריטים גלויים לשני הצדדים. כל גרסה שהונפקה נשמרת בנפרד.')}</p>
    {d.documents.map(doc=><button type="button" className="bs-line-item bs-record-card" key={doc.id} data-bs="open-doc" onClick={()=>select(doc.id)}>
      <FileSignature size={19}/><span className="bs-compact"><bdi>{doc.title}</bdi><small>v{doc.revision} · {date(doc.issued)}</small></span>
      <span className="bs-badge">{docs[doc.status]}</span></button>)}
    {d.files.length>0&&<span className="bs-eyebrow">{w('Спільні файли','Общие файлы','Shared files','קבצים משותפים')}</span>}
    {d.files.map(f=><button type="button" key={f.id} className="bs-line-item bs-record-card" data-bs="open-file" onClick={()=>view(f)}>
      <FileText size={17}/><span className="bs-compact"><bdi>{f.title}</bdi><small>{f.label} · {date(f.created)} · {f.pages} PNG</small></span>
      <ChevronRight size={16} className="bs-flip"/></button>)}
    {!d.files.length&&!d.documents.length&&<div className="bs-inset bs-block"><Paperclip size={20} className="bs-accent"/>
      <b>{w('Поки що тут немає документів','Пока нет документов','No documents shared yet','טרם שותפו מסמכים')}</b>
      <small>{w('Можна додати скан або PDF. Перед надсиланням переглянь кожну сторінку.','Загрузи скан или PDF. Перед отправкой проверь каждую страницу.','Add a scan or PDF. Review the pages before you share.','אפשר להוסיף סריקה או קובץ PDF. יש לבדוק את העמודים לפני השיתוף.')}</small>
    </div>}
    {d.seal&&<details><summary>{w('Відбиток ключа компанії','Отпечаток ключа компании','Company key fingerprint','טביעת המפתח של החברה')}</summary><Copy value={d.seal}/></details>}
  </div>
}

export function Pages({file,send,seen}:{file:Reference;send:Send;seen?:()=>void}){
  const {w,c}=useTerms(),[index,go]=useState(1)
  const read=useCallback((signal:AbortSignal)=>send<{page:string}>('page',{id:file.id,page:index},signal),[file.id,index,send])
  const {data,error,refresh}=usePolling(read,0)
  const [shown,pages]=useState(new Set<number>())
  return <div className="bs-block bs-inset">
    <div className="bs-between"><bdi>{file.title}</bdi>
      <div className="bs-row">
        <button className="bs-icon" type="button" aria-label={c.back} disabled={index===1} onClick={()=>go(i=>i-1)}><ChevronLeft size={16}/></button>
        <small>{index} / {file.pages}</small>
        <button className="bs-icon" type="button" aria-label={c.next} disabled={index===file.pages} onClick={()=>go(i=>i+1)}><ChevronRight size={16}/></button>
        <button className="bs-icon" type="button" aria-label={w('Зберегти PNG','Сохранить PNG','Save PNG','שמירת PNG')} disabled={!data} onClick={()=>{
          if(data)saveBlob(new Blob([Uint8Array.from(atob(data.page),v=>v.charCodeAt(0))],{type:'image/png'}),'page-'+index+'.png')
        }}><Download size={16}/></button>
      </div>
    </div>
    {error?<Notice message={errorMessage(w,error)} retry={refresh}/>:!data?<Loading/>:
      <img key={index} className="bs-scan" data-bs="page" alt={file.title+' · '+index} src={'data:image/png;base64,'+data.page}
        onLoad={()=>{const visited=new Set(shown).add(index);pages(visited);if(visited.size===file.pages)seen?.()}}/>}
    <small dir="ltr">SHA-256 · {file.hash}</small>
  </div>
}
export function UploadView({close,run,loading}:Pick<DeskProps,'run'|'loading'>&{close:(id?:string)=>void}){
  const {w,c}=useTerms()
  const [error,fail]=useState(''),[pages,show]=useState<string[]>(),[title,set]=useState(''),[busy,wait]=useState(false)
  const [consent,allow]=useState(false)
  const prepare=async(file?:File)=>{
    if(!file||busy)return
    fail('');allow(false);wait(true);show(undefined)
    try{
      const images=await flatten(file)
      set(file.name.replace(/\.(jpe?g|png|pdf)$/i,'').slice(0,115))
      show(images)
    }catch{
      fail(w('Не вдалося підготувати файл. Перевір формат і розмір. Для захищеного PDF додай знімки потрібних сторінок.','Не удалось открыть файл. Проверь размер и формат. Для защищённого PDF добавь снимки страниц.','Cannot render this file. Check format and size, or select images of the pages you need.','לא ניתן להציג את הקובץ. יש לבדוק את הגודל והסוג או לבחור תמונות של הדפים הדרושים.'))
    }finally{wait(false)}
  }
  return <form className="bs-block" onSubmit={async e=>{
    e.preventDefault()
    if(!pages||!consent)return
    const record=await run<{id:string}>('upload',{title:title.trim(),pages,share:true})
    if(record)close(record.id)
  }}>
    <Back go={()=>close()}/><h3>{w('Поділитися документом','Поделиться документом','Share a document','שיתוף מסמך')}</h3>
    <p className="bs-hint">{w('PDF, JPG або PNG до 10 МБ, до 12 сторінок. У чат підуть лише видимі зображення сторінок. Перевір текст і приховай зайві особисті дані.','PDF, JPG или PNG до 10 МБ, до 12 страниц. В чат попадут только видимые изображения. Проверь текст и убери лишние личные данные.','PDF, JPG or PNG up to 10 MB and 12 pages. Only page images will be shared. Check the text and remove unnecessary personal details.','קובצי PDF, JPG או PNG עד 10 מ״ב ו־12 עמודים. רק תמונות העמודים יוצגו. יש לבדוק את הטקסט ולהסיר פרטים מיותרים.')}</p>
    <input type="file" data-bs="file-input" accept=".pdf,.png,.jpg,.jpeg,image/png,image/jpeg,application/pdf" disabled={busy||loading} onChange={e=>void prepare(e.target.files?.[0])}/>
    {busy&&<Loading/>}<Notice message={error}/>
    {pages&&<>
      <label>{c.title}<input value={title} maxLength={115} onChange={e=>set(e.target.value)} required/></label>
      <div className="bs-previews bs-scroll">{pages.map((src,i)=><img className="bs-scan" key={i} alt={title+' · '+(i+1)} src={'data:image/png;base64,'+src}/>)}</div>
      <label className="bs-tick"><input type="checkbox" data-bs="file-consent" checked={consent} onChange={e=>allow(e.target.checked)}/>{w('Перевірено. Можна показати обом сторонам.','Проверено. Можно показать обеим сторонам.','I reviewed the preview. Share it with both sides.','בדקתי את התצוגה. אפשר לשתף עם שני הצדדים.')}</label>
      <button className="bs-primary" data-bs="file-send" disabled={loading||!consent||!title.trim()} type="submit">{c.send}</button>
    </>}
  </form>
}
function Editor(p:DocProps&{close:()=>void}){
  const {w,c}=useTerms(),{d,close,run,loading}=p
  const [library,templates]=useState(false)
  const start=d.draft
  const [form,set]=useState(()=>({title:start?.title||d.case.title,body:start?.body||[d.brand.company,d.case.name,'',d.case.title,'',
    w('Погоджений результат','Согласованный результат','Agreed result','תוצאה מוסכמת'),'',w('Термін виконання','Срок выполнения','Delivery date','מועד הביצוע')].join('\n'),file:start?.file||null}))
  const [revision,version]=useState(start?.revision??0),[review,preview]=useState(false)
  const pending=d.documents.find(v=>v.status==='pending')
  const current=d.draft
  const stale=(current?.revision??0)!==revision
  const issue=async()=>{
    if(!current||stale)return
    const created=await run<{id:string}>('issue',{revision,preview:current.preview,replace:pending?.id??null,confirm:true})
    if(created){close();p.select(created.id)}
  }
  if(library)return <Templates {...p} back={()=>templates(false)}
    apply={doc=>{set({...doc,file:null});templates(false)}}/>
  return <div className="bs-block">
    <Back go={()=>review?preview(false):close()}/>
    <span className="bs-eyebrow"><LockKeyhole size={13}/> {c.private}</span>
    {stale&&<Notice message={w('Чернетка змінилася. Відкрий її повторно.','Черновик изменился. Открой ещё раз.','The draft changed. Reopen it.','הטיוטה השתנתה. יש לפתוח מחדש.')}/>}
    {review&&current?<div className="bs-block">
      <div className="bs-inset bs-block">
        <small>{d.brand.company} · {d.case.name}</small>
        <h3 dir="auto">{current.title}</h3><p className="bs-pre" dir="auto">{current.body}</p>
        {current.file&&d.files.find(f=>f.id===current.file)&&<Pages file={d.files.find(f=>f.id===current.file)!} send={p.send}/>}
      </div>
      {pending&&<p className="bs-warn">{w('Попередня непідписана версія стане недійсною','Предыдущая версия утратит силу','This will supersede the pending version','פעולה זו תחליף את הגרסה הממתינה')} · v{pending.revision}</p>}
      <button type="button" data-bs="issue" className="bs-primary" disabled={stale||loading} onClick={()=>void issue()}><FileSignature size={15}/>{w('Передати клієнту','Отправить клиенту','Issue to client','שליחה ללקוח')}</button>
    </div>:<form className="bs-block" onSubmit={async e=>{
      e.preventDefault()
      const value=await run<Draft>('draft',{...form,title:form.title.trim(),body:form.body.trim(),revision})
      if(value){version(value.revision);preview(true)}
    }}>
      {!inDemo&&<button type="button" data-bs="templates" disabled={loading||stale} onClick={()=>templates(true)}>
        <FileText size={16}/>{w('Вибрати шаблон','Выбрать шаблон','Choose template','בחירת תבנית')}</button>}
      <label>{c.title}<input required data-bs="doc-title" value={form.title} maxLength={142} onChange={e=>set({...form,title:e.target.value})}/></label>
      <label>{w('Умови й результат','Условия и результат','Terms and outcome','תנאים ותוצאה')}
        <textarea data-bs="doc-body" className="bs-document-text" rows={10} required minLength={8} maxLength={24000} value={form.body} onChange={e=>set({...form,body:e.target.value})}/></label>
      <label>{w('Додаток із діалогу','Вложение из чата','Attach a shared file','צירוף קובץ משותף')}
        <select data-bs="attachment" value={form.file||''} onChange={e=>set({...form,file:e.target.value||null})}>
          <option value="">—</option>{d.files.map(f=><option key={f.id} value={f.id}>{f.title} · {f.hash.slice(0,8)}</option>)}
        </select></label>
      <button type="submit" disabled={stale||loading} className="bs-primary" data-bs="draft">{w('Зберегти й переглянути','Сохранить и проверить','Save and review','שמירה ובדיקה')}</button>
    </form>}
  </div>
}

function Signature({strokes,set}:{strokes:Stroke[];set?:(v:Stroke[])=>void}){
  const active=useRef<number|null>(null)
  const {w}=useTerms()
  const point=(e:PointerEvent<SVGSVGElement>)=>{
    const b=e.currentTarget.getBoundingClientRect()
    const norm=(v:number)=>Math.round(Math.max(0,Math.min(1,v))*1000)
    return [norm((e.clientX-b.left)/b.width),norm((e.clientY-b.top)/b.height)]
  }
  const stop=()=>{active.current=null}
  return <div className="bs-compact">
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="bs-sign-box" data-bs="draw"
      style={{touchAction:set?'none':'auto'}} role="img" aria-label={w('Розчерк','Росчерк','Signature mark','חתימה')}
      onPointerDown={e=>{
        if(!set||!e.isPrimary||strokes.length>=36||strokes.flat().length>1795)return
        e.currentTarget.setPointerCapture(e.pointerId)
        active.current=e.pointerId
        set([...strokes,[point(e),point(e)]])
      }}
      onPointerMove={e=>{
        if(!set||active.current!==e.pointerId||!strokes.length||strokes.at(-1)!.length>=640||strokes.flat().length>=1800)return
        set([...strokes.slice(0,-1),[...strokes.at(-1)!,point(e)]])
      }} onPointerUp={stop} onLostPointerCapture={stop} onPointerCancel={stop}>
      {strokes.map((path,i)=><polyline key={i} points={path.map(([x,y])=>x+','+y).join(' ')} fill="none" stroke="currentColor" strokeWidth="2.4"
        strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>)}
    </svg>
    {set&&<button type="button" className="bs-text" disabled={!strokes.length} onClick={()=>set([])}><RotateCcw size={12}/>{w('Очистити','Очистить','Clear','ניקוי')}</button>}
  </div>
}
function RecordView(p:DocProps&{id:string}){
  const {w,c,date,docs}=useTerms()
  const {id,d,send,run,select,loading}=p
  const client=d.self.side==='client'
  const status=d.documents.find(v=>v.id===id)?.status
  const load=useCallback((signal:AbortSignal)=>send<Version>('document',{id},signal),[id,send,status])
  const {data:v,error,refresh}=usePolling(load,0)
  const [signer,who]=useState(''),[consent,check]=useState(false),[seen,read]=useState(false),[strokes,set]=useState<Stroke[]>([])
  const [note,write]=useState(''),[action,choose]=useState<'sign'|'return'>()
  if(!v)return error?<Notice message={errorMessage(w,error)} retry={refresh}/>:<Loading/>
  const doc=v.content,request={id:v.id,revision:v.revision,hash:v.hash}
  const sub=async()=>{
    if(action==='return'){
      if(await run('returnDocument',{...request,text:note.trim()}))refresh()
    }else if(consent&&signer.trim().length>1&&(seen||!doc.attachment)){
      if(await run('sign',{...request,name:signer.trim(),consent,confirm:true,attachmentHash:doc.attachment?.hash??null,strokes}))refresh()
    }
  }
  return <div className="bs-block">
    <div className="bs-between"><Back go={()=>select(undefined)}/><span className="bs-badge" data-bs="doc-status" data-status={v.status}>{docs[v.status]}</span></div>
    <article className="bs-paper bs-block">
      <div className="bs-between"><bdi>{doc.company}</bdi><small>{date(v.issued)} · v{v.revision}</small></div>
      <h3 dir="auto">{doc.title}</h3><small dir="auto">{doc.issuer} → {doc.customer}</small>
      <p dir="auto" className="bs-pre">{doc.body}</p>
      <small dir="ltr">SHA-256 · {v.hash}</small>
      {doc.attachment&&<Pages file={doc.attachment} send={send} seen={()=>read(true)}/>}
      {v.receipt&&<div className="bs-block">
        <div className="bs-row"><ShieldCheck size={17}/><bdi>{v.receipt.payload.signedBy}</bdi><small>{date(v.receipt.payload.at)}</small></div>
        {!!v.receipt.payload.strokes.length&&<Signature strokes={v.receipt.payload.strokes}/>}
        <small>{w('Підтверджено в клієнтському сеансі. Печатку квитанції перевірено.','Принято в сессии клиента. Печать квитанции проверена.','Acknowledged in the client session. Receipt seal verified.','אושר בחיבור הלקוח. חותמת הקבלה אומתה.')}</small>
      </div>}
    </article>
    <div className="bs-row">
      {!inDemo&&v.receipt&&<button data-bs="receipt" type="button" onClick={()=>saveBlob(new Blob([JSON.stringify({content:doc,receipt:v.receipt},null,2)],{type:'application/json'}),'bos-'+v.id+'.json')}><Download size={15}/>{w('Квитанція','Квитанция','Receipt','קבלה')} · JSON</button>}
      {!inDemo&&<button type="button" onClick={()=>window.print()}><Printer size={15}/>{w('Друк','Печать','Print','הדפסה')}</button>}
    </div>
    {client&&v.status==='pending'&&<div className="bs-block">
      <p className="bs-hint">{w('Це підтвердження в bOS. Особу за документом сервіс не перевіряє. Для кваліфікованого підпису потрібен окремий сервіс.','Это подтверждение в bOS без проверки личности по документу. Для квалифицированной подписи нужен отдельный сервис.','bOS records your acceptance in this session. Identity verification and a qualified electronic signature require a separate service.','האישור נרשם בחיבור זה. אימות זהות וחתימה אלקטרונית מוסמכת מצריכים שירות נפרד.')}</p>
      {!action?<div className="bs-row">
        <button type="button" onClick={()=>choose('return')}>{w('Попросити зміни','Уточнить','Request edits','בקשת שינויים')}</button>
        <button type="button" data-bs="want-sign" className="bs-primary" disabled={!!doc.attachment&&!seen} onClick={()=>choose('sign')}><PenLine size={16}/>{w('Перейти до підпису','К подписи','Review and sign','מעבר לחתימה')}</button>
        {doc.attachment&&!seen&&<small>{w('Переглянь усі сторінки додатка.','Просмотри все страницы приложения.','Review all attached pages.','יש לצפות בכל דפי הנספח.')}</small>}
      </div>:<form className="bs-block" onSubmit={e=>{e.preventDefault();void sub()}}>
        {action==='return'?<label>{w('Що виправити?','Что изменить?','What should change?','מה צריך לשנות?')}<textarea maxLength={660} required value={note} onChange={e=>write(e.target.value)}/></label>:<>
          <label>{w('Повне ім’я підписанта','Имя подписанта','Full signing name','שם מלא לחתימה')}
            <input data-bs="signer" minLength={2} maxLength={112} required value={signer} onChange={e=>who(e.target.value)}/></label>
          <small>{w('За бажанням намалюй підпис','При желании добавь росчерк','Draw a mark if you wish','ניתן להוסיף חתימה בכתב יד')}</small>
          <Signature strokes={strokes} set={set}/>
          <label className="bs-tick"><input data-bs="accept-doc" type="checkbox" checked={consent} onChange={e=>check(e.target.checked)}/>
            {w('Я прочитав(-ла) і приймаю цей документ та додатки','Я прочитал(а) и принимаю документ и приложения','I have read and accept this document and its attachments','קראתי ואני מאשר את המסמך ונספחיו')} · v{v.revision} · {v.hash.slice(0,12)}</label>
        </>}
        <div className="bs-row">
          <button type="button" onClick={()=>{choose(undefined);check(false)}}>{c.cancel}</button>
          <button type="submit" className="bs-primary" data-bs="confirm-sign" disabled={loading||(action==='return'?!note.trim():!consent||signer.trim().length<2)}>
            {action==='return'?c.send:w('Підписати','Подписать','Sign','חתימה')}</button>
        </div>
      </form>}
    </div>}
  </div>
}
