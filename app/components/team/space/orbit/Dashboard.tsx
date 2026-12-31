import {useEffect,useState,type CSSProperties} from 'react'
import {Activity,ArrowUpRight,ChartNoAxesCombined,MessagesSquare,RefreshCw} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import {periods} from '../work-log'
import {ActivitySelector} from '../HistoryPages'
import type {Channel,Snapshot} from '../cloud'
import type {Area} from '../activity'
import {OrbitWindow} from './window'
import {Angles,type Renderer} from './Hologram'
import {Columns} from './Columns'
import type {Lens} from './projector'
import type {Sound} from './acoustics'
import {visibleChannels} from '../cloud'
import {boardChoices,boardPrompt,channels,tones,useBoard,type Discuss,type ProjectionChoice,type Board,type ProjectionRequest,type Log} from './board-data'
export type {Board,ProjectionRequest} from './board-data'
import './dashboard.css'

type Props={snapshot:Snapshot;stage:Renderer;log:Log;area?:Area;requested?:ProjectionRequest;close:(from:ProjectionChoice)=>void;discuss:Discuss;sound:(effect:Sound)=>void;
  jump:(board:Board,index:number,channel:Channel)=>void}

export function Dashboard({snapshot,stage,log,area,requested,close,discuss,sound,jump}:Props){
  const {locale}=useI18n(),w=words(locale)
  const {user}=snapshot
  const choices=boardChoices(snapshot,w),networks=visibleChannels(snapshot)
  const [selection,select]=useState<Board>(()=>requested?.board??choices.find(([id])=>area===id)?.[0]??(area==='team'?'activity':!area&&user.role==='buyer'?'traffic':'plan'))
  const [pointer,focus]=useState(requested?.metric??0)
  const [lens,angle]=useState<Lens>(requested?.lens??'orbit')
  const [preferred,filter]=useState<Channel>(requested?.channel??'meta')
  const board=choices.find(([id])=>id===selection)?.[0]??'plan'
  const channel=networks.includes(preferred)?preferred:networks[0]??'meta'
  useEffect(()=>{
    // Preserve the projection/camera between instructions in the same scene.
    if(!requested)return
    select(requested.board);angle(requested.lens);filter(requested.channel);focus(requested.metric??0)
  },[requested])
  const model=useBoard(snapshot,board,channel,pointer,log,locale)
  const {rows,chosen,hasData,subtitle,note,format,label,remote,problem,retry}=model
  const selected={board,channel,metric:pointer}
  const draft=boardPrompt(locale,selected,choices.find(([id])=>id===board)?.[1]??board,model,log)
  useEffect(()=>{
    document.querySelector<HTMLElement>('.orb-window[data-window=dashboard] [data-board][aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[board])
  const choose=(i:number)=>{focus(i);sound('snap')}
  const description=board==='activity'?w('Журнал подій','Журнал событий','Activity log','יומן פעילות'):
    board==='plan'||board==='wins'?w('До завдань','К задачам','Go to tasks','למשימות'):
    board==='dot'?w('Відкрити Dot','Открыть Dot','Open Dot','פתיחת Dot'):
    w('До кімнати','В комнату','Enter room','כניסה לחדר')
  const discussMetric=w('Обговорити показник','Обсудить показатель','Discuss metric','דיון בנתון')
  const title=w('Дашборди','Дашборды','Dashboards','לוחות בקרה')
  return <OrbitWindow name="dashboard" title={title} icon={ChartNoAxesCombined} close={()=>close(selected)}
    tools={<Angles lens={lens} onChange={v=>{angle(v);sound('glass')}}/>}>
    <div className="orb-roll" data-report={board} data-angle={lens} data-source={board==='traffic'?channel:undefined}>
      <div className="orb-tabs" role="group" aria-label={title}>
        {choices.map(([id,text])=><button type="button" key={id} aria-pressed={id===board} data-board={id}
          onClick={()=>{select(id);focus(0);sound('link')}}>{text}</button>)}
      </div>
      <div className="orb-scale">
        {board==='activity'&&<>
          <ActivitySelector log={log} locale={locale} label={label}/>
          <div className="orb-tabs" dir="ltr">
            {periods.map((m,i)=><button type="button" key={m} aria-pressed={m===log.period} data-span={m}
                onClick={()=>log.range(m)}>{['15 min','1 h','8 h','24 h'][i]}</button>)}
          </div>
        </>}
        {board==='traffic'&&<div className="orb-tabs" dir="ltr">
          {networks.map(c=><button type="button" key={c} aria-pressed={channel===c}
            data-net={c} onClick={()=>{filter(c);sound('snap')}}>{channels[c]}</button>)}
        </div>}
        {board!=='activity'&&<bdi>{subtitle}</bdi>}
        {remote&&<button type="button" className="orb-sync" aria-label={w('Оновити','Обновить','Refresh','רענון')}
          onClick={()=>retry()}><RefreshCw/></button>}
      </div>
    </div>
    {hasData?<Columns stage={stage} model={model} pointer={pointer} lens={lens} choose={choose} progress={snapshot.plan.progress}
      label={discussMetric} ask={draft&&!problem?()=>discuss(selected,draft):undefined}/>:<div className="orb-nodata" role="status">{problem||rows.length?
      <><span>{w('Немає підтверджених даних','Нет подтверждённых данных','Verified data unavailable','אין נתונים מאומתים')}</span>
      <button type="button" className="orb-action" onClick={()=>retry()}><RefreshCw/>
      {w('Повторити','Повторить','Try again','ניסיון חוזר')}</button></>:
      <><Activity/>{w('Оновлюю дані…','Обновляю данные…','Reading data…','טוען נתונים…')}</>}</div>}
    <div className="orb-foot">
      {hasData&&<>
        <div className="orb-legend" style={{'--n':rows.length} as CSSProperties}>
          {rows.map(({name,amount},i)=><button type="button" style={{'--tone':tones[i]} as CSSProperties}
            key={i} data-metric={i} aria-pressed={i===pointer} onClick={()=>choose(i)}>
            <span>{name}</span><bdi>{format(amount)}</bdi>
          </button>)}
        </div>
        <div className="orb-line orb-jump">
          <div aria-live="polite">
            <h2><bdi>{board==='activity'?subtitle:chosen.name+' · '+format(chosen.amount)}</bdi></h2>
            {note&&<p><bdi>{note}</bdi></p>}
          </div>
          <div className="orb-next">
            {draft&&<button type="button" className="orb-action" data-discuss={board}
              aria-label={discussMetric}
              onClick={()=>discuss(selected,draft)}><MessagesSquare/><span>{w('Обговорити','Обсудить','Discuss','לדיון')}</span></button>}
            <button type="button" className="orb-action" data-primary data-drill={board}
              onClick={()=>jump(board,pointer,channel)}>{description}<ArrowUpRight/></button>
          </div>
        </div>
      </>}
    </div>
  </OrbitWindow>
}
