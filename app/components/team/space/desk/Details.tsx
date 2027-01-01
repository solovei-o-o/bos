import {useState,type ReactNode} from 'react'
import {ArrowUpRight,BookOpen,CalendarCheck,ChevronDown,ChevronLeft,ChevronRight,ClipboardCheck,FileText,Inbox,MessageSquare,UserRound} from 'lucide-react'
import {words,type Language} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Channel,Report,Snapshot,Task} from '../cloud'
import {useRoom,type Entry} from '../room'
import {script} from '../script'
import {threadOf,permit} from '../orbit/conversations'
import {boardArea,boardScope,type Board,type Log,type useBoard} from '../orbit/board-data'
import {WorkWeek} from './WorkWeek'
import {Waiting} from './elements'
import type {Desktop} from './route'

export type Selection={start:(page:Desktop)=>void;task:(t:Task)=>void;contact:(id:string)=>void}
type Model=ReturnType<typeof useBoard>
type DetailProps=Selection&{level?:()=>void;s:Snapshot;board:Board;index:number;model:Model;log:Log;channel:Channel}
type Translate=ReturnType<typeof words>
function Line({children,onSelect}:{children:ReactNode;onSelect?:()=>void}){
  return onSelect?<button type="button" className="wd-detail" onClick={onSelect}>{children}<ArrowUpRight/></button>:
    <div className="wd-detail">{children}</div>
}
function Steps({page,pages,move,w}:{page:number;pages:number;move:(p:number)=>void;w:Translate}){
  if(pages<2)return null
  return <div className="wd-more">
    <button className="wd-icon" disabled={!page} type="button" aria-label={w('Попередня','Предыдущая','Previous','הקודם')} onClick={()=>move(page-1)}><ChevronLeft/></button>
    <bdi dir="ltr">{page+1} / {pages}</bdi>
    <button className="wd-icon" disabled={page+1>=pages} type="button" aria-label={w('Наступна','Следующая','Next','הבא')} onClick={()=>move(page+1)}><ChevronRight/></button>
  </div>
}
function Activity({log,index,w,locale}:{log:Log;index:number;w:Translate;locale:Language}){
  const [offset,set]=useState(0)
  const key=['agent','committed','navigation','declared'][index]
  const present=script(w)
  const time=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  const rows=(log.live.data?.recent??[]).filter(e=>index===-1||key===(e.event.startsWith('agent.')?'agent':e.source==='server'?'committed':e.source==='declared'?'declared':'navigation'))
  const pages=Math.ceil(rows.length/5),page=Math.max(0,Math.min(offset,pages-1))
  return <>
    <p className="wd-note">{w('Останні події у вибраному проміжку','Последние события за выбранный период','Latest activity in this window','פעילות אחרונה בחלון הזמן')} · {rows.length}</p>
    {rows.slice(page*5,page*5+5).map(e=>{
      const {name,Icon,message,origin}=present.line(e)
      return <Line key={e.seq}><Icon/><span><bdi>{message}</bdi><small><bdi>{name}</bdi> · {origin}</small></span><time dir="ltr">{time.format(e.at)}</time></Line>
    })}
    {!rows.length&&<p className="wd-note">{w('Попередні події є у журналі.','Предыдущие события доступны в журнале.','See earlier activity in the log.','פעילות קודמת זמינה ביומן.')}</p>}
    <Steps page={page} pages={pages} move={set} w={w}/>
  </>
}
function Guide({r,index}:{r:Report;index:number}){
  return <>{r.sections.filter(v=>v.kind===(index?'process':'principle')).map(({title,summary},i)=>
    <details key={i} className="wd-extract"><summary className="wd-detail"><BookOpen/><span>{title}</span><ChevronDown/></summary><p dir="auto">{summary}</p></details>)}</>
}
const number=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
function Breakdown({model,w,locale,board,index}:{model:Model;w:Translate;locale:Language;board:Board;index:number}){
  const {report:r,format,rows}=model
  if(!r)return null
  const stats=(items:[string,number|undefined][])=>items.map(([name,total])=>!number(total)?null:
    <Line key={name}><CalendarCheck/><span>{name}</span><b>{format(total)}</b></Line>)
  if(board==='leads'){
    const a=r.today
    return <>
      <div className="wd-compare">
        <p>{w('До цього часу, UTC','К этому часу, UTC','At the same time, UTC','עד שעה זו, UTC')}</p>
        <span>{w('Учора','Вчера','Yesterday','אתמול')}</span><span>{w('Сьогодні','Сегодня','Today','היום')}</span><span>Δ</span>
      </div>
      {rows.map(({name,before,amount},i)=>{
        if(!number(before))return null
        const delta=amount-before
        return <div className="wd-compare" key={name} data-active={index===i||undefined}>
          <b>{name}</b><span>{format(before)}</span><span>{format(amount)}</span><bdi dir="ltr">{delta>0?'+':''}{format(delta)}</bdi>
        </div>
      })}
      <p className="wd-note">{w('Потребують уваги','Требуют внимания','Needs attention','דורש תשומת לב')}</p>
      {stats([[w('Чекають першого дзвінка','Ждут первого звонка','Awaiting first call','ממתינים לשיחה ראשונה'),a.waiting],
        [w('Передзвонити','Перезвонить','Callbacks','שיחות חוזרות'),a.callbacks],
        [w('Без відповідального','Без ответственного','Unassigned','ללא שיוך'),a.unassigned],
        [w('Дублікати','Дубликаты','Duplicates','כפילויות'),a.duplicates]])}
    </>
  }
  // Submitted leads form a cohort. Do not divide events from an unrelated
  // closing window by submissions or imply a percentage for an empty period.
  const part=(name:string,n?:number)=>number(n)&&<Line><ClipboardCheck/><span>{name}</span><b>{format(n)}</b>
    <bdi dir="ltr">{r.submitted>0&&n<=r.submitted?new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2}).format(n/r.submitted):'—'}</bdi></Line>
  return <>
    {stats([[w('Кампанії','Кампании','Campaigns','קמפיינים'),r.campaigns]])}
    <p className="wd-note">{w('Результати заявок, отриманих у цьому періоді','Результаты заявок за этот период','Outcomes for submissions in this period','תוצאות של פניות בתקופה זו')} · {format(r.submitted)}</p>
    {part(w('Підтверджено','Подтверждено','Confirmed','אושרו'),r.confirmedFromSubmitted)}
    {part(w('Продано','Продано','Sold','נמכרו'),r.soldFromSubmitted)}
  </>
}
function Records({s,board,index,channel,contact,task,start}:DetailProps){
  const {locale}=useI18n(),w=words(locale)
  const area=boardArea(board)
  const room=useRoom(s,area,board==='dot'&&index===0,'',boardScope(board,index,channel),true)
  const select=(v:Entry)=>{
    if(v.task)return ()=>task(v.task!)
    if(v.recipient)return ()=>contact(v.recipient!)
    if(v.question){
      const {room,thread}=threadOf(v.question)
      if(permit(room,s.user.role))return ()=>start({page:'thread',room,thread})
    }
  }
  if(room.reading==='reading'||room.reading==='error')return <Waiting retry={room.reading==='error'&&room.refresh}/>
  return <>
    {room.rows.map(item=>{
      const Icon=item.question?MessageSquare:item.recipient?UserRound:item.kind==='cost'?FileText:ClipboardCheck
      return <Line key={item.key} onSelect={select(item)}>
        <Icon/><span><bdi>{item.title}</bdi>{item.note&&<small dir="auto">{item.note}</small>}</span>
        {item.detail&&<small dir="auto">{item.detail}</small>}
      </Line>
    })}
    <Steps page={room.page} pages={room.pages} move={room.turn} w={w}/>
  </>
}
export function Details(props:DetailProps){
  const {board,index,model,log}=props
  const {locale}=useI18n(),w=words(locale)
  const {report:r,chosen}=model
  return <section className="wd-detail-list" data-breakdown={board} aria-label={chosen.name}>
    {board==='wins'?<WorkWeek s={props.s} level={props.level} index={index}/>:
      board==='traffic'||board==='leads'?<Breakdown model={model} w={w} locale={locale} board={board} index={index}/>:
      chosen.amount===0?<p className="wd-note"><Inbox/>{w('У цій категорії записів немає','В этой категории записей нет','No records in this category','אין רשומות בקטגוריה זו')}</p>:
        board==='activity'?<Activity log={log} w={w} index={index} locale={locale}/>:
          board==='standards'&&r?<Guide r={r} index={index}/>:<Records {...props}/>}
  </section>
}
