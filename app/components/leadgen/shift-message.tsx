'use client'

import { useId, useRef, useState } from 'react'
import { Check, Copy, MessageSquareText, X } from 'lucide-react'
import type { ReviewSummary } from '../../lib/shift-review'
import type { ShiftCopy } from './shift-review-copy'
import { named } from './shift-review-data'
import { managerMessage, managerTopics, type ManagerTopic } from './shift-message-data'

export function ManagerDraft({data,t,initial}:{
  data:ReviewSummary;t:ShiftCopy;initial:ManagerTopic
}) {
  const title=useId()
  const dialog=useRef<HTMLDialogElement>(null)
  const text=useRef<HTMLTextAreaElement>(null)
  const [topic,setTopic]=useState<ManagerTopic>(initial)
  const [edits,change]=useState<Partial<Record<ManagerTopic,string>>>({})
  const [status,setStatus]=useState<'ok'|'manual'|null>(null)
  const generation=useRef(0)
  const message=edits[topic]??managerMessage(data,topic)
  function reset(){
    generation.current++
    setStatus(null)
  }
  async function copy(){
    const current=++generation.current
    try{
      await navigator.clipboard.writeText(message.trim())
      if(current===generation.current)setStatus('ok')
    }catch{
      if(current!==generation.current)return
      setStatus('manual')
      text.current?.focus()
      text.current?.select()
    }
  }
  return <>
    <button type="button" aria-haspopup="dialog" onClick={()=>{
      reset()
      setTopic(initial)
      dialog.current?.showModal()
    }}><MessageSquareText size={16}/>{t.message}</button>
    <dialog className="sr-message" aria-labelledby={title} ref={dialog} onClose={reset}>
      <header><h2 id={title}>{t.message}</h2>
        <button type="button" aria-label={t.close} onClick={()=>dialog.current?.close()}><X size={17}/></button>
      </header>
      <p>{t.localDraft}</p>
      <p className="sr-recipient">
        <bdi>{data.projectId?named(data.desks,data.projectId):t.allDesks}</bdi>
        {' · '}<bdi>{data.agentId?named(data.agents,data.agentId):t.allAgents}</bdi>
      </p>
      <label>{t.topic}
        <select value={topic} onChange={e=>{reset();setTopic(e.target.value as ManagerTopic)}}>
          {managerTopics.map(key=><option key={key} value={key}>{t.topics[key]}</option>)}
        </select>
      </label>
      <label>{t.englishDraft}
        <textarea ref={text} lang="en" dir="ltr" rows={8} value={message} onChange={e=>{
          reset()
          change({...edits,[topic]:e.target.value})
        }}/>
      </label>
      {status&&<p role="status" className={status==='ok'?'sr-good':''}>{status==='ok'?t.draftCopied:t.draftManual}</p>}
      <footer>
        {edits[topic]!==undefined&&<button type="button" onClick={()=>{reset();change({...edits,[topic]:undefined})}}>{t.original}</button>}
        <button type="button" className="sr-strong" disabled={!message.trim()} onClick={()=>void copy()}>
          {status==='ok'?<Check size={16}/>:<Copy size={16}/>}{t.copyText}
        </button>
      </footer>
    </dialog>
  </>
}
