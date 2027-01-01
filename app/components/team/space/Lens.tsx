// The same inspected object can open from the full 3D scene, a low-power
// map or a dashboard. Keep its controls and confirmation flow identical.
import {useLayoutEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowLeft,ArrowUp,ChevronDown,ChevronLeft,ChevronRight,ChevronUp,LoaderCircle,MessagesSquare,RefreshCw,X} from 'lucide-react'
import {offerDot} from '../../../lib/dot-exchange'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {threadTarget} from './orbit/conversations'
import {LocalDelivery,localReceipt} from './orbit/LocalDelivery'
import {useCompute} from './orbit/Compute'
import {runCounts} from './orbit/model-run'
import {execute,verifySender,type Order,type Snapshot,type Task} from './cloud'
import {activity,caption,type Area} from './activity'
import type {Artifact} from './artifacts'
import {Draft} from './Draft'
import {activityCommand,invalidRange} from '../../../lib/activity-command'
import type {Minutes} from '../../../lib/work-pulse'
import {FocusActions,FocusCard,isFocusQuery,useFocusRun} from './FocusRun'
import {useRoom,type Entry} from './room'
import {names} from './Relations'
import {Receipt,Thread,type Pulse} from './Thread'
import {shelfSize} from './layout'
import {DotChannel,useDotProbe} from '../DotChannel'
import {useDotChannel} from '../../../lib/dot-channel'
import {TaskKey} from './orbit/TaskCard'
import {Reader} from './orbit/Reader'

export function Lens({sideThread,editTask,onActivity,focus,dotChannel,area,name,snapshot:s,dismiss,busy,working,reload,drafting,completed,to,inbox,filter,pulse,folded,fold,room,pick,drafts,unfilter,immersive}:{
  sideThread:boolean;immersive:boolean;editTask:(card:Task)=>void
  onActivity:(minutes:Minutes)=>void
  dotChannel:ReturnType<typeof useDotChannel>;drafts:import('./orbit/thread-drafts').ThreadDrafts;unfilter:()=>void
  focus:ReturnType<typeof useFocusRun>;room:ReturnType<typeof useRoom>;pick:(row:Entry,mate?:boolean)=>void
  pulse?:Pulse;folded:boolean;fold:(v:boolean)=>void
  to:string;inbox:boolean;filter:(v:boolean)=>void
  drafting:(kind?:Artifact)=>void;completed:(kind:Artifact,ok:boolean,ref?:string)=>void;area:Area;name:string;snapshot:Snapshot;dismiss:()=>void;busy:boolean;working:(value:boolean)=>void;reload:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  const compute=useCompute(s)
  const dialog=useRef<HTMLDialogElement>(null)
  const [,redraw]=useState(0)
  const [context,share]=useState(false)
  const [withDot,forward]=useState(true)
  const [editor,setEditor]=useState('')
  const [notice,say]=useState('')
  const list=useRef<HTMLDivElement>(null)
  const {rows,cursor,offset,page,pages,reading}=room
  const endpoint=area+'@'+s.user.id+'@'+s.user.role+'@'+(area==='team'?to:'')
  const value=drafts.get(endpoint)??''
  const update=(v:string)=>{
    if(v)drafts.set(endpoint,v)
    else drafts.delete(endpoint)
    redraw(v=>v+1)
  }
  const request=useRef<AbortController|null>(null)
  const target=s.people.find(p=>p.id===to)
  const dot=area==='dot',task=area==='plan'||area==='focus'
  const [peek,inspect]=useState(0)
  const placeholder=dot&&s.host?s.host.processor?.type==='vast'?w('Запит до Qwen · Vast.ai','Запрос к Qwen · Vast.ai','Ask Qwen · Vast.ai','שאלה ל־Qwen · Vast.ai'):s.host.model?w('Запит до локальної моделі','Запрос к локальной модели','Ask the local model','שאלה למודל המקומי'):
    w('Приватна чернетка','Личный черновик','Private draft','טיוטה פרטית'):dot?w('Запит до Dot','Запрос к Dot','Ask Dot','שאלה ל־Dot'):task?
    w('Нове завдання для себе','Новая задача для себя','New task for myself','משימה חדשה עבורי'):
    w('Повідомлення','Сообщение','Message','הודעה')
  const badPeriod=dot&&invalidRange(value)
  const probe=useDotProbe(value,dot&&!s.host,context,dotChannel,locale)
  const go=probe.check?probe.label:dot&&s.host&&!s.host.model?w('Зберегти чернетку','Сохранить черновик','Save draft','שמירת טיוטה'):task?w('Створити','Создать','Create','יצירה'):w('Надіслати','Отправить','Send','שליחה')
  const empty=w('Поки порожньо','Пока пусто','Nothing here yet','עדיין ריק')
  const toggle=folded?w('Розгорнути','Развернуть','Expand','הרחבה'):w('Згорнути','Свернуть','Collapse','צמצום')
  const changePage=(next:number)=>{
    room.turn(next)
    requestAnimationFrame(()=>list.current?.querySelector<HTMLElement>('[data-row="'+(next*shelfSize)+'"]')?.scrollIntoView({block:'start'}))
  }
  useLayoutEffect(()=>{
    const d=dialog.current!
    // The scene can finish loading between a keystroke and its input event.
    // Its passive companion must never move focus, even for one frame.
    if(sideThread)d.open=true
    else{
      d.show()
      if(document.activeElement?.hasAttribute('data-jump'))
        d.querySelector<HTMLButtonElement>('[data-fold]')?.focus({preventScroll:true})
    }
    return ()=>{request.current?.abort();d.close()}
  },[])
  async function submit(e:FormEvent){
    e.preventDefault()
    const value=(drafts.get(endpoint)??'').trim()
    if(!value||badPeriod||request.current||(!dot&&!task&&!target))return
    if(probe.check){update('');inspect(n=>n+1);return}
    const period=dot&&activityCommand(value)
    if(period){update('');onActivity(period);return}
    if(dot&&isFocusQuery(value)){update('');dismiss();focus.start();return}
    const order:Order=dot?{action:'ask',text:value,context}:task?
      {action:'task',title:value}:{action:'message',text:value,to:target!.id}
    if(order.action==='ask'&&s.host?.route){
      const choice=await compute.review({text:value,context})
      if(choice==='cancel'||request.current||!dialog.current?.open||value!==drafts.get(endpoint)?.trim())return
      order.route=s.host.route
      if(choice==='draft'){order.mode='draft';order.context=false}
    }
    const body=JSON.stringify(order)
    const ac=new AbortController()
    request.current=ac;working(true);say('')
    try{
      await verifySender(s,ac.signal)
      if(ac.signal.aborted)return
      const confirmed=await execute(order,drafts.attempt(endpoint,body),ac.signal)
      if(ac.signal.aborted)return
      if(dot&&withDot&&dotChannel.result?.assist)offerDot(s.user,confirmed)
      update('');room.clear();reload()
      if(dot){share(false);filter(false)}
      if(task&&room.link)unfilter()
      completed(dot?'queue':task?'task':'message',true,dot?confirmed.id:undefined)
      say(dot?'':task?w('Завдання створено','Задача создана','Task created','משימה נוצרה'):w('Надіслано','Отправлено','Sent','נשלח'))
    }catch{
      if(!ac.signal.aborted)completed(dot?'queue':task?'task':'message',false)
      if(!ac.signal.aborted)say(w('Сервер не підтвердив дію. Перевір результат.','Сервер не подтвердил действие. Проверь результат.','No server confirmation. Check the result.','אין אישור מהשרת. יש לבדוק את התוצאה.'))
    }finally{request.current=null;if(!ac.signal.aborted)working(false)}
  }
  return <dialog ref={dialog} className="cw-lens" aria-label={name} onCancel={e=>{e.preventDefault();dismiss()}}>
    <div><header>
      {immersive&&folded&&room.total>0&&!room.link&&!editor&&!notice&&reading!=='error'?
        <Reader room={room} disabled={busy} edit={room.picked?.task?()=>editTask(room.picked!.task!):undefined} choose={r=>{pick(r);fold(true)}}
          open={()=>{fold(false);requestAnimationFrame(()=>{
            const el=list.current?.querySelector<HTMLElement>('[data-row="'+cursor+'"]')
            el?.scrollIntoView({block:'nearest'});el?.focus({preventScroll:true})
          })}}/>:immersive&&folded&&(area==='leads'||area==='traffic')&&reading==='ready'&&room.stats.length>0&&room.total===0?
          <button type="button" className="orbit-zero" data-empty-report={area} onClick={()=>fold(false)}>
            <strong>{name}</strong>{room.stats.slice(0,2).map(line=><span key={line}>{line}</span>)}
          </button>:<strong>{name}</strong>}
      {room.link&&<button type="button" className="cw-chip" data-relation={room.link} disabled={busy} onClick={unfilter}>
        {names(w)[room.link]} · {area==='traffic'?'7d':room.link==='unread'?s.floor.peers.reduce((n,p)=>n+p.unread,0):room.total}<X/></button>}
      {area==='traffic'&&!room.link&&reading==='ready'&&<small>{names(w)[room.net??'meta']} · 7d</small>}
      {area==='leads'&&reading==='ready'&&<small>{w('Сьогодні','Сегодня','Today','היום')} UTC</small>}
      {pages>1&&!folded&&<div className="cw-page">
        <button aria-label={w('Попередні об’єкти','Предыдущие объекты','Previous objects','פריטים קודמים')} disabled={busy||!!editor||!page} onClick={()=>changePage(page-1)}><ChevronLeft/></button>
        {pages<9?<span dir="ltr">{offset+1}–{Math.min(offset+shelfSize,room.total)} / {room.total}</span>:
          <label dir="ltr" title={w('Перейти на сторінку','Перейти на страницу','Jump to page','מעבר לעמוד')}>
            <input data-jump key={page} disabled={busy||!!editor} type="text" inputMode="numeric"
              autoComplete="off" maxLength={String(pages).length} aria-label={w('Сторінка','Страница','Page','עמוד')}
              defaultValue={String(page+1)} onFocus={e=>e.currentTarget.select()}
              onKeyDown={e=>{
                if(e.key==='Escape'&&e.currentTarget.value!==String(page+1)){
                  e.stopPropagation();e.preventDefault();e.currentTarget.value=String(page+1);e.currentTarget.blur()
                }
                if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
              }}
              onBlur={e=>{
                const next=Number(e.currentTarget.value)
                if(!Number.isSafeInteger(next)||next<1||next>pages||busy||editor)e.currentTarget.value=String(page+1)
                else if(next!==page+1)changePage(next-1)
              }}/>
            <span> / {pages}</span>
          </label>}

        <button aria-label={w('Наступні об’єкти','Следующие объекты','Next objects','פריטים הבאים')} disabled={busy||!!editor||page===pages-1} onClick={()=>changePage(page+1)}><ChevronRight/></button>
      </div>}
      <button data-fold aria-label={toggle} title={immersive?toggle+' · E':toggle} aria-keyshortcuts={immersive?'E':undefined} aria-expanded={!folded} onClick={()=>fold(!folded)}>{folded?<ChevronUp/>:<ChevronDown/>}</button>
    </header>
    {/* The pilot and compact reader use the room index. Never mirror full
        private messages or a second set of controls behind a folded view. */}
    {(!folded||!!editor)&&<>
    {dot&&<Thread local={!!s.host} pulse={pulse} pending={room.pending} review={s.queue.stats.review} inbox={inbox} filter={filter} busy={busy||!!editor}/>}
    {dot&&<FocusCard focus={focus}/>}
    {dot&&!inbox&&!focus.run&&<FocusActions focus={focus} open={()=>{dismiss();focus.start()}} owner={s.user.role==='owner'} disabled={busy}/>}
    <div className="cw-body" ref={list} data-list={area}>
      {!!room.stats.length&&<div className="cw-statline">{room.stats.map((line,i)=><span key={line} data-zero={room.zeros[i]}
          data-pin={room.zeros[i]&&room.zeros[i]===room.highlight||undefined}>{line}</span>)}</div>}
      {rows.map((entry,local)=>{
        const i=local+offset
        const {question:q}=entry
        const jump=q&&sideThread&&threadTarget(q,s.user.role)
        const caption=<><span aria-hidden="true" className="cw-order">{i+1}</span><bdi>{entry.title}</bdi></>
        const unavailable=!!editor||busy
        const choose=()=>{if(!unavailable){pick(entry);say('')}}
        return entry.recipient?<button type="button" className="cw-person" key={entry.key} disabled={unavailable}
          data-row={i} aria-pressed={entry.recipient===to} onClick={choose}><MessagesSquare/><bdi>{entry.title}</bdi>{entry.detail&&<small>{entry.detail}</small>}</button>:
          <article data-row={i} tabIndex={-1} key={entry.key} data-picked={i===cursor||undefined}
            data-orbit-slot={immersive&&!room.pair&&!unavailable?local:undefined}>
            {q&&jump?<button className="cw-record" data-thread-jump title={w('Показати в треді','Показать в треде','Show in thread','הצגה בשיחה')}
                type="button" disabled={unavailable} onClick={choose} aria-pressed={i===cursor}>
              {caption}
              <small>{localReceipt(q,w)??(q.status==='open'?w('У черзі','В очереди','Queued','בתור'):
                q.applied?w('Збережено','Сохранено','Saved','נשמר'):q.proposal?w('На перевірку','На проверку','For review','לבדיקה'):
                w('Відповідь','Ответ','Reply','תשובה'))}</small><ArrowLeft/>
            </button>:entry.mate?<div className="cw-pair" data-side={i===cursor?room.slot:undefined}>
              <span className="cw-order" aria-hidden="true">{i+1}</span>
              <button type="button" aria-pressed={i===cursor&&room.slot===0} disabled={unavailable} onClick={choose}>
                <bdi>A · {entry.title}</bdi>
              </button>
              <span>{room.link==='blocks'?w('чекає на','ждёт','waits for','ממתין ל'):w('частина','часть','part of','חלק מתוך')}</span>
              <button type="button" aria-pressed={i===cursor&&room.slot===1} disabled={unavailable} onClick={()=>{pick(entry,true);say('')}}>
                <bdi>B · {entry.mate.title}</bdi>
              </button>
            </div>:<button type="button" className="cw-record" disabled={unavailable} onClick={choose} aria-pressed={i===cursor}>
              {caption}
              {entry.note&&<span className="cw-origin" dir="auto">{entry.note}</span>}
              {entry.detail&&area!=='standards'&&<small><bdi>{entry.detail}</bdi></small>}
            </button>}
            {immersive&&!folded&&i===cursor&&entry.task&&room.picked?.task===entry.task&&!unavailable&&<TaskKey open={()=>editTask(entry.task!)}/>}
            {entry.detail&&area==='standards'&&<p>{entry.detail}</p>}
            {q&&!jump&&(s.host?<LocalDelivery q={q} s={s} pending={request} locked={busy||!!editor||unavailable}
              working={working} reload={reload}/>:<Receipt q={q} trail={q.proposal?.type==='task'&&q.applied?.id?s.trails.get(q.applied.id):undefined}/>)}
            {q?.answer&&!jump&&<p dir="auto">{q.answer}</p>}
            {q?.proposal&&!jump&&<Draft editor={editor} edit={setEditor} q={q} s={s} busy={busy} working={working} reload={reload} drafting={drafting} completed={completed}/>}
          </article>
      })}
      {(task||area==='expenses'||area==='finance')&&!s.plan.totals&&s.plan.truncated&&<small>{w('Показано частину записів','Показана часть записей','Partial list','רשימה חלקית')}</small>}
      {reading==='reading'?<LoaderCircle className="cw-spin"/>:reading==='error'?
        <button onClick={room.refresh}><RefreshCw/>{w('Повторити запит','Повторить запрос','Retry request','ניסיון חוזר')}</button>:
        !rows.length&&!room.stats.length&&<p>{!dot||inbox||s.host?empty:w('Твоя приватна черга Dot порожня.','Твоя личная очередь Dot пуста.','Your private Dot queue is empty.','תור Dot הפרטי שלך ריק.')}</p>}
    </div>
    {(dot&&!sideThread||task||area==='team'&&target)&&<form onSubmit={submit}>
      {dot&&s.host&&<div className="cw-send-options"><small role="status">{runCounts(s,w)}</small>
        {s.host.model&&<label className="cw-share"><input type="checkbox" checked={context} disabled={busy} onChange={e=>share(e.target.checked)}/>
          {w('Додати мої показники','Добавить мои показатели','Include my counts','צירוף הנתונים שלי')}</label>}</div>}
      {dot&&!s.host&&<div className="cw-send-options"><label className="cw-share"><input type="checkbox" checked={context} disabled={busy} onChange={e=>share(e.target.checked)}/>
        {w('Додати контекст роботи до цього запиту','Добавить контекст работы к запросу','Include work context for this request','הוספת הקשר העבודה לבקשה זו')}</label>
        {dotChannel.result?.assist&&<label className="cw-share" title={w('Лише цей запит','Только этот запрос','Only this question','הבקשה הזו בלבד')}>
          <input type="checkbox" checked={withDot} disabled={busy} onChange={e=>forward(e.target.checked)}/>{w('Відповідь Dot','Ответ Dot','Dot reply','תשובת Dot')}</label>}
        <DotChannel state={dotChannel} locale={locale} counter={room.pending} peek={peek} compact/></div>}
      {badPeriod&&<small role="status" dir="ltr">/activity 15m · 1h · 8h · 24h</small>}
      {probe.hint}
      {target&&<small>{w('Кому','Кому','To','אל')} · <bdi>{target.name}</bdi></small>}
      <label><input value={value} placeholder={placeholder} aria-label={placeholder} autoComplete="off" disabled={busy}
        maxLength={task?160:3200} onChange={e=>{update(e.target.value);say('')}}/>
      <button type="submit" disabled={!value.trim()||busy||badPeriod} title={go} aria-label={go}>{busy?<LoaderCircle className="cw-spin"/>:<ArrowUp/>}</button></label>
    </form>}
    </>}
    {compute.dialog}
    {notice&&<p role="status">{notice}</p>}</div>
  </dialog>
}
