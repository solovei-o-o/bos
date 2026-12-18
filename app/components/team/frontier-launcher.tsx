'use client'
import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Bot,LoaderCircle} from 'lucide-react'
import {signal} from '../../lib/frontier'
import {words} from '../../lib/journey'
import type {RecordSource} from '../../lib/record-source'
import {currentLocale} from '../i18n/core'
import {useFeedback} from './feedback'
import type {Desk} from './tools'
import './frontier-launcher.css'

const Room=lazy(()=>import('./frontier'))
export type Part='apps'|'activity'|'agents'|'report'
export type Launch={start?:'handoff'|'salesReport'|'trafficReport';desk:Desk;home:RecordSource;linked?:RecordSource;view:string;open:(href:string)=>true|undefined}
export function FrontierLauncher(props:Launch){
  const [part,choose]=useState<Part>()
  const [start,setStart]=useState<Launch['start']>()
  function pick(part?:Part){setStart(undefined);choose(part)}
  const trigger=useRef<HTMLButtonElement>(null)
  const {notify,cue}=useFeedback(),w=words(currentLocale())
  const {count=0,last=null}=props.desk.frontierStatus??{}
  const seen=useRef(last)
  const label=w('Інструменти та агенти','Инструменты и агенты','Apps and agents','יישומים וסוכנים')
  const message=w('Агент чекає на рішення','Агент ждёт решения','An agent needs your review','סוכן ממתין לבדיקה')
  useEffect(()=>{
    if(last&&last>(seen.current??0))notify(message,'incoming')
    seen.current=last
  },[last,notify,message])
  const [host,mount]=useState<Element|null>(null)
  useEffect(()=>{
    mount(trigger.current?.closest('.ym.ya')??null)
    const request=(e:Event)=>{
      const value=(e as CustomEvent).detail
      if(value==='handoff'||value==='salesReport'||value==='trafficReport'){e.preventDefault();setStart(value);choose('report')}
      else if(['apps','agents','activity','report'].includes(value)){e.preventDefault();setStart(undefined);choose(value)}
    }
    window.addEventListener(signal,request)
    return ()=>window.removeEventListener(signal,request)
  },[])
  return <>
    <button type="button" ref={trigger} onClick={()=>{cue('menu');pick(count?'activity':'agents')}} className="bf-launch"
      aria-label={'bOS · '+label+(count?' · '+message+' '+count:'')} aria-haspopup="dialog" title={'bOS · '+label}>
      {part&&!host?<LoaderCircle size={17}/>:<Bot size={17} aria-hidden/>}<span>{w('Агенти','Агенты','Agents','סוכנים')}</span>
      {count>0&&<b>{count>9?'9+':count}</b>}
    </button>
    {host&&part&&createPortal(<Suspense fallback={<div className="bf-loading" role="status"><LoaderCircle size={18}/>bOS</div>}>
      <Room {...props} key={start??'default'} start={start} part={part} pick={pick} close={()=>pick(undefined)}/>
    </Suspense>,host)}
  </>
}
