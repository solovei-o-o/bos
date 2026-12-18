'use client'
import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUpRight,Check,ChevronRight,ClipboardCheck,History,LoaderCircle,Pause,Play,RotateCcw,
  Send,ShieldCheck,Sparkles,Star,Trash2} from 'lucide-react'
import {assistantPath,businessIn} from '../../../lib/assistant'
import {opTopic,opText,type Operation,type Overview,type Resource,type Choice,type Summary} from '../../../lib/operations'
import {words} from '../../../lib/journey'
import {currentLocale} from '../../i18n/core'
import {api} from '../../api'
import {Modal,openLink,send,stamp,State,uid,useAction,useLoad} from '../tools'
import {useFeedback} from '../feedback'
import {showMe} from '../orbit-actions'
import {Pilot} from '../pilot'
import type {Companion} from '../../../lib/astra'
import './desk.css'

export const path=assistantPath+'?operation=work'
export type PickUp={id?:string;text?:string;turn?:string;source?:Resource;business?:'garage'|'adu';history?:boolean}
const ui=()=>words(currentLocale())
export const label=()=>ui()('Доручити','Поручить','Delegate','האצלה')
const log=()=>ui()('Доручення асистенту','Поручения ассистенту','Assistant history','משימות לסייע')
const refresh=()=>window.dispatchEvent(new Event('bos:operation'))
export function useLatest(visible=true){
  const q=useLoad<Overview>(visible?path:null,60000)
  const {revalidate}=q
  useEffect(()=>{
    window.addEventListener('bos:operation',revalidate)
    return ()=>window.removeEventListener('bos:operation',revalidate)
  },[revalidate])
  return q
}
export function Recent({open,row}:{row:Summary;open:(v:PickUp)=>void}){
  const s=opText(currentLocale())
  return <button className="bo-recent" type="button" data-work-resume={row.phase} onClick={()=>open({id:row.id})}>
    {row.rating?<><Star size={15} fill="currentColor"/>{row.rating}</>:<ClipboardCheck size={16}/>}
    <span>{row.title&&<bdi dir="auto">{row.title}</bdi>}<small>{s[row.phase]}</small></span><small>{stamp(row.updated)}</small><ChevronRight size={15}/>
  </button>
}
export function WorkProfile({pilot}:{pilot:Companion}){
  const [pick,open]=useState<PickUp>()
  const q=useLatest(),w=ui(),v=q.data
  if(!v?.count)return null
  return <section className="ym-card ap-section">
    <div className="ym-between"><h2><ClipboardCheck size={18}/>{log()} · {v.count}</h2>
      <button type="button" className="ym-link" onClick={()=>open({history:true})}><History size={16}/>{w('Усі','Все','View all','הכול')}</button>
    </div>
    {v.average!==null&&<small>{w('Середня оцінка серед останніх 20','Средняя оценка среди последних 20','Average rating in the last 20','דירוג ממוצע ב־20 האחרונות')} · {v.average} / 5</small>}
    {v.rows.slice(0,3).map(row=><Recent key={row.id} open={open} row={row}/>)}
    {pick&&<Operations pilot={pilot} initial={pick} close={()=>open(undefined)}/>}
  </section>
}
function Visual({r}:{r:Operation}){
  const {view}=r,w=ui(),chart=view.chart
  const top=Math.max(1,...(chart??[]).map(c=>c.value))
  if(!r.current)return <p role="status" className="ym-warning" data-outdated>{w(
    'Джерело змінилося або час минув. Онови дані перед новим рішенням.',
    'Источник изменился или время прошло. Обнови данные перед новым решением.',
    'The source changed or this window expired. Refresh before deciding.',
    'הנתונים השתנו או שחלף הזמן. יש לרענן לפני החלטה.')}</p>
  return <>
    <div className="bo-figures">{view.figures.map(({value,label})=><div key={label}><bdi dir="ltr">{value}</bdi><small>{label}</small></div>)}</div>
    {chart&&<div className="bo-plot" dir="ltr" role="group" aria-label={opText(r.lang).trend}>
      {chart.map(({value,label},i)=><div key={label} title={label+' · '+value}>
        <b>{value}</b><i style={{height:Math.max(2,45*value/top)}}/><small>{i===chart.length-1?<b>{label.slice(8)}</b>:label.slice(8)}</small>
      </div>)}
    </div>}
    <div className="bo-body" tabIndex={r.source==='model'?0:undefined}>
      {view.lines.map((line,i)=><div key={i} dir="auto">{line}</div>)}
    </div>
    {r.machine&&<div className="bo-tests">
      <div className="ym-row"><ShieldCheck size={16}/>{w('Перевірив асистент','Проверил ассистент','Assistant checked','נבדק על ידי הסייען')} · {stamp(r.machine)}</div>
      <small>{view.checks.join(' · ')}</small>
    </div>}
  </>
}
function Ledger({offset,change,items,open,remove,busy}:{offset:number;change:(n:number)=>void;items:Overview;open:(id:string)=>void;remove:(r:Summary)=>void;busy:boolean}){
  const w=ui()
  return <div className="bo-rows">
    {items.rows.map(row=><div className="ym-row" key={row.id}>
      <Recent row={row} open={()=>open(row.id)}/>
      <button className="ym-icon" data-work-remove disabled={busy} title={w('Стерти','Стереть','Erase','מחיקה')}
        aria-label={w('Стерти','Стереть','Erase','מחיקה')} onClick={()=>remove(row)} type="button"><Trash2 size={15}/></button>
    </div>)}
    {!items.count&&<p>{w('Історія порожня','История пуста','No history yet','ההיסטוריה ריקה')}</p>}
    {(!!offset||items.more)&&<div className="ym-between">
      <button className="ym-btn" disabled={!offset} onClick={()=>change(offset-20)}><ArrowLeft size={15}/>{w('Новіші','Новее','Newer','חדשות')}</button>
      <span>{offset+1} – {offset+items.rows.length} / {items.count}</span>
      <button className="ym-btn" disabled={!items.more} onClick={()=>change(offset+20)}>{w('Старіші','Старее','Older','ישנות')}<ArrowRight size={15}/></button>
    </div>}
  </div>
}
export function Operations({initial,close,pilot,onStarted}:{initial:PickUp;close:()=>void;pilot:Companion;onStarted?:()=>void}){
  const w=ui(),lang=currentLocale(),labels=opText(lang)
  const [history,show]=useState(!!initial.history),[offset,change]=useState(0)
  const [id,select]=useState(initial.id),[stored,draw]=useState<Operation>()
  const [text,edit]=useState(initial.text??''),[source,pick]=useState<Resource|undefined>(initial.source)
  const [business,project]=useState(initial.business)
  const [selection,choose]=useState<Choice>(),[brief,changeBrief]=useState('')
  const [rating,rate]=useState(0),[note,comment]=useState(''),[revision,revise]=useState(false)
  const [taking,drive]=useState(false),[touched,mark]=useState(false)
  const [ticket,newTicket]=useState(()=>({id:uid(),nonce:uid()}))
  const fresh=useLoad<Operation>(id&&!history&&!taking?path+'&id='+id:null,30000)
  const list=useLoad<Overview>(history||!id?path+'&offset='+offset:null)
  const update=()=>{refresh();list.revalidate()}
  const action=useAction(update),{busy}=action
  const {cue}=useFeedback()
  const target=useRef<HTMLDivElement>(null)
  const error=!!fresh.error
  const r=error||history?undefined:stored?.id===id&&stored&&stored.revision>=(fresh.data?.revision??0)?stored:fresh.data
  const inferred=opTopic(text),type=initial.turn?'model':source??(inferred&&list.data?.available.includes(inferred)?inferred:undefined)
  const market=business??businessIn(text)
  const checked=r&&['review','result','rated'].includes(r.phase)
  const runState=r&&['assigned','built'].includes(r.phase)
  const good=r?.phase==='result'||r?.phase==='rated'
  const reset=()=>{mark(false);choose(undefined);changeBrief('');rate(0);comment('');revise(false)}
  const jump=(id?:string,history=false)=>{
    reset();drive(false);draw(undefined);select(id);show(history);action.clear()
    newTicket({id:uid(),nonce:uid()})
  }
  const latest=r?.revision
  const phase=r?.phase
  useEffect(()=>{
    if(!phase||!target.current||document.hidden)return
    const row=target.current
    const token=window.setTimeout(()=>{
      if(!row.isConnected||document.hidden||row.closest('dialog')?.querySelector('textarea:focus,input:focus'))return
      const aim=row.querySelector<HTMLElement>('[data-attention]')??row
      aim.scrollIntoView({block:'nearest'})
      if(['choice','review','result'].includes(phase))showMe('next',{target:aim,local:true})
    },200)
    return ()=>window.clearTimeout(token)
  },[latest,phase])
  function submit(cmd:{action:string;[key:string]:unknown}){
    if(busy)return
    const data=cmd.action==='preview'?{...cmd,...ticket}:{...cmd,id,revision:r?.revision,nonce:uid()}
    void action.run(async()=>{
      try{
        const next=await send<Operation>(path,data)
        reset();draw(next);select(next.id)
        if(cmd.action==='preview')onStarted?.()
        drive(next.current&&(next.phase==='assigned'||next.phase==='built'))
        if(next.phase==='review')cue('saved')
        if(next.phase==='rated'||next.phase==='result')cue('done')
      }catch(e){
        drive(false)
        if([403,404,409].includes((e as {status?:number}).status??0)){
          draw(undefined)
          fresh.retry()
        }
        throw e
      }
    })
  }
  const advance=useEffectEvent(()=>{
    if(!busy&&taking&&runState&&!document.hidden)submit({action:phase==='assigned'?'build':'inspect'})
  })
  useEffect(()=>{
    if(!taking||busy||!runState)return
    // Each step has a server receipt. A second device must explicitly resume.
    const timer=window.setTimeout(advance,phase==='assigned'?540:320)
    document.addEventListener('visibilitychange',advance)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',advance)}
  },[taking,runState,busy,phase])
  function erase(row:Summary){
    if(busy||!confirm(w('Стерти цей запис і оцінку? Робочі документи залишаться.','Стереть запись и оценку? Рабочие документы останутся.',
      'Erase this record and rating? Work documents will remain.','למחוק את הרשומה והדירוג? מסמכי העבודה יישארו.')))return
    void action.run(async()=>{
      await send(path,{action:'forget',id:row.id,revision:row.revision,nonce:uid()})
      if(list.data?.rows.length===1&&offset)change(offset-20)
      jump(undefined,true)
    })
  }
  const timeline=r&&<details className="bo-trail">
    <summary><History size={14}/>{w('Хід роботи','Ход работы','Activity','פעילות')} · {r.trail.length}</summary>
    {r.trail.map((m,i)=><div className="ym-between" key={i}><span>{labels[m.phase]}</span><small>{stamp(m.at)}</small></div>)}
  </details>
  return <Modal title={log()} onClose={close} busy={busy} draft={touched}>
    <div className="bo-work" ref={target} data-op={history?'history':phase??'prompt'}>
      <div className="bo-bar">
        <div className="bo-avatar"><Pilot pilot={pilot} alive joy={good} sad={r?.current===false}/></div>
        <div role="status"><b>{r?labels[r.source]:pilot.name}</b>
          <small>{r?labels[r.phase]:history?log():w('Розберімо задачу','Разберём задачу','Let’s look at your request','נבחן את הבקשה')}</small></div>
        <button className="ym-link" type="button" disabled={busy||touched} data-work-log onClick={()=>jump(undefined,!history)}>
          {history?<><Sparkles size={15}/>{label()}</>:<><History size={15}/>{w('Історія','История','History','היסטוריה')}</>}
        </button>
      </div>
      {(!id||history)&&<State query={list}/>}
      {history&&list.data&&<Ledger offset={offset} change={change} items={list.data} open={jump} remove={erase} busy={busy}/>}
      {!history&&!id&&list.data&&<>
        {!initial.turn&&<label>{w('Питання або завдання','Вопрос или задача','Question or task','שאלה או משימה')}
          <textarea value={text} name="instruction" dir="auto" rows={3} maxLength={900} readOnly={busy}
            onChange={e=>{edit(e.target.value);mark(!!e.target.value)}} placeholder={w('Наприклад, що заважає закрити задачі?','Например, что мешает закрыть задачи?','What’s blocking my tasks?','מה מעכב את המשימות שלי?')}/>
        </label>}
        <div className="bo-picks">
          {!initial.turn&&<label>{w('Джерело','Источник','Source','מקור')}
            <select name="source" value={type??''} disabled={busy} onChange={e=>pick(e.target.value as Resource)}>
              <option value="" disabled>{w('Обери дані','Выбери данные','Choose data','בחירת נתונים')}</option>
              {list.data.available.map(v=><option key={v} value={v}>{labels[v]}</option>)}
            </select></label>}
          {type==='intake'&&<label>{w('Проєкт','Проект','Project','פרויקט')}<select name="market" disabled={busy} value={market??''} onChange={e=>project(e.target.value as 'garage'|'adu')}>
            <option value="" disabled>{w('Обери проєкт','Выбери проект','Choose project','בחירת פרויקט')}</option>
            <option value="garage">Client services</option><option value="adu">Partnerships</option></select></label>}
        </div>
        <p>{initial.turn?w('Звірю запис відповіді й виділю посилання для ручної перевірки.','Сверю запись ответа и выделю ссылки для ручной проверки.',
          'I’ll check the saved answer and extract links for your review.','אבדוק את רשומת התשובה ואציג קישורים לבדיקה.'):
          w('Спочатку покажу дані. Ти обереш, що мені зробити.','Сначала покажу данные. Ты решишь, что мне сделать.',
            'I’ll show the data first. You decide what I do next.','אציג תחילה את הנתונים. הבחירה בצעד הבא בידיך.')}</p>
        <button type="button" className="ym-btn ym-primary" data-preview disabled={busy||!text.trim()||!type||type==='intake'&&!market}
          onClick={()=>submit({action:'preview',source:type,lang,prompt:text.trim(),turn:initial.turn,business:type==='intake'?market:undefined})}>
          <Sparkles size={16}/>{w('Показати варіанти','Показать варианты','Show options','הצגת אפשרויות')}</button>
      </>}
      {!history&&id&&!r&&<State query={fresh}/>}
      {r&&<>
        <div className="bo-question" dir="auto">{r.prompt}</div>
        <div className="bo-meter" aria-hidden>{['choice','assigned','built','review','result','rated'].map(p=>
          <i key={p} data-past={r.trail.slice(r.trail.map(m=>m.phase).lastIndexOf('choice')).some(m=>m.phase===p)}/>)}</div>
        {r.choice&&<div className="ym-between"><b>{labels[r.choice]}</b><small>{stamp(r.trail[0].at)}</small></div>}
        <Visual r={r}/>
        {phase==='choice'&&r.current&&<>
          <div className="bo-choices" data-attention="">
            {r.view.choices.map(c=><button key={c} type="button" className="ym-btn" data-choice={c}
              disabled={busy} aria-pressed={selection===c} onClick={()=>choose(c)}>
              {selection===c?<Check size={15}/>:<ChevronRight size={15}/>}{labels[c]}</button>)}
          </div>
          {selection==='funnel'&&<label>{w('Що змінити у воронці?','Что изменить в воронке?','What should change in the funnel?','מה לשנות במשפך?')}
            <textarea maxLength={900} name="brief" dir="auto" rows={3} readOnly={busy} value={brief}
              onChange={e=>{changeBrief(e.target.value);mark(!!e.target.value)}}
              placeholder={w('Коротка форма, заголовок «Group A door service»','Короткая форма, заголовок «Group A door service»',
                'Short form, headline “Group A door service”','טופס קצר, כותרת “Group A door service”')}/>
            <small>{w('Створю чернетку в студії. Публікація окремо.','Создам черновик в студии. Публикация отдельно.',
              'I’ll save a Studio draft. Publishing is a separate step.','אשמור טיוטה בסטודיו. הפרסום הוא שלב נפרד.')}</small></label>}
          <button className="ym-btn ym-primary" data-assign type="button" disabled={!selection||busy}
            onClick={()=>submit({action:'assign',choice:selection,brief:selection==='funnel'?brief.trim()||r.prompt:undefined})}>
            <Send size={15}/>{label()} · {pilot.name}
          </button>
        </>}
        {(runState||phase==='paused')&&r.current&&<div className="ym-between ym-wrap">
          <div className="ym-row"><span className="bo-light" data-running={taking}/>{phase==='paused'?labels.paused:
            phase==='assigned'?w('Виконання','Выполнение','Execution','ביצוע'):
              w('Повторна звірка','Повторная проверка','Checking the source again','בדיקה חוזרת של המקור')}</div>
          {runState&&<button className="ym-btn" type="button" disabled={busy} data-pause onClick={()=>submit({action:'pause'})}>
            <Pause size={15}/>{w('Пауза','Пауза','Pause','השהיה')}</button>}
          {(!taking||phase==='paused')&&<button className="ym-btn ym-primary" data-resume type="button" disabled={busy}
            onClick={()=>phase==='paused'?submit({action:'resume'}):drive(true)}><Play size={15}/>{w('Продовжити','Продолжить','Resume','המשך')}</button>}
        </div>}
        {r.current&&r.view.link&&checked&&<button data-view-work type="button" className="ym-link" disabled={touched||busy}
          onClick={()=>{close();requestAnimationFrame(()=>openLink(r.view.link!))}}>
          <ArrowUpRight size={15}/>{r.view.draft?w('Перевірити у студії','Проверить в студии','Review in Studio','בדיקה בסטודיו'):
            w('Перейти до джерела','Перейти к источнику','Open source','פתיחת המקור')}</button>}
        {r.current&&phase==='review'&&!revision&&<>
          {r.source==='finance'&&<small>{w('Ти оцінюєш аналіз. Статус запиту та гроші не зміняться.','Ты оцениваешь анализ. Статус запроса и деньги не изменятся.',
            'This accepts the analysis only. Requests and balances stay unchanged.','האישור הוא לניתוח בלבד. הבקשות והיתרות יישארו כפי שהן.')}</small>}
          {r.source==='model'&&<small>{w('Звір посилання та факти самостійно.','Проверь ссылки и факты самостоятельно.',
              'Independently verify the cited sources and claims.','בדקו בעצמכם את המקורות והטענות.')}</small>}
          <div className="bo-review" data-attention="">
            <button type="button" data-approve className="ym-btn ym-primary" disabled={busy||!r.proof}
              onClick={()=>submit({action:'approve',proof:r.proof})}><ClipboardCheck size={16}/>
              {w('Перевірив і приймаю','Проверил и принимаю','Reviewed, accept','בדקתי ואישרתי')}</button>
            <button type="button" className="ym-btn" disabled={busy} data-revise onClick={()=>{edit(r.prompt);revise(true)}}>
              <RotateCcw size={14}/>{w('На доопрацювання','На доработку','Revise','לתיקון')}</button>
          </div>
        </>}
        {(!r.current||revision)&&phase!=='rated'&&<>
          {revision&&r.source!=='model'&&<textarea value={text} maxLength={900} name="revision" dir="auto" rows={3} readOnly={busy}
            onChange={e=>{edit(e.target.value);mark(e.target.value!==r.prompt)}}/>}
          <button type="button" className="ym-btn ym-primary" disabled={busy||revision&&!text.trim()} data-refresh-work
            onClick={()=>submit({action:'revise',prompt:revision?text.trim():undefined})}><RotateCcw size={15}/>
            {w('Оновити й обрати дію','Обновить и выбрать действие','Refresh and choose again','רענון ובחירה מחדש')}</button>
        </>}
        {good&&r.approved&&<div className="bo-verdict">
          <div className="ym-row"><Check size={16}/>{labels.result} · {stamp(r.approved)}</div>
          {r.view.conclusion&&<><b>{w('Висновок','Вывод','Conclusion','מסקנה')} · {pilot.name}</b><p dir="auto">{r.view.conclusion}</p></>}
          {r.rating&&<div className="ym-row bo-score"><Star size={16} fill="currentColor"/><bdi dir="ltr">{r.rating} / 5</bdi></div>}
          {r.comment&&<p dir="auto">{r.comment}</p>}
        </div>}
        {phase==='result'&&<div className="bo-rating" data-attention="">
          <label>{w('Як я впорався?','Как я справился?','How did I do?','איך עבדתי?')}</label>
          <div className="ym-row" role="group" aria-label={labels.rated} dir="ltr">
            {[1,2,3,4,5].map(i=><button type="button" className="ym-icon" key={i} disabled={busy} data-rate={i} aria-pressed={rating===i}
              aria-label={i+' / 5'} onClick={()=>{rate(i);mark(true);cue('tap')}}>
              <Star size={22} fill={i<=rating?'currentColor':'none'}/></button>)}
          </div>
          {rating>0&&<><textarea name="feedback" dir="auto" maxLength={600} rows={2} value={note} readOnly={busy}
              placeholder={w('Що врахувати наступного разу?','Что учесть в следующий раз?','What should I keep in mind next time?','מה כדאי לזכור לפעם הבאה?')}
              onChange={e=>comment(e.target.value)}/>
            <button className="ym-btn ym-primary" type="button" data-save-rating disabled={busy}
              onClick={()=>submit({action:'rate',rating,comment:note.trim()||undefined})}><Check size={15}/>{w('Зберегти оцінку','Сохранить оценку','Save rating','שמירת הדירוג')}</button></>}
        </div>}
        {timeline}
        {phase==='rated'&&<button type="button" className="ym-btn" onClick={close}>{w('До роботи','К работе','Back to work','חזרה לעבודה')}</button>}
      </>}
      {busy&&<div className="ym-row bo-busy" role="status"><LoaderCircle size={15}/>{w('Працюю…','Работаю…','Working…','בעבודה…')}</div>}
      {action.feedback}
    </div>
  </Modal>
}
