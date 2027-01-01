import type {Scope} from './route'
import {type CSSProperties} from 'react'
import {ArrowUpRight,Trophy,Box,ChartNoAxesCombined,Check,MessagesSquare,Plus,Minus,TrendingDown,TrendingUp} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {ActivitySelector} from '../HistoryPages'
import {periods} from '../work-log'
import {visibleChannels,type Snapshot,type Channel} from '../cloud'
import {boardChoices,boardPrompt,channels,tones,useBoard,type Discuss,type Board,type ProjectionRequest,type Log} from '../orbit/board-data'
import {resultsOf} from '../orbit/personal'
import {Overview} from './Overview'
import {Details,type Selection} from './Details'
import {Filter,Waiting} from './elements'

export type BoardEvents=Omit<Selection,'start'>&{discuss:Discuss;openReport:(v:ProjectionRequest)=>void;drill:(id:Board,index:number,c:Channel)=>void}
type Reports={s:Snapshot;log:Log;initial:Scope;spatial:boolean;remember:(b:Scope)=>void}&BoardEvents&Selection&{add:()=>void;level?:()=>void}
export function Boards(props:Reports){
  const {s,initial,remember}=props
  const {locale}=useI18n(),w=words(locale),choices=boardChoices(s,w)
  const picked=initial.board??(s.user.role==='buyer'?'traffic':s.user.role==='finance'?'finance':'plan')
  const networks=visibleChannels(s)
  const preferred=initial.channel??'meta'
  const channel=networks.includes(preferred)?preferred:networks[0]??'meta'
  const [id,title]=choices.find(([id])=>id===picked)??choices[0]
  const all:'overview'='overview'
  const overview=w('Огляд','Обзор','Overview','סקירה')
  const select=(board:Board|'overview')=>remember(board===all?{overview:true,channel}:
    {board,metric:board==='activity'?-1:0,channel:board==='traffic'?channel:undefined})
  return <div className="wd-reports">
    <Filter<Board|'overview'> items={[[all,overview],...choices]} current={initial.overview?all:id} onChange={select}/>
    {initial.overview?<Overview {...props} channel={channel} choices={choices} preferred={id}/>:
      <ReportPanel {...props} id={id} title={title} channel={channel} networks={networks}/>}
  </div>
}

function ReportPanel({s,log,level,initial,discuss,openReport,drill,spatial,remember,task,contact,start,add,id,title,channel,networks}:Reports&
  {id:Board;title:string;channel:Channel;networks:Channel[]}){
  const {locale}=useI18n(),w=words(locale)
  const pointer=initial.metric??(id==='activity'?-1:0)
  const choose=(metric:number)=>remember({board:id,channel:id==='traffic'?channel:undefined,metric})
  const model=useBoard(s,id,channel,pointer,log,locale)
  const {format,hasData,ceiling,rows,subtitle,chosen,problem,label,note,retry}=model
  const choice={board:id,channel,metric:pointer}
  const wins=(id==='wins'||id==='plan')?resultsOf(s.plan.progress):undefined
  const draft=boardPrompt(locale,choice,title,model,log)
  const scopes=id==='activity'&&<div className="wd-range">
    <ActivitySelector log={log} locale={locale} label={label}/>
    <button type="button" className="wd-button" data-all-activity aria-pressed={pointer===-1} onClick={()=>choose(-1)}>
      {w('Усі події','Все события','All events','כל הפעולות')}</button>
    <div className="wd-filter" dir="ltr">{periods.map((m,i)=><button type="button" key={m} aria-pressed={m===log.period}
      onClick={()=>{choose(-1);log.range(m)}}>{['15 min','1 h','8 h','24 h'][i]}</button>)}</div>
  </div>
  return <div className="wd-report" data-report-table={id}>
      <div className="wd-summary">
        <div><h2>{title}</h2><p>{subtitle}</p></div>
        <div className="wd-board-steps">
        {id==='plan'&&<button type="button" className="wd-button" data-new-from-board onClick={add}>
          <Plus/>{w('Додати завдання','Добавить задачу','Add task','הוספת משימה')}</button>}
        {spatial&&<button className="wd-button" data-project={id} onClick={()=>openReport({...choice,metric:Math.max(pointer,0),lens:'orbit'})}>
          <Box/>{w('Показати в 3D','Показать в 3D','View in 3D','תצוגת תלת ממד')}</button>}
        </div>
      </div>
      {scopes}
      {id==='traffic'&&<Filter items={networks.map(c=>[c,channels[c]] as [Channel,string])} current={channel} onChange={c=>remember({board:id,channel:c,metric:0})}/>}
      {hasData?<><div className="wd-bars">
        {rows.map(({name,amount,before},i)=>{
          const delta=before===undefined?undefined:amount-before,Icon=delta===0?Minus:delta&&delta>0?TrendingUp:TrendingDown
          return <button className="wd-series" data-metric={i} style={{'--tone':tones[i%tones.length]} as CSSProperties}
            key={name} onClick={()=>choose(i)} aria-pressed={i===pointer}>
            <span>{name}{i===pointer&&<Check/>}</span>
            <strong dir="ltr">{format(amount)}</strong>
            <i aria-hidden><i style={{width:amount*100/ceiling+'%'}}/></i>
            {id==='wins'&&wins&&<small><bdi dir="ltr">{format(wins.periods[i].xp)} XP</bdi></small>}
            {delta!==undefined&&<small dir="ltr"><Icon/>{delta>0?'+':''}{format(delta)}</small>}
          </button>
        })}
      </div>
      <footer className="wd-summary"><div aria-live="polite">
        <b><ChartNoAxesCombined/>{chosen.name} · {format(chosen.amount)}</b><p>{note}</p></div>
        <div className="wd-board-steps">
          {id==='plan'&&wins&&<button type="button" className="wd-button" data-visit-wins onClick={()=>remember({board:'wins',metric:0})}>
            <Trophy/>{w('Мої результати','Мои результаты','My results','התוצאות שלי')}</button>}
          {draft&&<button type="button" className="wd-button" data-discuss={id} onClick={()=>discuss(choice,draft)}>
            <MessagesSquare/>{w('Обговорити','Обсудить','Discuss','לדיון')}</button>}
          <button type="button" data-drill={id} className="wd-button" onClick={()=>drill(id,pointer,channel)}>
          {id==='wins'?w('До завдань','К задачам','Go to tasks','למשימות'):id==='activity'?w('Журнал','Журнал','Activity log','יומן'):w('До розділу','В раздел','Open section','למדור')}<ArrowUpRight/>
          </button>
        </div>
      </footer>
        <Details key={id+':'+pointer+':'+channel+(id==='activity'?':'+log.filter+':'+log.period:'')} s={s} board={id} channel={channel} index={pointer} log={log} model={model}
          task={task} contact={contact} start={start} level={level}/>
      </>:<Waiting retry={problem&&retry}/>}
  </div>
}
