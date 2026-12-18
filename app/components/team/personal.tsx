'use client'
import {lazy,useState} from 'react'
import {useI18n} from '../i18n'
import {canNavigate} from './tools'

const Mailbox=lazy(()=>import('../comms/workspace').then(m=>({default:m.MailPanel})))
const Shared=lazy(()=>import('../comms/external-mail').then(m=>({default:m.ExternalMailPanel})))

export function usePersonal(){
  const [active,setActive]=useState(()=>typeof window!=='undefined'&&new URLSearchParams(location.search).get('mode')==='personal')
  function show(value:boolean){
    if(active&&!value&&!canNavigate())return false
    const url=new URL(location.href)
    if(value)url.searchParams.set('mode','personal')
    else{url.searchParams.delete('mode');url.searchParams.delete('folder');url.searchParams.delete('thread')}
    history.replaceState(history.state,'',url)
    setActive(value)
    return true
  }
  return [active,show] as const
}

// Use the existing private mailbox and its original permissions, revision
// checks, drafts and read receipts. Team room data never enters this API.
export function Personal({shared=false}:{shared?:boolean}){
  const {locale,dir}=useI18n()
  return <div className="ym-correspondence">
    <Mailbox embedded external={shared?<div dir={dir} lang={locale}><Shared/></div>:null}/>
  </div>
}
