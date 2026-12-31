import type {CSSProperties} from 'react'
import {Activity,ArrowUpRight,BookOpen,Box,ChartNoAxesCombined,CheckSquare,ChevronDown,ContactRound,Trophy,GitBranch,Plus,Sparkles,UsersRound,Wallet} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {subjectTitle} from '../HistoryPages'
import {visibleChannels,type Snapshot,type Channel,type Task} from '../cloud'
import {channels,tones,useBoard,type Board,type ProjectionRequest,type Log} from '../orbit/board-data'
import {LevelPilot} from './ThreadStart'
import {firstMine} from './direct'
import {Waiting} from './elements'
import type {Desktop,Scope} from './route'
import {ServiceStrip} from '../../store/ServiceStrip'
import './overview.css'

type Props={
  start:(destination:Desktop)=>void;s:Snapshot;log:Log;channel:Channel;choices:[Board,string][];preferred:Board
  remember:(scope:Scope)=>void;openReport:(v:ProjectionRequest)=>void;spatial:boolean
  add:()=>void;level?:()=>void;task:(t:Task)=>void
}

const icons={plan:CheckSquare,wins:Trophy,activity:Activity,dot:Sparkles,team:UsersRound,links:GitBranch,
  traffic:ChartNoAxesCombined,leads:ContactRound,finance:Wallet,expenses:Wallet,standards:BookOpen}

function Priority({s,remember,task,add,level,choices}:Props){
  const {locale}=useI18n(),w=words(locale)
  const tasks=choices.some(([id])=>id==='plan')
  const mine=tasks&&firstMine(s.plan.tasks)
  const step=s.queue.stats.review?
    {key:'review',title:w('Перевірити відповіді Dot','Проверить ответы Dot','Review Dot replies','בדיקת תשובות Dot'),open:()=>remember({board:'dot',metric:1})}:
    tasks&&s.plan.work?.blocked?
    {key:'blocked',title:w('Розібрати перешкоди','Разобрать блокеры','Review blocked tasks','בדיקת משימות חסומות'),open:()=>remember({board:'plan',metric:2})}:
    choices.some(([id])=>id==='team')&&s.floor.peers.some(p=>p.unread)?
    {key:'unread',title:w('Відкрити непрочитані чати','Открыть непрочитанные чаты','Open unread chats','פתיחת שיחות שלא נקראו'),open:()=>remember({board:'team',metric:1})}:
    mine?{key:'task',title:mine.title,open:()=>task(mine)}:
    tasks?{key:'add',title:w('Додати завдання','Добавить задачу','Add task','הוספת משימה'),open:add}:
    {key:'activity',title:w('Переглянути активність','Посмотреть активность','View activity','צפייה בפעילות'),open:()=>remember({board:'activity',metric:-1})}
  return <div className="wd-priority">
    <LevelPilot s={s} level={level}/>
    <div><small>{w('Наступний крок','Следующий шаг','Up next','השלב הבא')}</small>
      <button type="button" onClick={step.open} data-priority-step={step.key}>
        <bdi dir="auto">{step.title}</bdi>{step.key==='add'?<Plus/>:<ArrowUpRight/>}
      </button>
    </div>
  </div>
}

// Each row owns just its existing board subscription. This entire view
// unmounts on drill-down. Never combine overlapping counts or ad channels.
function Line({s,log,channel,remember,openReport,spatial,id,title}:Props&{id:Board;title:string}){
  const {locale}=useI18n(),w=words(locale),Icon=icons[id]
  const model=useBoard(s,id,channel,id==='activity'?-1:0,log,locale)
  const networks=id==='traffic'?visibleChannels(s):[]
  const more=id==='activity'?[subjectTitle(log,locale,model.label),log.period===15?'15 min':log.period/60+' h',model.subtitle].filter(Boolean).join(' · '):
    id==='finance'||id==='expenses'?model.note:id==='traffic'?model.note:model.subtitle
  const choose=(metric:number)=>remember({board:id,metric,channel:id==='traffic'?channel:undefined})
  return <section className="wd-ledger-line" data-overview-row={id} aria-label={title}>
    <div className="wd-ledger-name">
      <button type="button" onClick={()=>choose(id==='activity'?-1:0)} data-open-board={id}>
        <Icon aria-hidden/><bdi>{title}</bdi>
      </button>
      {more&&<small>{more}</small>}
      {networks.length>0&&<label>
        <select value={channel} aria-label={w('Канал трафіку','Канал трафика','Traffic channel','ערוץ תנועה')}
          onChange={e=>{
            const selected=networks.find(c=>c===e.target.value)
            if(selected)remember({overview:true,channel:selected})
          }}>
          {networks.map(c=><option key={c} value={c}>{channels[c]}</option>)}
        </select><ChevronDown aria-hidden/>
      </label>}
    </div>
    {model.hasData&&!model.problem?<div className="wd-ledger-values" style={{'--cells':model.rows.length} as CSSProperties}>
      {model.rows.map(({name,amount,before},i)=>{
        const delta=before===undefined?undefined:amount-before
        return <button type="button" key={name} data-entry={i} style={{'--tone':tones[i%tones.length]} as CSSProperties}
          onClick={()=>choose(i)}>
          <span>{name}</span>
          <strong><bdi dir="ltr">{model.format(amount)}</bdi>
            {delta!==undefined&&<small dir="ltr" title={w('Зміна проти вчора на цю годину','Изменение ко вчера на это время','Change vs yesterday at the same time','שינוי לעומת אתמול באותה שעה')}>{delta>0?'+':''}{model.format(delta)}</small>}
          </strong>
          <i aria-hidden><i style={{width:amount*100/model.ceiling+'%'}}/></i>
        </button>
      })}
    </div>:<Waiting retry={model.problem&&model.retry}/>}
    {spatial&&<button type="button" className="wd-ledger-project" data-project={id}
      title={w('Показати в 3D','Показать в 3D','View in 3D','תצוגת תלת ממד')+' · '+title}
      onClick={()=>openReport({board:id,channel,lens:'orbit',metric:0})}><Box aria-hidden/></button>}
  </section>
}

export function Overview(props:Props){
  const {preferred,choices}=props
  const sorted=[...choices.filter(([id])=>id===preferred),...choices.filter(([id])=>id!==preferred)]
  return <div className="wd-overview" data-overview>
    <Priority {...props}/>
    {props.s.host?.addons&&props.s.user.role==='owner'&&<ServiceStrip key={props.s.user.packageTag} select={service=>props.start({page:'connectors',service})}/>}
    {sorted.map(([id,title])=><Line key={id} {...props} id={id} title={title}/>)}
  </div>
}
