'use client'
import {registerLanguages} from '../i18n/uk.ts'
import {useEffect,useRef,useState} from 'react'
import {Clock3} from 'lucide-react'
import {useI18n} from '../i18n'
import {clientZone,callbackInstants} from '../../lib/callback-time'
const words=registerLanguages({ru:{los:'Лос-Анджелес',local:'У вас',field:'Перезвон по времени Лос-Анджелеса',gap:'Такого времени нет из-за перевода часов. Выберите другое.',fold:'Это время встречается дважды. Выберите вариант.',day:'Перезвоны сгруппированы по дате Лос-Анджелеса.'},en:{los:'Los Angeles',local:'Your time',field:'Callback in Los Angeles time',gap:'The clock skips this time. Choose another time.',fold:'This hour occurs twice. Choose which time you mean.',day:'Callbacks are grouped by the date in Los Angeles.'},he:{los:'לוס אנג׳לס',local:'אצלך',field:'שיחה חוזרת לפי שעון לוס אנג׳לס',gap:'השעה אינה קיימת בגלל המעבר לשעון קיץ. בחרו שעה אחרת.',fold:'השעה מתרחשת פעמיים. בחרו את המועד הרצוי.',day:'השיחות מקובצות לפי התאריך בלוס אנג׳לס.'}})
export const clockWords=words
function display(locale:string,zone:string,when:Date,day=true){
 return new Intl.DateTimeFormat(locale,{timeZone:zone,...(day?{day:'numeric',month:'short'} as const:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'}).format(when)
}
export function CallbackTimes({stamp,compact=false}:{stamp:string|number;compact?:boolean}){
 const {locale}=useI18n(),w=words[locale],at=new Date(stamp)
 if(!Number.isFinite(at.getTime()))return null
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'
 if(compact){
   const short=(timeZone:string)=>new Intl.DateTimeFormat(locale,{timeZone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at)
   return <span className="crm-dual-time crm-time-compact"><span title={w.los+' · '+display(locale,clientZone,at)}><abbr title={w.los}>LA</abbr> <bdi>{short(clientZone)}</bdi></span><span title={display(locale,zone,at)}>{w.local} <bdi>{short(zone)}</bdi></span></span>
 }
 return <span className="crm-dual-time"><span>{w.los} <bdi>{display(locale,clientZone,at)}</bdi></span><span>{w.local} <bdi>{display(locale,zone,at)}</bdi></span></span>
}
export function OfficeClock(){
 const [now,setNow]=useState<number|null>(null)
 useEffect(()=>{const refresh=()=>setNow(Date.now());refresh();const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[])
 const {locale}=useI18n()
 if(now===null)return null
 const at=new Date(now), localZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'
 return <div className="crm-office-clock ma-live-clock"><Clock3 size={15} aria-hidden="true"/>
   <span><span className="ma-clock-city">{words[locale].los}</span><abbr title={words[locale].los}>LA</abbr> <time dateTime={at.toISOString()}><bdi className="desk-time-long">{display(locale,clientZone,at,false)}</bdi><bdi className="desk-time-short">{at.toLocaleTimeString(locale,{timeZone:clientZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}</bdi></time></span>
   <small>{words[locale].local} <bdi><span className="desk-time-long">{display(locale,localZone,at,false)}</span><span className="desk-time-short">{at.toLocaleTimeString(locale,{timeZone:localZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}</span></bdi></small></div>
}
export function CallbackField({wall,onWall,previous,busy}:{wall:string;onWall:(v:string)=>void;previous?:string;busy?:boolean}){
 const {locale}=useI18n(),w=words[locale],options=callbackInstants(wall),stamp=previous?Date.parse(previous):NaN
 const [picked,pick]=useState(''),ref=useRef<HTMLInputElement>(null)
 const iso=options.length===1?options[0]:options.includes(picked)?picked:options.find(s=>Date.parse(s)===stamp)||''
 const error=wall&&!options.length?w.gap:options.length===2&&!iso?w.fold:''
 useEffect(()=>{ref.current?.setCustomValidity(error)},[error])
 return <div className="lg-field crm-callback-field"><label><span>{w.field}</span><input ref={ref} disabled={busy} type="datetime-local" value={wall} step="1" required onChange={e=>{pick('');onWall(e.target.value)}}/></label>
 <input type="hidden" name="callbackAt" value={iso}/>
 {options.length===2&&<label><span>{w.fold}</span><select value={iso} onChange={e=>pick(e.target.value)} disabled={busy} required><option value="">—</option>{options.map(s=><option key={s} value={s}>{display(locale,clientZone,new Date(s))} · {new Date(s).toISOString().slice(11,16)} UTC</option>)}</select></label>}
 {error&&<small role="status">{error}</small>}{iso&&<CallbackTimes stamp={iso}/>}</div>
}
