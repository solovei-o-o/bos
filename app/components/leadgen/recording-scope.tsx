'use client'

import {useEffect,useState} from 'react'
import {UsersRound} from 'lucide-react'
import {shiftReviewPath} from '../../lib/shift-review'
import type {RecordingVisibility} from '../../lib/recording-visibility'
import {jsonBody} from '../api'
import {useI18n} from '../i18n'
import type {Api} from './types'
import {recordingCopy} from './recording-copy'

type Props={leadId:string;apiClient:Api}
type Roster=Extract<RecordingVisibility,{buyers:unknown}>
type Decision=Extract<RecordingVisibility,{result:unknown}>

function CheckBuyer({leadId,apiClient}:Props) {
  const {locale}=useI18n()
  const words=recordingCopy[locale]
  const [members,directory]=useState<Roster|null>()
  const [buyerId,choose]=useState('')
  const [outcome,receive]=useState<Decision|null>()
  const [version,refresh]=useState(0)
  useEffect(()=>{
    const ctl=new AbortController()
    const body={action:'recording_access',leadId}
    void apiClient<Roster>(shiftReviewPath,{method:'POST',signal:ctl.signal,...jsonBody(body)})
      .then(data=>{if(!ctl.signal.aborted)directory(data)})
      .catch(()=>{if(!ctl.signal.aborted)directory(null)})
    return ()=>ctl.abort()
  },[leadId,apiClient,version])

  useEffect(()=>{
    if(!buyerId)return
    const ctl=new AbortController()
    const body={action:'recording_access',leadId,buyerId}
    void apiClient<Decision>(shiftReviewPath,{method:'POST',signal:ctl.signal,...jsonBody(body)})
      .then(data=>{if(!ctl.signal.aborted)receive(data)})
      .catch(()=>{if(!ctl.signal.aborted)receive(null)})
    return ()=>ctl.abort()
  },[buyerId,leadId,apiClient])
  function retry(){
    choose('');receive(undefined);directory(undefined);refresh(v=>v+1)
  }
  if(members===null||outcome===null)return <p role="alert">{words.checkFailed}{' '}
    <button type="button" onClick={retry}>{words.retry}</button></p>
  if(!members)return <p role="status">{words.loading}</p>
  if(!members.buyers.length)return <p role="status">{words.noBuyers}</p>
  return <>
    <label>{words.buyer}
      <select value={buyerId} onChange={e=>{receive(undefined);choose(e.target.value)}}>
        <option value="">{words.selectBuyer}</option>
        {members.buyers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    <p role="status">{buyerId&&(outcome?<strong>{words.access[outcome.result]}</strong>:words.loading)}</p>
    <small>{words.accessHint}</small>
  </>
}

export function RecordingScope(props:Props){
  const {locale}=useI18n()
  const [open,expand]=useState(false)
  return <details className="lead-recording-scope" onToggle={e=>expand(e.currentTarget.open)}>
    <summary><UsersRound aria-hidden="true" size={16}/> {recordingCopy[locale].checkAccess}</summary>
    {open&&<CheckBuyer key={props.leadId} {...props}/>}
  </details>
}
