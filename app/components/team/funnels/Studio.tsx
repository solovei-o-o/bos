import {useEffect,useRef,useState} from 'react'
import {BookCopy,Check,ChevronRight,CopyPlus,FileCheck2,History,LockKeyhole,Monitor,Plus,RefreshCw,Save,Smartphone,Undo2,Workflow} from 'lucide-react'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
import {FormSample} from '../../service/Guest'
import {api} from '../../api'
import {canNavigate,openLink,send,State,uid,useDraftGuard,useLoad} from '../tools'
import {useThreadDraft} from '../messenger-state'
import Editor from './Editor'
import {Actions,Results,type Intent} from './Actions'
import {channels,media,safe,sample,trim,type Shelf,type Page,type Copy,type Terms} from './model'
import './studio.css'

const endpoint='/api/bos/studio'
type Brand={company:string;mark?:string}
type Props=Brand&{channels:string[];owner:boolean;personal:boolean}
type Work={current?:Copy;base?:number;source?:string;name?:string;medium?:string}
const title=(w:Terms,p:Page)=>p.pending?w('На розгляді','На проверке','In review','בבדיקה'):
  p.version===p.live?p.paused?w('Пауза','Пауза','Paused','מושהה'):w('Активна','Активна','Live','פעיל'):
  p.note?w('Є зауваження','Есть замечания','Changes requested','נדרשו שינויים'):w('Чернетка','Черновик','Draft','טיוטה')
export default function Studio(props:Props){
  const w=words(useI18n().locale)
  const options=[...props.channels,...(props.personal?['personal']:[]),...(props.owner?['review']:[])]
  const q=new URLSearchParams(location.search)
  const from=q.get('channel')??(q.has('review')?'review':q.has('personal')?'personal':'')
  const [scope,set]=useState(options.includes(from)?from:options[0])
  const [target,focus]=useState('')
  const [busy,wait]=useState(false)
  const review=scope==='review'
  const path=endpoint+(scope==='personal'?'':review?'?review':'?channel='+encodeURIComponent(scope))
  const result=useLoad<Shelf>(scope?path:null,30000)
  const change=(s:string,id='')=>{if(!busy&&s!==scope&&canNavigate()){focus(id);set(s)}}
  return <div className="bfn" data-bf="studio">
    <div className="bfn-line bfn-split">
      <div className="bfn-line"><Workflow size={23}/><strong>bOS Studio</strong></div>
      <div className="bfn-line">
        {options.some(k=>k!=='review')&&<select disabled={busy} data-bf="channel" aria-label={w('Канал','Канал','Channel','ערוץ')} value={scope} onChange={e=>change(e.target.value)}>
          {options.filter(k=>k!=='review').map(k=><option key={k} value={k}>{channels[k]||w('Мої джерела','Мои источники','My sources','המקורות שלי')}</option>)}
          {review&&<option value="review" disabled>{w('Вибрати канал','Выбрать канал','Choose a channel','בחירת ערוץ')}</option>}
        </select>}
        {props.owner&&<button type="button" className="ym-btn" aria-pressed={review} disabled={busy} data-bf="queue" onClick={()=>change(review?options[0]:'review')}>
          <FileCheck2 size={16}/>{w('Погодження','Согласование','Review queue','אישורים')}</button>}
        <button type="button" disabled={busy} className="ym-btn" data-bf="refresh" aria-label={w('Оновити','Обновить','Refresh','רענון')} onClick={result.retry}><RefreshCw size={15}/></button>
      </div>
    </div>
    {!scope?<p>{w('Попроси доступ до джерела трафіку.','Запроси доступ к источнику трафика.','Request access to a traffic source.','יש לבקש גישה למקור תנועה.')}</p>:
      <State query={result}/>}
    {result.data&&<Session key={scope} data={result.data} refresh={result.retry} busy={busy} wait={wait}
      review={review} path={path} company={props.company} mark={props.mark} target={target} queue={id=>change('review',id)}/>}
  </div>
}
type SessionProps=Brand&{data:Shelf;review:boolean;path:string;busy:boolean;wait:(busy:boolean)=>void;refresh:()=>void;target:string;queue:(id:string)=>void}
function Session({data,review,path,company,mark,busy,wait,refresh,queue,target}:SessionProps){
  const {locale}=useI18n(),w=words(locale)
  const brief=useThreadDraft('studio-brief')
  const {pages,sources}=data
  const [id,choose]=useState(()=>target||(brief.text&&!review?'':pages[0]?.id??''))
  const p=pages.find(r=>r.id===id)??(review&&(!target||target!==id)?pages[0]:undefined)
  const [draft,work]=useState<Work>({}),[error,warn]=useState(''),[message,note]=useState('')
  const [mobile,phone]=useState(true),[testNo,test]=useState(0)
  const ref=useRef<HTMLDivElement>(null)
  const [show,showSample]=useState(false)
  const token=useRef({key:'',id:''}),lock=useRef(false),alive=useRef(true)
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false}},[])
  const dirty=Object.keys(draft).length>0
  useDraftGuard(dirty)
  useEffect(()=>{note('');warn('')},[locale])
  const fresh=()=>sample(locale,'note')
  const form=draft.current??p?.form??fresh()
  const stale=dirty&&draft.base!==undefined&&draft.base!==p?.revision
  const name=p?.name??draft.name??'',sourceId=p?.sourceId??draft.source??sources[0]?.id??''
  const source=sources.find(s=>s.id===sourceId),medium=p?.medium??draft.medium??'paid_social'
  const update=(part:Work)=>{
    work({...draft,base:draft.base??p?.revision,...part});test(n=>n+1);note('');warn('')
  }
  const reset=(item:string,initial:Work={})=>{
    choose(item);work(initial);warn('');note('');test(n=>n+1);token.current={key:'',id:''}
  }
  const select=(next:string,initial?:Work)=>{if(!busy&&(!dirty||canNavigate()))reset(next,initial)}
  const issue=(e:unknown)=>{
    const {status,code}=e as {status?:number;code?:string}
    if(status===403||status===404||status===401){reset('');refresh()}
    if(status===409)refresh()
    warn(code==='visitor_disabled'?w('Увімкни приймання звернень у CRM.','Включи приём в CRM.','Enable visitor access in CRM.','יש לפתוח קבלת פניות במערכת.'):
      status===409?w('Дані змінились. Звір версію, джерело й доступ автора.','Данные изменились. Проверь версию, источник и права автора.',
        'The data changed. Check the version, source and author access.','הנתונים השתנו. בדקו גרסה, מקור והרשאות היוצר.'):
      status===422?w('Перевір текст, назву та варіанти.','Проверь текст, название и варианты.','Check the copy, name and choices.','בדקו את הטקסט, השם והאפשרויות.'):
      w('Не вдалося виконати. Перевір доступ і зв’язок.','Не удалось выполнить. Проверь доступ и связь.',
        'Could not complete. Check access and connection.','הפעולה נכשלה. בדקו גישה וחיבור.'))
  }
  const run=async(action:Intent|'save',extra:Record<string,unknown>)=>{
    if(lock.current||stale)return false
    const body={action,...(p?{id:p.id,revision:p.revision}:{}),...extra}
    const key=JSON.stringify(body)
    if(token.current.key!==key)token.current={key,id:uid()}
    lock.current=true;wait(true);note('');warn('')
    try{
      const saved=await send<Shelf>(path,{...body,requestId:token.current.id})
      if(!alive.current)return true
      const row=saved.pages.find(x=>x.id===saved.receipt?.id)
      reset(row?.id??(review?saved.pages[0]?.id??'':''))
      if(action==='save')brief.sent()
      refresh()
      note(action==='save'?w('Збережено приватно','Сохранено приватно','Saved privately','נשמר בפרטיות')+' · v'+row?.version:
        action==='publish'?w('Версію опубліковано','Версия опубликована','Version published','הגרסה פורסמה'):
        w('Готово','Готово','Done','בוצע'))
      return true
    }catch(e){if(alive.current)issue(e);return false}
    finally{wait(false);lock.current=false}
  }
  const restore=async(version:number)=>{
    if(!p||busy||dirty&&!canNavigate())return
    wait(true)
    try{
      const q=new URL(path,location.origin)
      q.searchParams.set('history',p.id);q.searchParams.set('version',String(version))
      const saved=(await api<Shelf>(q.pathname+q.search)).pages.find(x=>x.id===p.id)
      if(!saved?.previous||saved.revision!==p.revision){issue({status:409});return}
      update({current:saved.previous.form})
      note(w('Завантажено в редактор','Загружено в редактор','Loaded into editor','נטען לעורך')+' · v'+version)
    }catch(e){issue(e)}finally{wait(false)}
  }
  const openPreview=(narrow:boolean)=>{
    phone(narrow);showSample(true)
    requestAnimationFrame(()=>ref.current?.scrollIntoView({block:'nearest'}))
  }
  const editable=!review&&!p?.pending
  const ready=safe(form)&&name.trim().length>=2&&!!source&&!stale&&(!p||dirty)
  const preview=<div className="bfn-preview" data-studio-check ref={ref} data-mobile={mobile}>
    <div className="bfn-line bfn-split">
      <b>{w('Тест форми','Тест формы','Try the form','בדיקת טופס')}</b>
      <div className="bfn-line bfn-switch">
        <button type="button" aria-pressed={mobile} onClick={()=>phone(true)} data-bf="mobile"><Smartphone size={15}/>{w('Телефон','Телефон','Phone','טלפון')}</button>
        <button type="button" aria-pressed={!mobile} onClick={()=>phone(false)} data-bf="desktop"><Monitor size={15}/>{w('Екран','Экран','Desktop','מחשב')}</button>
        <button type="button" onClick={()=>test(n=>n+1)} aria-label={w('Спочатку','Сначала','Reset test','איפוס')}><RefreshCw size={14}/></button>
      </div>
    </div>
    <small>{w('Без запису в CRM та статистику. Вводь тестові дані.','Без записи в CRM и статистику. Вводи тестовые данные.',
      'No CRM or traffic events. Use test data.','ללא רישום במערכת או בדוחות. יש להשתמש בנתוני בדיקה.')}</small>
    <div className="bfn-window" data-bf="sample"><FormSample key={p?.id+':'+p?.version+':'+testNo} form={form} company={company} mark={mark}/></div>
  </div>
  return <>
    <div className="bfn-line bfn-shelf">
      <select data-bf="pages" value={p?.id||''} disabled={busy} aria-label={w('Воронки','Воронки','Funnels','משפכים')} onChange={e=>select(e.target.value)}>
        {review&&!p&&<option disabled value="">{w('Обрати сторінку','Выбрать страницу','Select page','בחירת עמוד')}</option>}
        {!review&&<option value="">{w('Нова воронка','Новая воронка','New funnel','משפך חדש')}</option>}
        {pages.map(x=><option key={x.id} value={x.id}>{x.name} · v{x.version} · {title(w,x)}</option>)}
      </select>
      {!review&&<>
        <button className="ym-btn" data-bf="new" disabled={busy} onClick={()=>select('')}><Plus size={15}/>{w('Створити','Создать','New','חדש')}</button>
        {p&&<button className="ym-btn" disabled={busy} data-bf="duplicate" onClick={()=>reset('',{current:form,source:sourceId,medium,name:name.slice(0,94)+' · 2'})}>
          <CopyPlus size={15}/>{w('Копія','Копия','Duplicate','שכפול')}</button>}
        {!!data.shared.length&&<label className="bfn-share"><BookCopy size={17}/>
          <select value="" data-bf="shared" disabled={busy} onChange={e=>{const v=data.shared[Number(e.target.value)]
            if(v&&e.target.value!=='')select('',{current:v.form,source:v.sourceId,name:v.name.slice(0,94)+' · 2'})}}>
            <option value="" disabled>{w('За зразком','По образцу','Use a live page','לפי דוגמה')}</option>
            {data.shared.map((v,i)=><option value={i} key={i}>{v.name} · v{v.version}</option>)}
          </select></label>}
      </>}
    </div>
    {error&&<p className="bfn-warn" role="alert">{error}</p>}
    {message&&<div className="bfn-line bfn-ok" role="status"><Check size={15}/>{message}</div>}
    {review&&!p?<div className="ym-card">{pages.length?w('Пропозицію вже відкликано. Вибери сторінку.','Предложение отозвано. Выбери страницу.','This proposal was withdrawn. Select a page.','ההצעה בוטלה. יש לבחור עמוד.'):w('Ще немає сторінок на погодженні чи в роботі.','Пока нет страниц на проверке или в работе.',
      'There are no pending or published pages.','אין עמודים לבדיקה או עמודים שפורסמו.')}</div>:
    <div className="bfn-body" data-full={!mobile}>
      <div className="bfn-rail">
        {editable&&<button type="button" data-bf="test-top" className="ym-btn bfn-phone" onClick={()=>openPreview(true)}>
          <Smartphone size={16}/>{w('Перевірити форму','Проверить форму','Test form','בדיקת טופס')}</button>}
        {p&&<section className="bfn-card" data-bf="status">
          <div className="bfn-line bfn-split"><b dir="auto">{name} · v{p.version}</b><span className="bfn-pill">{title(w,p)}</span></div>
          <small>{p.ownerDraft?w('Власник','Владелец','Owner','בעלים'):p.author} · {source?.project} / {source?.name} · {medium}</small>
          {p.note&&<div className="bfn-warn">{p.note}</div>}
          {!data.receiving&&review&&<aside className="bfn-warn">{w('Увімкни приймання звернень у CRM перед публікацією.',
            'Включи приём в CRM до публикации.','Enable visitor access in CRM before publishing.','יש לפתוח קבלת פניות לפני הפרסום.')}
            <button className="ym-link" onClick={()=>openLink('/crm?view=service')}>CRM <ChevronRight size={14}/></button></aside>}
          <Actions key={'review-'+p.id} page={p} review={review} w={w} disabled={dirty} busy={busy} canPublish={data.receiving&&!!source} update={run} error={error}/>
          {!review&&data.owner&&(p.pending||p.url)&&<button className="ym-link" data-bf="approve-link" disabled={busy} onClick={()=>queue(p.id)}>
            <FileCheck2 size={14}/>{w('До погоджень','К согласованию','Go to review','מעבר לאישורים')}</button>}
          <Results key={'report-'+(p.url??p.id)} w={w} page={p}/>
          {p.versions.length>1&&editable&&<label><span><History size={14}/> {w('Версії','Версии','Versions','גרסאות')}</span>
            <select value="" data-bf="restore" disabled={busy} onChange={e=>void restore(Number(e.target.value))}>
              <option value="" disabled>{w('Відкрити попередню','Открыть предыдущую','Restore in editor','שחזור לעורך')}</option>
              {p.versions.slice(1).map(x=><option value={x.version} key={x.version}>v{x.version} · {new Date(x.saved).toLocaleString(locale)}{x.published?' ✓':''}</option>)}
            </select></label>}
        </section>}
        {editable&&<fieldset className="bfn-card" disabled={busy}>
          {!p&&<>
            <label>{w('Назва кампанії','Название кампании','Campaign name','שם הקמפיין')}
              <input data-bf="name" placeholder="Studio · 01" required dir="auto" value={name} maxLength={100} autoComplete="off" onChange={e=>update({name:e.target.value})}/></label>
            <div className="bfn-duo"><label>{w('Джерело CRM','Источник CRM','CRM source','מקור')}<select value={sourceId} data-bf="source" onChange={e=>update({source:e.target.value})}>
              {sources.map(s=><option key={s.id} value={s.id}>{s.project} / {s.name}</option>)}</select></label>
              <label>UTM medium<select value={medium} dir="ltr" onChange={e=>update({medium:e.target.value})}>{media.map(m=><option key={m}>{m}</option>)}</select></label>
            </div>
            {!source&&<small className="bfn-warn">{w('Немає доступного джерела. Вибери інший канал.','Нет доступных источников. Выбери другой канал.',
              'No active source here. Choose a different channel.','אין מקור זמין. בחרו ערוץ אחר.')}</small>}
          </>}
          <Editor key={p?.id??'new'} w={w} form={form} edit={current=>update({current})} dirty={!!draft.current||!!p}/>
          {!safe(form)&&<small className="bfn-warn">{w('Перевір поля та вкажи різні варіанти.','Проверь поля и варианты.','Check all fields and use distinct answers.','בדקו את השדות והזינו אפשרויות שונות.')}</small>}
          {stale&&<p className="bfn-warn">{w('Є нова версія. Збережи зміни як копію.','Есть новая версия. Сохрани копию.','A newer version is available. Save a copy.','קיימת גרסה חדשה. שמרו עותק.')}</p>}
          <div className="bfn-line"><button disabled={!ready} type="button" className="ym-btn ym-primary" data-bf="save"
            onClick={()=>void run('save',{form:trim(form),...(p?{}:{name:name.trim(),sourceId,medium})})}>
            <Save size={15}/>{w('Зберегти версію','Сохранить версию','Save version','שמירת גרסה')}</button>
            {dirty&&<button type="button" className="ym-link" onClick={()=>reset(p?.id??'')}><Undo2 size={14}/>{w('Скинути','Сбросить','Reset','איפוס')}</button>}
          </div>
          <small><LockKeyhole size={13}/> {w('Приватно до передачі на погодження.','Приватно до отправки на проверку.',
            'Private until you send it for review.','פרטי עד השליחה לבדיקה.')}</small>
        </fieldset>}
        <button type="button" data-bf="test" className="ym-btn bfn-phone" onClick={()=>openPreview(true)}>
          <Smartphone size={16}/>{w('Перевірити форму','Проверить форму','Test form','בדיקת טופס')}</button>
      </div>
      <div data-visible={show||!editable}>{preview}</div>
    </div>}
  </>
}
