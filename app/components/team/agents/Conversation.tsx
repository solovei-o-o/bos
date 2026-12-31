import {useEffect,useState} from 'react'
import {words,type Language} from '../../../lib/journey'
import {Wait} from './shared'
import AgentHub from './AgentHub'
import type {Line} from './Inline'

export default function CoreConversation({locale,room,branch,...line}:Omit<Line,'id'>&{locale:Language;room:string;branch:string}){
  const [hash,set]=useState('')
  const w=words(locale)
  useEffect(()=>{
    let live=true
    const input=new TextEncoder().encode(JSON.stringify(['core/v1',room,branch]))
    void crypto.subtle.digest('SHA-256',input).then(value=>{
      if(live)set(Array.from(new Uint8Array(value),n=>n.toString(16).padStart(2,'0')).join(''))
    }).catch(()=>{if(live)set('error')})
    return ()=>{live=false}
  },[room,branch])
  return <div className="core-dialog">
    {hash==='error'?<p role="alert">{w('Не вдалося відкрити тред','Не удалось открыть тред','Cannot open this thread','לא ניתן לפתוח את השיחה')}</p>:
      !hash?<Wait/>:<AgentHub locale={locale} line={{id:hash,...line}}/>}
  </div>
}
