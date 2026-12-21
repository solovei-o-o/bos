'use client'
import {useLayoutEffect} from 'react'

// Chat drafts survive internal navigation. Other editors need a warning on
// both an in-app transition and a document exit. Read mutable state at exit.
type Draft={documentOnly:boolean;pending:()=>boolean}
const drafts=new Set<Draft>()
export const documentHasDrafts=()=>Array.from(drafts).some(draft=>draft.pending())
function warn(event:BeforeUnloadEvent){
  for(const draft of drafts){
    if((!draft.documentOnly||event.isTrusted)&&draft.pending()){
      event.preventDefault()
      event.returnValue=true
      return
    }
  }
}

export function guardDraft(documentOnly=false,pending=()=>true){
  if(!drafts.size)window.addEventListener('beforeunload',warn)
  const draft={documentOnly,pending}
  drafts.add(draft)
  return ()=>{
    if(drafts.delete(draft)&&!drafts.size)window.removeEventListener('beforeunload',warn)
  }
}

export function useDraftGuard(edited:boolean,documentOnly=false){
  useLayoutEffect(()=>edited?guardDraft(documentOnly):undefined,[edited,documentOnly])
}

type Options={folders?:boolean;primaryOnly?:boolean;office?:boolean}
type Prompt=Options&{message:string}
const prompts=new Set<Prompt>()
function confirmLeaving(event:Event,applies:(item:Prompt)=>boolean){
  if(event.defaultPrevented)return
  const messages=new Set<string>()
  for(const item of prompts)if(applies(item))messages.add(item.message)
  if(messages.size&&!window.confirm([...messages].join('\n'))){
    event.preventDefault()
    event.stopPropagation()
  }
}
function navigate(event:MouseEvent){
  const el=event.target
  if(!(el instanceof Element)||event.ctrlKey||event.metaKey)return
  const link=el.closest('a[href]')
  if(link instanceof HTMLAnchorElement&&link.target==='_blank')return
  const folder=!link&&el.closest('.comms-folders button')
  confirmLeaving(event,item=>{
    if(item.primaryOnly&&(event.button!==0||event.altKey||event.shiftKey))return false
    return link instanceof HTMLAnchorElement||!!(item.folders&&folder)
  })
}
const officeNavigation=(event:Event)=>confirmLeaving(event,item=>!!item.office)

export function guardLinks(message:string,options:Options={}){
  const prompt={...options,message}
  if(!prompts.size){
    document.addEventListener('click',navigate,{capture:true})
    window.addEventListener('office:before-navigate',officeNavigation)
  }
  prompts.add(prompt)
  const release=guardDraft()
  return ()=>{
    release()
    if(!prompts.delete(prompt)||prompts.size)return
    document.removeEventListener('click',navigate,{capture:true})
    window.removeEventListener('office:before-navigate',officeNavigation)
  }
}

export function useLeaveGuard(edited:boolean,message:string,{folders,primaryOnly,office}:Options={}){
  useLayoutEffect(()=>edited?guardLinks(message,{folders,primaryOnly,office}):undefined,
    [edited,message,folders,primaryOnly,office])
}

export const draftsAllowNavigation=()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))
