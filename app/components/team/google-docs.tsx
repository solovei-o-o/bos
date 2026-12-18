'use client'
import {useEffect,useRef,useState} from 'react'
import {BookOpen,ChevronLeft,FileText,Plus,RefreshCw,Save,Search} from 'lucide-react'
import {useI18n} from '../i18n'
import {api,jsonBody} from '../api'
import {words} from '../../lib/journey'
import type {DocPage,OpenDoc} from '../../server/team/google-docs'
import {canNavigate,Integration,Modal,readError,send,stamp,team,useAction,useDraftGuard,type Desk} from './tools'
import './google-docs.css'
const path=team+'google-docs'
const useWords=()=>words(useI18n().locale)
const read=<T,>(body:unknown,signal:AbortSignal)=>api<T>(path,{method:'POST',...jsonBody(body),signal})
type Draft={file:string;revision:string;tab:string;text:string;mode:'append'|'edit';id:string}
export default function GoogleDocs({desk}:{desk:Desk}){
  const w=useWords(),active=desk.google.connected.includes('docs')
  const [filter,search]=useState(''),[file,select]=useState(''),[creating,create]=useState(false)
  const [items,fill]=useState<DocPage>(),[error,report]=useState(''),[count,refresh]=useState(0)
  const more=useAction(()=>{})
  useEffect(()=>{
    if(!active)return
    const controller=new AbortController()
    let loading=false
    const run=async()=>{
      if(document.hidden||loading)return
      loading=true
      try{
        const list=await read<DocPage>({action:'list',query:filter.trim()||undefined},controller.signal)
        if(!controller.signal.aborted){fill(list);report('')}
      }catch(e){if(!controller.signal.aborted){fill(undefined);report(readError(e))}}
      finally{loading=false}
    }
    const start=setTimeout(run,filter?300:0),tick=setInterval(run,60000)
    document.addEventListener('visibilitychange',run)
    return ()=>{clearTimeout(start);clearInterval(tick);controller.abort();document.removeEventListener('visibilitychange',run)}
  },[active,count,filter])
  const choose=(id:string)=>{if(id!==file&&(!file||canNavigate()))select(id)}
  return <div className="ym-stack">
    <Integration desk={desk} purpose="docs"/>
    {!active?<div className="ym-connection"><BookOpen size={26}/><p>{w('Працюй із документами, створеними тут або відкритими для bOS на Google Диску. Папки й права залишаються в Google.',
      'Здесь доступны созданные в bOS или открытые для него документы Диска. Папки и права остаются в Google.',
      'Work with Docs created here or shared with bOS through Drive. Google retains folders and permissions.',
      'כאן אפשר לעבוד על מסמכים שנוצרו כאן או שותפו עם bOS דרך Drive. התיקיות וההרשאות נשארות ב־Google.')}</p></div>:
    <div className="bg-docs" data-reading={!!file}>
      <aside>
        <div className="ym-between"><b>Google Drive</b><div className="ym-row">
          <button type="button" className="ym-icon" aria-label={w('Оновити','Обновить','Refresh','רענון')} onClick={()=>refresh(c=>c+1)}><RefreshCw size={16}/></button>
          <button className="ym-btn" onClick={()=>{if(!file||canNavigate())create(true)}}><Plus size={16}/>{w('Документ','Документ','New doc','מסמך')}</button></div></div>
        <label className="ym-dialog-search"><Search size={16}/><input type="search" value={filter} maxLength={90} placeholder={w('Знайти за назвою','Поиск по названию','Find a title','חיפוש לפי כותרת')} onChange={e=>{fill(undefined);search(e.target.value)}}/></label>
        {error&&<p className="ym-warning" role="alert">{error}</p>}
        {!error&&!items&&<p role="status">Google Drive…</p>}
        {items&&!items.rows.length&&<p>{w('Документів ще немає. Створи перший.','Документов пока нет. Создай первый.','No matching documents yet.','אין מסמכים מתאימים.')}</p>}
        {items?.rows.map(d=><button key={d.id} type="button" aria-pressed={file===d.id} onClick={()=>choose(d.id)}>
          <FileText size={19}/><span><bdi>{d.title}</bdi>{d.modified&&<small>{stamp(d.modified)}</small>}</span></button>)}
        {items?.next&&<button disabled={more.busy} onClick={()=>void more.run(async()=>{
          const r=await send<DocPage>(path,{action:'list',query:filter.trim()||undefined,page:items.next})
          fill(old=>old===items?{next:r.next,rows:[...new Map([...old.rows,...r.rows].map(d=>[d.id,d])).values()]}:old)
        })}>{w('Ще','Ещё','More','עוד')}</button>}{more.feedback}
      </aside>
      {file?<DocEditor key={file} file={file} close={()=>choose('')} changed={()=>refresh(c=>c+1)}/>:<div className="bg-doc-empty">
        <BookOpen size={32}/><p>{w('Вибери документ або створи нотатки зустрічі.','Выбери документ или создай заметки встречи.',
          'Select a document or start meeting notes.','ניתן לבחור מסמך או לפתוח סיכום פגישה.')}</p></div>}
    </div>}
    {active&&creating&&<NewDocument close={()=>create(false)} made={d=>{create(false);search('');select(d.id);refresh(c=>c+1)}}/>}
  </div>
}
export function NewDocument({title='',close,made}:{title?:string;close:()=>void;made:(d:Pick<OpenDoc,'id'>)=>void}){
  const w=useWords(),op=useAction(()=>{})
  const [name,set]=useState(title.slice(0,180))
  const [text,compose]=useState('')
  const token=useRef<{name:string;text:string;id:string}|null>(null)
  return <Modal title="Google Docs" onClose={close} busy={op.busy}>
    <form className="ym-form" onSubmit={e=>{
      e.preventDefault()
      if(!name.trim())return
      if(!token.current||token.current.name!==name||token.current.text!==text)token.current={name,text,id:crypto.randomUUID()}
      const {id}=token.current
      void op.run(async()=>made(await send<Pick<OpenDoc,'id'>>(path,{action:'create',title:name.trim(),id,text:text.trim()?text:undefined})))
    }}>
      <label>{w('Назва документа','Название документа','Document title','כותרת המסמך')}
        <input required value={name} autoFocus maxLength={180} disabled={op.busy} onChange={e=>set(e.target.value)}/></label>
      <label>{w('Текст документа','Текст документа','Document text','תוכן המסמך')}
        <textarea dir="auto" maxLength={24000} rows={6} className="bg-doc-body" value={text} disabled={op.busy}
          placeholder={w('Можна залишити порожнім','Можно оставить пустым','Optional','לא חובה')}
          onChange={e=>compose(e.target.value)}/></label>
      <small>{w('У твоєму Google Диску. Доступом керуєш ти.','В твоём Google Диске. Ты управляешь доступом.',
        'Saved to your Google Drive. You control sharing.','נשמר ב־Google Drive שלך. השיתוף בשליטתך.')}</small>
      {op.feedback}
      <button className="ym-btn ym-primary" disabled={!name.trim()||op.busy}><Plus size={16}/>{w('Створити','Создать','Create','יצירה')}</button>
    </form>
  </Modal>
}

export function DocEditor({file,close,changed}:{file:string;close:()=>void;changed:()=>void}){
  const [doc,set]=useState<OpenDoc>(),[tab,select]=useState(''),[draft,write]=useState<Draft>()
  const [error,issue]=useState(''),[tick,bump]=useState(0)
  const [note,take]=useState(false),[made,receipt]=useState('')
  const w=useWords(),action=useAction(()=>bump(n=>n+1))
  const reload=()=>bump(n=>n+1)
  const leaf=doc?.tabs.find(t=>t.id===tab)??doc?.tabs[0]
  const dirty=!!draft,clash=draft&&draft.revision!==doc?.revision
  useDraftGuard(dirty)
  useEffect(()=>{
    const controller=new AbortController()
    if(action.busy)return
    let busy=false
    const refresh=async()=>{
      if(document.hidden||busy)return
      busy=true
      try{
        const d=await read<OpenDoc>({action:'open',file},controller.signal)
        if(!controller.signal.aborted){set(d);issue('')}
      }catch(e){
        if(controller.signal.aborted)return
        if([401,403,404,409].includes((e as {status:number}).status)){set(undefined);write(undefined)}
        issue(readError(e))
      }finally{busy=false}
    }
    void refresh()
    const timer=setInterval(refresh,35000)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}
  },[file,action.busy,tick])
  const edit=leaf?.editable?'edit':'append'
  const label=w('Додати нотатку','Добавить заметку','Append a note','הוספת הערה')
  const save=async()=>{
    if(!draft||!doc||clash||error||action.busy)return
    await action.run(async()=>{
      const {mode,...payload}=draft
      const d=await send<OpenDoc>(path,{action:mode,...payload})
      set(d);write(undefined);changed()
    },w('Збережено в Google','Сохранено в Google','Saved to Google','נשמר ב־Google'),'saved')
  }
  return <section className="bg-doc-editor">
    <header className="ym-between"><button type="button" className="ym-icon" onClick={close} aria-label={w('Назад','Назад','Back','חזרה')}><ChevronLeft size={18}/></button>
      <bdi>{doc?.title||'Google Docs'}</bdi>
      <button type="button" className="ym-icon" aria-label={w('Оновити','Обновить','Refresh','רענון')} onClick={reload}><RefreshCw size={16}/></button></header>
    {error&&<p className="ym-warning" role="alert">{error}</p>}
    {action.feedback}
    {doc&&leaf&&<>
      {doc.preview&&<>
        <div className="bg-preview"><small>{w('Перегляд через Диск. Вкладки й оформлення можуть відрізнятися. Для редагування оригіналу адміністратору слід увімкнути Google Docs API.',
          'Просмотр через Диск. Вкладки и оформление могут отличаться. Чтобы редактировать оригинал, администратор должен включить Google Docs API.',
          'Drive preview may omit tabs or formatting. Editing the original requires your administrator to enable the Google Docs API.',
          'תצוגת Drive עשויה להשמיט כרטיסיות ועיצוב. עריכת המקור דורשת הפעלת Google Docs API על ידי מנהל המערכת.')}</small>
          <button className="ym-btn" type="button" onClick={()=>take(true)}><Plus size={16}/>{w('Окрема нотатка','Отдельная заметка','Separate note','הערה נפרדת')}</button>
        </div>
        {made&&<p role="status">{w('Нотатку збережено на Диску','Заметка сохранена на Диске','Note saved to Drive','ההערה נשמרה ב־Drive')}</p>}
        {note&&<NewDocument title={w('Нотатки','Заметки','Notes','הערות')+' — '+doc.title} close={()=>take(false)}
          made={item=>{receipt(item.id);take(false);changed()}}/>}
      </>}
      {doc.tabs.length>1&&<nav>{doc.tabs.map(t=><button className="ym-btn" key={t.id} aria-pressed={t.id===leaf.id} disabled={action.busy} onClick={()=>{
        if(!dirty||canNavigate()){select(t.id);write(undefined);action.clear()}
      }}><bdi>{t.title||t.id}</bdi></button>)}</nav>}
      {clash&&<div className="bg-doc-conflict" role="alert">
        <b>{w('Google оновив документ. Твоя чернетка нижче.','Документ изменился. Твой черновик ниже.','The Google file changed. Your draft is below.','המסמך השתנה. הטיוטה שלך נמצאת למטה.')}</b>
        <pre dir="auto">{leaf.text}</pre>
        <button className="ym-btn" onClick={()=>{if(canNavigate()){write(undefined);action.clear()}}}>{w('Взяти версію Google','Взять версию Google','Use Google version','שימוש בגרסת Google')}</button>
        {doc.revision&&leaf.id===draft.tab&&leaf.editable&&<button className="ym-btn" onClick={()=>write({...draft,revision:doc.revision!,id:crypto.randomUUID()})}>
          {w('Продовжити зі своєю правкою','Продолжить со своей правкой','Review my draft against this version','בדיקת הטיוטה מול הגרסה הזאת')}</button>}
      </div>}
      {(edit==='append'||!doc.canEdit)&&<pre dir="auto">{leaf.text}</pre>}
      {doc.canEdit&&doc.revision&&<>
        <textarea dir="auto" spellCheck maxLength={edit==='edit'?24000:12000} aria-label={edit==='append'?label:doc.title}
          placeholder={edit==='append'?label:w('Текст документа','Текст документа','Document text','תוכן המסמך')}
          value={draft?.text??(edit==='edit'?leaf.text:'')} disabled={action.busy} onChange={e=>{
            const text=e.target.value
            action.clear()
            write(text===(edit==='edit'?leaf.text:'')?undefined:{file,tab:leaf.id,text,revision:draft?.revision??doc.revision!,mode:edit,id:crypto.randomUUID()})
          }}/>
        <footer className="ym-between"><small>{w('Зміни бачать усі з доступом у Google.','Изменения видны всем с доступом в Google.',
          'Edits are visible to everyone with access in Google.','השינויים גלויים לכל מי שיש לו גישה ב־Google.')}</small>
          <button type="button" className="ym-btn ym-primary" disabled={!dirty||!!error||!!clash||action.busy} onClick={()=>void save()}>
            <Save size={16}/>{edit==='append'?label:w('Зберегти','Сохранить','Save','שמירה')}</button></footer></>}
    </>}
  </section>
}
