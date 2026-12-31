import {Clock3,Settings2} from 'lucide-react'
import {useCallback,useEffect,useState} from 'react'
import {Notice,errorMessage,transport,usePolling,useTask,useTerms} from './common'
import type {Clock,Run} from './types'
import './client-clock.css'

const api=transport('clients')
export const baseZone='Europe/Kyiv'
const place=(zone:string)=>zone.split('/').at(-1)?.replaceAll('_',' ')??zone
const fallbacks=['UTC',baseZone,'Europe/London','Europe/Berlin','Asia/Jerusalem','America/New_York','America/Los_Angeles']
const zones=()=>typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):fallbacks
export const localZones=(clock?:Clock)=>clock?.zone?[clock.zone]:clock?.estimate??[]
export function civil(date:Date,zone:string){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(date)
  const value=(name:string)=>parts.find(p=>p.type===name)?.value
  return value('year')+'-'+value('month')+'-'+value('day')+'T'+value('hour')+':'+value('minute')
}
function moments(value:string,zone:string):string[]{
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return []
  const wall=Date.parse(value+'Z')
  if(!Number.isFinite(wall))return []
  // Test offsets on both sides of a daylight-saving change, including
  // half-hour transitions. Reject gaps and show both instances of folds.
  const candidates=new Set<string>()
  for(const shift of [-36,0,36]){
    const at=wall+shift*3600000
    const guess=new Date(wall+at-Date.parse(civil(new Date(at),zone)+'Z'))
    if(Number.isFinite(+guess)&&civil(guess,zone)===value)candidates.add(guess.toISOString())
  }
  return [...candidates].sort()
}
export function followChoices(value:string,zone:string,existing?:string|null){
  if(!value)return []
  if(existing&&civil(new Date(existing),zone)===value)return [existing]
  return moments(value,zone)
}

type Props={lead:string;clock:Clock;run:Run;loading:boolean}
export function ClientClock({lead,clock,run,loading}:Props){
  const {locale,c,w}=useTerms()
  const [now,tick]=useState(()=>new Date())
  const [draft,edit]=useState<Clock>()
  useEffect(()=>{const interval=setInterval(()=>{if(!document.hidden)tick(new Date())},15000);return ()=>clearInterval(interval)},[])
  const list=localZones(draft||clock)
  const manual=!!(draft||clock).zone
  const source=manual?w('Уточнено вручну','Уточнено вручную','Set manually','בחירה ידנית'):
    list.length?w('Оцінка за кодом США','Оценка по коду США','US phone estimate','הערכה לפי קידומת בארה״ב'):
    w('Часовий пояс невідомий','Часовой пояс неизвестен','Time zone unknown','אזור זמן לא ידוע')
  const title=w('Час клієнта','Время клиента','Client time','זמן מקומי של הלקוח')
  const changed=draft&&(draft.version!==clock.version||draft.record!==clock.record)
  return <section className="bs-block bs-inset bs-clock" data-bs="client-time" aria-label={title}>
    <div className="bs-between">
      <div className="bs-compact">
        <span className="bs-row"><Clock3 size={15}/>{title}</span>
        <small>{source}</small>
      </div>
      {list.map(timeZone=><span className="bs-compact" key={timeZone} title={timeZone} data-zone={timeZone}>
        <bdi>{now.toLocaleString(locale,{timeZone,weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}</bdi>
        <small><bdi>{place(timeZone)}</bdi></small>
      </span>)}
      {!draft&&<button type="button" className="bs-icon bs-text" data-bs="zone-edit" aria-label={w('Уточнити час','Уточнить время','Set client time','עריכת אזור זמן')} onClick={()=>edit(clock)}><Settings2 size={16}/></button>}
    </div>
    {draft&&<>
      <label>{w('Часовий пояс','Часовой пояс','Time zone','אזור זמן')}
        <select data-bs="zone-pick" value={draft.zone??''} onChange={e=>edit({...draft,zone:e.target.value||null})}>
          <option value="">{w('Автоматично за номером США','Автоматически по номеру США','Estimate from US number','הערכה לפי מספר בארה״ב')}</option>
          {Array.from(new Set([...clock.estimate,...(clock.zone?[clock.zone]:[]),baseZone,'UTC',...zones()])).map(zone=>
            <option key={zone} value={zone} dir="ltr">{zone.replaceAll('_',' ')}</option>)}
        </select>
      </label>
      {changed&&<small role="alert">{w('Картка змінилася. Відкрийте вибір знову.','Карточка изменилась. Откройте выбор заново.','The record changed. Reopen the picker.','הכרטיס השתנה. פתחו שוב את הרשימה.')}</small>}
      <div className="bs-row">
        <button type="button" data-bs="zone-save" disabled={loading||!!changed||clock.zone===draft.zone} onClick={async()=>{
          if(await run('changeZone',{lead,zone:draft.zone,version:draft.version,record:draft.record}))edit(undefined)
        }}>{c.save}</button>
        <button type="button" className="bs-text" onClick={()=>edit(undefined)}>{c.cancel}</button>
      </div>
    </>}
  </section>
}
export function CardClock({lead}:{lead:string}){
  const {w}=useTerms()
  const read=useCallback((signal:AbortSignal)=>api<Clock>('contactTime',{lead},signal),[lead])
  const {data,error,refresh}=usePolling(read,45000)
  const {run,loading,error:message}=useTask(api,refresh)
  if(error)return <Notice message={errorMessage(w,error)} retry={refresh}/>
  return data?<><ClientClock lead={lead} clock={data} run={run} loading={loading}/><Notice message={message}/></>:null
}

type ChoiceProps={zone:string;value:string;clock?:Clock;choices:string[];picked?:string;choose:(s:string)=>void;change:(s:string)=>void}
export function FollowZones({zone,value,clock,choices,picked,choose,change}:ChoiceProps){
  const {locale,w}=useTerms()
  const list=[...new Set([baseZone,...localZones(clock),zone])]
  const withTime=(timeZone:string)=>value?choices.map(iso=>new Date(iso).toLocaleString(locale,
    {timeZone,hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'})).join(' / '):''
  return <>
    {list.length>1&&<div className="bs-row bs-clock-tabs" data-bs="follow-zones">
      {list.map(item=><button type="button" key={item} dir="auto" aria-pressed={zone===item} onClick={()=>change(item)} data-zone={item}>
        <bdi>{item===baseZone?w('Київ','Киев','Kyiv','קייב'):place(item)}</bdi>
        {withTime(item)&&<small>{withTime(item)}</small>}
      </button>)}
    </div>}
    {choices.length===2&&<label>{w('Ця година повторюється. Виберіть момент.','Этот час повторяется. Выберите время.','This hour occurs twice. Choose the instant.','השעה חוזרת פעמיים. בחרו מועד.')}
      <select data-bs="follow-fold" value={picked??''} onChange={e=>choose(e.target.value)}>
        <option value="">—</option>
        {choices.map(iso=><option key={iso} value={iso}>{new Date(iso).toLocaleTimeString(locale,{timeZone:zone,hour:'2-digit',minute:'2-digit',timeZoneName:'longOffset'})} · {iso.slice(11,16)} UTC</option>)}
      </select>
    </label>}
  </>
}
