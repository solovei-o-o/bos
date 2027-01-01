import {useDraftField} from '../../../useDraftField'
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {kyivDay} from '../../../../lib/team'
import {winWindow} from './win-intent'
import {tones} from '../orbit/board-data'
import {speaking} from './thread-matches'
import {taskFilter} from './indices'
import {taskIntent} from './intent'
import {Box,ArrowDown,ClipboardCheck,ArrowUp,CornerDownLeft,Search,LoaderCircle,X} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {guidedTerm,queryOf} from '../../../../lib/discovery'
import {useI18n} from '../../../i18n'
import type {Session} from '../../../leadgen/types'
import {useLoad} from '../../tools'
import type {Setup} from '../../connections'
import type {Snapshot} from '../cloud'
import {zones} from '../work-log'
import type {Instrument} from '../orbit/stations'
import {lookup,type Actions,type Entry,type Preview} from './results'
import {useSearchData} from './search-data'
import {useCatalog} from './directory'
import type {Scope} from './route'
import './find.css'

// A small read-only version of the selected report. Keep it inside the
// option so Enter and a pointer anywhere on the chart have the same target.
function Answer({preview,locale}:{preview:Preview;locale:string}){
  const max=Math.max(1,...preview.rows.map(row=>row.amount))
  return <span className="wd-answer" style={{gridTemplateColumns:'repeat('+preview.rows.length+',minmax(0,1fr))'}}>
    {preview.rows.map(({name,amount},i)=><span key={name} data-point={i} data-focus={preview.selected===i||undefined}>
      <strong style={{color:tones[i]}}>{amount.toLocaleString(locale)}</strong>
      <span>{name}</span>
      <i aria-hidden><i style={{width:amount*100/max+'%',background:tones[i]}}/></i>
    </span>)}
  </span>
}

type Props={start?:string;s:Snapshot;scope?:Scope;apps?:Instrument[]|null;events:Actions;exit:()=>void;defaults?:Entry[]}
export function SearchPanel({s,events,exit,defaults,session,ids}:Omit<Props,'apps'>&{session:Session;ids:ReturnType<typeof zones>}){
  const data=useCatalog(session,ids.map(r=>r.id),s.user.packageTag)
  return <Find s={s} events={events} exit={exit} defaults={defaults} apps={data.apps}/>
}
export default function Find({s,scope,apps,events,exit,defaults,start}:Props){
  const {locale}=useI18n(),w=words(locale)
  const [input,type]=useState(start??''),[cursor,pick]=useState(0),[take,windowSize]=useState(12)
  const field=useDraftField<HTMLInputElement>(input),list=useRef<HTMLDivElement>(null),id=useId()
  const query=useMemo(()=>queryOf(input),[input])
  const compact=!!defaults
  const room=scope?.room??scope?.board
  const label=zones(s.user.role,w,s.user.rooms).find(z=>z.id===room)?.name
  const search=w('Знайти в bOS','Найти в bOS','Search bOS','חיפוש ב־bOS')
  const placeholder=w('Що хочеш знайти або відкрити?','Что хочешь найти или открыть?','What would you like to find or open?','מה לחפש או לפתוח?')
  const task=taskIntent(input,kyivDay())
  const personal=speaking(query)
  const guide=!!guidedTerm(input)
  const explore=!task&&!personal&&!guide&&winWindow(query,scope?.board==='wins')===undefined
  const scan=explore&&!query.has('connector','dashboard','agent','mcp','hour','minute','app','room','thread')
  const data=useSearchData(s,query.input,scan)
  const providers=useLoad<Setup>(s.user.role==='owner'&&explore&&!!query.input?'/api/bos/connectors':null)
  const matches=useMemo(()=>{
    if(!query.input&&defaults)return defaults
    const hits=lookup({s,scope,apps,available:providers.error?undefined:providers.data,
      locale,input,older:data.older,tasks:data.tasks},events)
    // In the scene a literal room shortcut like "plan" always walks there.
    // Longer questions still rank the task, app or metric by its context.
    const direct=defaults?.find(r=>r.key===query.input||queryOf(r.label).input===query.input)
    return direct?[direct,...hits.filter(r=>r.key!==direct.key&&r.key!=='room-'+direct.key)]:hits
  },[defaults,query,scope,apps,s,providers.error,providers.data,locale,input,data.older,data.tasks,events])
  const results:Entry[]=task?[{key:'self-task',label:w('Завдання для себе','Задача для себя','Task for myself','משימה לעצמי'),
    detail:[w('Переглянути','Проверить','Preview','תצוגה מקדימה'),task.due,task.title].filter(Boolean).join(' · '),
    score:1,Icon:ClipboardCheck,run:()=>events.prepare(task)}]:matches
  const taskTotal=s.plan.totals?.tasks??s.plan.tasks.length
  const filter=scan&&taskFilter(query)&&(!query.has('context')||!room||room==='plan'||room==='links')
  const complete=data.tasks.length===taskTotal
  const found=filter?results.reduce((n,item)=>n+Number(item.key.startsWith('task-')),0):0
  const more=results.length>take
  const shown=results.slice(0,take)
  const active=Math.min(cursor,shown.length-1)
  const value=shown[active]
  const preview=!compact&&!!input?value?.preview:undefined
  const side=!compact&&value?.project
  const mac=/Mac|iPhone|iPad/.test(navigator.platform)
  const project=value?.key.startsWith('app-')?w('Показати в кімнаті','Показать в комнате','Show in room','הצגה בחדר'):w('Поруч із тредом','Рядом с тредом','Beside thread','לצד השיחה')
  const set=(v:string)=>{type(v);pick(0);windowSize(12)}
  const activate=(item:Entry)=>{if(compact)exit();item.run()}
  const next=()=>windowSize(k=>k+24)
  const clear=()=>{set('');field.current?.focus()}
  useLayoutEffect(()=>{field.current?.focus({preventScroll:true})},[])
  useLayoutEffect(()=>{
    if(active>=0)list.current?.children[active]?.scrollIntoView?.({block:'nearest'})
  },[active,value?.key])
  useEffect(()=>{
    if(!!query.input&&defaults&&cursor&&cursor>shown.length)pick(0)
  },[shown.length,cursor])
  const unread=w('Непрочитані повідомлення','Непрочитанные сообщения','Unread messages','הודעות שלא נקראו')
  const history=w('Активність за 8 годин','Активность за 8 часов','Activity over 8 hours','פעילות 8 שעות')
  const hints=[w('Мої прострочені','Мои просроченные','My overdue tasks','המשימות שלי באיחור'),unread,
    label&&scope?.room?w('Цей тред','Этот тред','This thread','השיחה הזאת'):history,
    w('Підключити Hermes','Подключить Hermes','Connect Hermes','חיבור Hermes')]
  const cancel=w('Закрити','Закрыть','Close','סגירה')
  const choose=w('Вибрати','Выбрать','Select','בחירה')
  const enter=w('Відкрити','Открыть','Open','פתיחה')
  const moreLabel=w('Показати ще','Показать ещё','Show more','הצגת עוד')
  const empty=w('Збігів немає','Нет совпадений','No matches','לא נמצאו התאמות')
  const busy=!task&&(data.pending||!personal&&apps===undefined||!!input&&scan&&!complete&&!data.extendable&&!data.error)
  const error=!task&&(data.error||!personal&&(apps===null||providers.error))
  return <div className={compact?'wd-quick-find compact':'wd-quick-find'}>
    <label className="wd-query">
      <Search aria-hidden/>
      <input ref={field} type="text" role="combobox" aria-controls={id} autoComplete="off" autoCorrect="off" spellCheck={false}
        maxLength={120} dir="auto" aria-label={search} placeholder={placeholder} aria-expanded={true}
        aria-activedescendant={value?id+'-'+active:undefined} onChange={e=>set(e.target.value)}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(input)clear();else exit();return}
          if(!value)return
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){
            e.preventDefault();e.stopPropagation()
            if(e.key==='ArrowDown'&&active===shown.length-1&&more){next();pick(active+1);return}
            pick((active+(e.key==='ArrowDown'?1:-1)+shown.length)%shown.length)
          }
          if(e.key==='Enter'){
            e.preventDefault();e.stopPropagation()
            if(e.repeat||e.currentTarget.value!==input)return
            if((e.metaKey||e.ctrlKey)&&value.project)value.project()
            else activate(value)
          }
        }}/>
      {busy&&<LoaderCircle className="cw-spin" aria-hidden/>}
      {label&&!compact&&<span className="wd-search-scope">{label}</span>}
      <button type="button" className="wd-icon" onClick={()=>input?clear():exit()}
        aria-label={input?w('Очистити','Очистить','Clear','ניקוי'):cancel}><X/></button>
    </label>
    {!compact&&!input&&<div className="wd-hints">{hints.map(v=><button type="button" key={v} onClick={()=>{set(v);field.current?.focus()}}>{v}</button>)}</div>}
    <div className="wd-find-line">
    {!compact&&!filter&&<h2 className="wd-heading">{input?w('Результати','Результаты','Results','תוצאות'):w('Швидкий доступ','Быстрый доступ','Quick access','גישה מהירה')}
      {!!input&&<small aria-live="polite">{results.length}</small>}</h2>}
    {filter&&<output className="wd-found-amount" aria-live="polite">
      <ClipboardCheck aria-hidden/>
      {complete?<>{w('Відкриті завдання за запитом','Открытые задачи по запросу','Open tasks matching this search','משימות פתוחות שתואמות לחיפוש')} <bdi>{found.toLocaleString(locale)}</bdi></>:
        <>{w('Перевірено завдань','Проверено задач','Tasks checked','משימות שנבדקו')} <bdi>{data.tasks.length.toLocaleString(locale)} / {taskTotal.toLocaleString(locale)}</bdi></>}
    </output>}
    {side&&<button type="button" className="wd-button" data-search-beside={value.key}
      aria-label={project+' · '+value.label} aria-keyshortcuts={mac?'Meta+Enter':'Control+Enter'} onClick={side}>
      <Box aria-hidden/>{project}<kbd dir="ltr">{mac?'⌘':'Ctrl'} ↵</kbd>
    </button>}
    </div>
    <div role="listbox" className="wd-hits" ref={list} id={id} aria-label={search}>
      {shown.map(({key,label,detail,Icon,n,snippet},i)=><button type="button" role="option" tabIndex={-1}
        data-command={key} data-item={key} data-answer={i===active&&!!preview||undefined} id={id+'-'+i} key={key} aria-selected={active===i}
        onMouseDown={e=>e.preventDefault()} onClick={()=>activate(shown[i])}>
        <Icon aria-hidden/><span className="wd-match"><b><bdi>{label}</bdi></b>{detail&&<small>{detail}</small>}
          {snippet&&<span className="wd-excerpt" data-excerpt={snippet.source}>
            <strong>{snippet.source==='answer'?w('Відповідь','Ответ','Answer','תשובה'):w('Запит','Запрос','Prompt','בקשה')}</strong>
            <bdi>{snippet.before}{snippet.word&&<mark>{snippet.word}</mark>}{snippet.after}</bdi>
          </span>}
          {i===active&&preview&&<Answer preview={preview} locale={locale}/>}
        </span>
        {n!==undefined&&(!preview||i!==active)&&<bdi>{n}</bdi>}{active===i&&<CornerDownLeft aria-hidden/>}
      </button>)}
    </div>
    {!shown.length&&!busy&&!error&&!filter&&<p role="status">{query.has('overdue')&&!data.extendable?
      w('Серед доступних завдань немає прострочених за цим запитом.','Просроченных задач по этому запросу нет.',
        'No overdue tasks match this search.','אין משימות באיחור שתואמות לחיפוש.'):empty}</p>}
    {error&&<p role="alert">{w('Не всі результати завантажено','Не все результаты загружены','Some results could not load','חלק מהתוצאות לא נטענו')}</p>}
    {!task&&(more||data.extendable||data.error==='tasks'||data.hasHistory&&query.input&&(!compact||!!personal))&&<div className="wd-find-more">
      {more&&<button type="button" onClick={()=>{next();pick(take);field.current?.focus({preventScroll:true})}}>{moreLabel}</button>}
      {(data.extendable||data.error==='tasks')&&<button type="button" onClick={data.more}>{w('Ще завдання','Ещё задачи','More tasks','עוד משימות')}</button>}
      {data.hasHistory&&query.input&&(!compact||!!personal)&&<button type="button" disabled={data.pending} onClick={()=>void data.earlier()}>
        {w('Шукати в давніших тредах','Искать в прошлых тредах','Search older threads','חיפוש בשיחות קודמות')}</button>}
    </div>}
    <footer><ArrowUp/><ArrowDown/>{choose}<CornerDownLeft/>{enter}<kbd>Esc</kbd>{cancel}</footer>
  </div>
}
