'use client'
import {t as copy} from './astra-text'
import {useState} from 'react'
import {CalendarDays,ChevronDown,CircleHelp,Crown,Medal,Orbit,Trophy} from 'lucide-react'
import {ui} from '../i18n/interface'
import type {League} from '../../server/team/astra'
import {dateText,openLink,State,team,useLoad} from './tools'
import {OrbitField,profilePath,useAstra} from './companion'
import {Pilot} from './pilot'
import './arena.css'

type Place=League['standings'][number]
const display=(player:Place)=>player.label==='Власник'?ui('Власник'):player.label
const periodName=(period:League['period'])=>['week','previous'].includes(period.id)?ui(period.title):period.title
const sprintRange=(p:League['period'])=>dateText(p.from)+' – '+dateText(p.to,true)
function Rankings({list}:{list:Place[]}){
  const mine=list.find(p=>p.mine)
  return <section className="ym-card ax-standing">
    <div className="ym-between">
      <h2 className="ym-row"><Medal size={18}/>{ui('Рейтинг команди')}</h2>
      {mine?.rank&&<span className="ax-chip">{ui('Моє місце')} · {mine.rank}</span>}
    </div>
    {list.length?<ol>{list.map(p=><li key={p.key} data-self={p.mine} data-rank={p.rank}>
      <span className="ax-rank">{p.rank===1?<Crown size={19} aria-label={ui('Перше місце')}/>:p.rank??'—'}</span>
      <Pilot pilot={p.pilot} badge={p.badge}/>
      <div className="ax-who">
        <b><bdi>{p.pilot.name}</bdi>{p.mine&&<span>{ui('Ви')}</span>}</b>
        <small><bdi>{display(p)}</bdi></small>
      </div>
      <div className="ax-metric">
        <bdi dir="ltr">{p.done} / {p.total}</bdi>
        <div className="ax-track"><i style={{width:p.ratio+'%'}}/></div>
      </div>
      <div className="ax-points"><bdi dir="ltr">{p.points}</bdi><small>{ui('балів')}</small></div>
    </li>)}</ol>:<p className="ym-empty">{ui('За цей період ще немає командних завдань.')}</p>}
    {!mine&&list.length>0&&<p className="ax-foot">{ui('У цьому заліку у вас ще немає призначених командою завдань.')}</p>}
  </section>
}
function Podium({league,owner}:{league:League;owner:boolean}){
  const {standings,period,weekly}=league
  const top=standings.filter(r=>r.done).slice(0,3)
  const total=standings.reduce((n,p)=>n+p.total,0),done=standings.reduce((n,p)=>n+p.done,0)
  const {query:{data}}=useAstra()
  return <div className="ax-league">
    <div className="ym-stack">
      <section className="ax-space ax-podium">
        <OrbitField/>
        <div className="ax-spec"><span><Trophy size={17}/>{ui(weekly?owner?'Компанія':'Ваш відділ':'Спринт')}</span>
          <span className="ax-date"><CalendarDays size={14}/>{sprintRange(period)}</span></div>
        <h2 dir="auto">{periodName(period)}</h2>
        {top.length?<div className="ax-stars" data-count={top.length}>{top.map((p,i)=>
          <div key={p.key} data-rank={p.rank} className="ax-medalist">
            <div className="ax-pedestal"><Pilot pilot={p.pilot} badge={p.badge} alive level={i===0?2:1}/>
              <span>{p.rank===1&&<Crown size={14}/>} {p.rank}</span></div>
            <bdi>{p.pilot.name}</bdi><small><bdi>{display(p)}</bdi></small>
            <span className="ax-result">{p.points} {ui('балів')}</span>
          </div>)}</div>:<div className="ax-vacant">{data&&<Pilot pilot={data.pilot} badge={data.badge} level={data.progress.level} alive/>}
          <p>{ui('П’єдестал відкриється після першого завершеного командного завдання.')}</p></div>}
        <div className="ax-sprint-total">
          <span>{ui('Виконано командою')}</span><bdi dir="ltr">{done} / {total}</bdi>
          <div className="ax-track"><i style={{width:(total?100*done/total:0)+'%'}}/></div>
        </div>
      </section>
      <section className="ym-card ax-rules">
        <h2 className="ym-row"><CircleHelp size={18}/>{ui('Як рахуємо місця')}</h2>
        <p>{copy('xpStandings')}</p>
        <p>{ui(weekly?'Беремо завдання з дедлайном у вибраному тижні. Відлік починається в неділю за Києвом.':'На арені змагаються учасники вибраного спринту. Назви їхніх завдань і фінансові погодження приховані.')}</p>
      </section>
    </div>
    <Rankings list={standings}/>
  </div>
}

export default function Standings({full}:{full:boolean}){
  const {query}=useAstra()
  const params=new URL(location.href).searchParams
  const [selected,select]=useState(params.get('sprint')??'')
  function choose(id:string){
    select(id)
    const url=new URL(location.href)
    if(id)url.searchParams.set('sprint',id)
    else url.searchParams.delete('sprint')
    history.replaceState(history.state,'',url)
    window.dispatchEvent(new Event('ym:section'))
  }
  const board=useLoad<League>(team+'league'+(selected?'?sprint='+encodeURIComponent(selected):''),15000)
  const league=board.data
  return <div className="ym-stack">
    <div className="ax-arena-top">
      {league&&<label className="ax-period"><CalendarDays size={16}/><span><bdi>{periodName(league.period)}</bdi></span><ChevronDown size={15}/>
        <select aria-label={ui('Період змагання')} value={league.period.id} onChange={event=>choose(event.target.value)}>
          {league.periods.map(p=><option key={p.id} value={p.id}>{periodName(p)} · {sprintRange(p)}</option>)}
        </select>
      </label>}
      <button className="ym-link ax-to-profile" onClick={()=>openLink(profilePath)}><Orbit size={16}/>{ui('Мій міньйон')}</button>
    </div>
    <State query={query}/><State query={board}/>
    {board.error&&selected&&<button className="ym-link" onClick={()=>choose('')}>{ui('Поточний спринт')}</button>}
    {league&&query.data&&<Podium league={league} owner={full}/>}
  </div>
}
