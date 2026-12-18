'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,ClipboardPen,LoaderCircle,Sparkles} from 'lucide-react'
import {assistantPath} from '../../lib/assistant'
import {jobFor} from '../../lib/pilot-work'
import type {Guide} from '../../lib/guide'
import type {PilotResult} from '../../server/team/autopilot'
import {currentLocale} from '../i18n/core'
import {api,jsonBody} from '../api'
import {openLink,readError} from './tools'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {showMe} from './orbit-actions'
import {useFeedback} from './feedback'
import {useGuide} from './guide-context'

const path=assistantPath+'?operation=autopilot'
export function FocusWork({guide:g}:{guide:Guide}){
  const {local}=useGuide()
  const {cue,notify}=useFeedback()
  const [active,start]=useState(local)
  const [ticket,retry]=useState(0)
  const [output,save]=useState<{response?:PilotResult;error?:string;receipt:string}>()
  const box=useRef<HTMLDivElement>(null)
  const job=g.next!,kind=jobFor(job).kind,lang=currentLocale()
  const id=job.id,revision=job.revision,proof=g.proof
  const receipt=[lang,id,revision,proof,ticket].join('/')
  const data=output?.receipt===receipt?output.response:undefined
  const error=output?.receipt===receipt?output.error:undefined
  useEffect(()=>{
    if(!active||kind==='manual')return
    const controller=new AbortController()
    const handle=window.setTimeout(()=>{
      void api<PilotResult>(path,{method:'POST',...jsonBody({job:id,proof,revision,lang}),signal:controller.signal}).then(response=>{
        if(controller.signal.aborted||response.job!==id||response.revision!==revision)return
        save({response,receipt})
      },e=>{if(!controller.signal.aborted)save({error:readError(e),receipt})})
    },210)
    return ()=>{clearTimeout(handle);controller.abort()}
  },[active,kind,receipt,id,proof,revision,lang])
  useEffect(()=>{
    if(!data||data.kind==='manual'||g.preferences.voice==='silent'||document.hidden)return
    const frame=requestAnimationFrame(()=>{
      const target=box.current
      if(!target?.closest('dialog[open]')||document.activeElement?.matches('textarea,input,select,[contenteditable=true]'))return
      showMe('next',{target})
    })
    return ()=>cancelAnimationFrame(frame)
  },[data,g.preferences.voice])
  if(kind==='manual'||data?.kind==='manual')return null
  if(!active)return <button type="button" className="ym-link" onClick={()=>start(true)}>{t('pwHere')}</button>
  if(error)return <p className="ym-warning" role="alert">{ui(error)} <button className="ym-link" type="button" onClick={()=>retry(n=>n+1)}>{t('retry')}</button></p>
  if(!data)return <p className="ym-row ym-muted" role="status"><LoaderCircle size={16}/>{t(kind==='studio'?'pwBuilding':'pwReading')}</p>
  function fill(){
    const input=box.current?.closest('dialog')?.querySelector<HTMLTextAreaElement>('textarea[name=progress]')
    if(!input||!data||input.disabled||input.readOnly)return
    const text=data.lines.join('\n')+(data.draft&&data.href?'\n'+data.href:'')
    if(input.value.includes(text)||input.value.length+text.length+1>input.maxLength){notify(t('pwKeep'),'error');return}
    input.value=[input.value,text].filter(Boolean).join('\n')
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.focus({preventScroll:true});input.scrollIntoView({block:'center',behavior:'instant'})
    showMe('next',{target:input.closest('label')??input})
    cue('tap')
  }
  return <section className="pw-block" aria-label={t('pwResult')} data-pilot-result={data.kind}>
    <div ref={box} className="ym-row"><Sparkles size={16}/><b>{t(data.kind==='studio'?'pwCreated':'pwResult')}</b></div>
    <div aria-live="polite">{data.lines.slice(0,3).map((text,i)=><p key={i} dir="auto">{text}</p>)}</div>
    {data.lines.length>3&&<details><summary>{t('pwMore')}</summary>
      {data.lines.slice(3).map((text,i)=><p key={i} dir="auto">{text}</p>)}</details>}
    <div className="ym-row ym-wrap">
      {data.href&&<button type="button" className="ym-link" onClick={()=>openLink(data.href!)}>
        {data.title}<ArrowUpRight size={14}/></button>}
      <button type="button" className="ym-link" data-progress-draft onClick={fill}><ClipboardPen size={14}/>{t('pwUse')}</button>
    </div>
  </section>
}
