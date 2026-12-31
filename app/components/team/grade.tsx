'use client'
import {useState} from 'react'
import {Clock3,LockKeyhole,MoonStar,Zap} from 'lucide-react'
import {bases,grades,hoursText,minuteText,quoted,urgentBonus,validWeek,afterHoursBonus,type Score,type Week,type Weight} from '../../lib/workday'
import {localeFormat} from '../i18n'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {Modal,State,send,team,useAction,useLoad} from './tools'
import type {Plan} from './planner'

export function Reward({item}:{item:Score}){
  if(!item.points)return null
  const label=[t(item.tier),item.urgent?t('urgent'):'',item.outside?t('extraShift'):'',item.points+' XP'].filter(Boolean).join(' · ')
  return <span className="ax-reward" data-urgent={!!item.urgent} title={label} aria-label={label}>
    {!!item.urgent&&<Zap size={12} fill="currentColor" aria-hidden/>}{!!item.outside&&<MoonStar size={12} aria-hidden/>}
    <bdi dir="ltr">{item.points} XP</bdi>
  </span>
}
export function AwardDetails({item}:{item:Score}){
  if(!item.points)return <small>{t('xpTransfer')}</small>
  return <div className="ax-breakdown">
    <span>{t(item.tier)} <bdi dir="ltr">+{bases[item.tier]}</bdi></span>
    {!!item.urgent&&<span>{t('urgency')} <bdi dir="ltr">+{urgentBonus}</bdi></span>}
    {!!item.outside&&<span>{t('extraShift')} <bdi dir="ltr">+{afterHoursBonus}</bdi></span>}
    <Reward item={item}/>
  </div>
}
export function GradeField({initial,weight,change,canManage,invalid}:{initial:Score|null;weight:Weight;change:(v:Weight)=>void;canManage:boolean;invalid:boolean}){
  const readonly=initial&&(!!initial.locked||!canManage)
  return <div className="ax-grades">
    <div className="ym-between"><b>{t('difficulty')}</b>
      {readonly?<LockKeyhole size={14}/>:<strong dir="ltr">{quoted(weight)} XP</strong>}</div>
    {readonly?<AwardDetails item={initial}/>:<>
      <div className="ax-options">{grades.filter(k=>k!=='complex'||canManage).map(k=>
        <button type="button" data-grade={k} key={k} aria-pressed={weight.tier===k} onClick={()=>change({...weight,tier:k})}>
          {t(k)}<small dir="ltr">{bases[k]} XP</small>
        </button>)}</div>
      {canManage?<button type="button" className="ax-urgent" aria-pressed={weight.urgent} onClick={()=>change({...weight,urgent:!weight.urgent})}>
        <Zap size={15}/>{t('urgent')} <bdi dir="ltr">+{urgentBonus} XP</bdi><i/></button>:<small>{t('xpOwner')}</small>}
    </>}
    {initial?.locked?(initial.points>0?<small>{t('xpLock')}</small>:null):weight.urgent?<small>{t('xpIfLate')}</small>:null}
    {invalid&&<p className="ym-warning" role="status">{t('xpSave')}</p>}
  </div>
}
type Hours={week:Week;revision:number;member:string}
type Schedule=Hours&{people:{id:string;name:string}[]}
const dayName=(day:number)=>new Intl.DateTimeFormat(localeFormat(),{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2026,0,4+day)))
function WeekEditor({settings,edit,change}:{settings:Hours;edit:boolean;change:(week:Week)=>void}){
  const week=settings.week
  const update=(index:number,value:Week[number])=>change(week.map((w,i)=>i===index?value:w))
  return <div className="ax-hours">{week.map((row,i)=>{
    const day=dayName(i)
    if(!edit)return <div key={i}><b>{day}</b><bdi dir="ltr">{row?hoursText(row):t('shiftOff')}</bdi></div>
    return <div key={i}>
      <button type="button" onClick={()=>update(i,row?null:[600,1140])} aria-pressed={!!row}><i/>{day}</button>
      {!row?<small>{t('shiftOff')}</small>:<div dir="ltr">{([0,1] as const).map(j=>
        <input type="time" key={j} aria-label={day+' · '+t(j===0?'shiftStart':'shiftEnd')} required
          value={Number.isFinite(row[j])?minuteText(row[j]):''} onChange={e=>{
            const next:[number,number]=[...row]
            next[j]=e.target.valueAsNumber/60000
            update(i,next)
          }}/>)}</div>}
    </div>
  })}</div>
}

export function WorkHours({plan,close}:{plan:Plan;close:()=>void}){
  const [member,select]=useState(plan.selfId),[draft,setDraft]=useState<Hours>()
  const action=useAction()
  const query=useLoad<Schedule>(team+'hours?'+new URLSearchParams({member,roster:'1'}))
  const people=(query.data?.people??plan.recipients).filter(p=>p.id!=='@owner'||p.id===plan.selfId)
  const settings=draft??query.data,valid=settings&&validWeek(settings.week)
  const edit=plan.canManage
  return <Modal title={t('workHours')} onClose={close} draft={!!draft} busy={action.busy}>
    <div className="ym-form">
      {edit&&<label>{ui('Виконавець')}<select value={member} disabled={action.busy||!!draft} onChange={e=>{select(e.target.value);action.clear()}}>
        {people.map(p=><option key={p.id} value={p.id}>{p.id==='@owner'?ui('Власник'):p.name}</option>)}
      </select></label>}
      <small>{t('hoursHint')}</small>
      <State query={query}/>
      {settings&&query.data&&<WeekEditor settings={settings} edit={edit} change={week=>setDraft({member,revision:settings.revision,week})}/>}
      {draft&&!valid&&<small className="ym-warning">{t('shiftInvalid')}</small>}
      {action.feedback}
      {edit?<div className="ym-row ym-wrap">
        <button type="button" className="ym-btn ym-primary" disabled={!draft||action.busy||!valid||!query.data}
          onClick={()=>void action.run(async()=>{await send(team+'hours',draft);close()},t('shiftSaved'),'saved')}>
          <Clock3 size={16}/>{t('save')}
        </button>
        {draft&&<button className="ym-btn" onClick={()=>{setDraft(undefined);action.clear();query.retry()}}>{ui('Скасувати')}</button>}
      </div>:<small>{t('shiftRead')}</small>}
    </div>
  </Modal>
}
