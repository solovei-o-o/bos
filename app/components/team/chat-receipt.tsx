'use client'
import {useContext,useState} from 'react'
import {ArrowUpRight,X} from 'lucide-react'
import {assistantPath} from '../../lib/assistant'
import type {Journey} from '../../server/team/journey'
import {WorkspacePages} from './panel'
import {t} from './astra-text'
import {ui} from '../i18n/interface'
import {MessageCommand,PriorBalanceReply} from '../dot/command-message'
import {Modal,openLink,refresh,send,stamp,State,useAction,useLoad} from './tools'
import '../dot/command-message.css'

type Cursor=NonNullable<Journey['older']>
type Receipt=NonNullable<Journey['messages'][number]['record']>
const destinations={inbox:'core-inbox',tasks:'plan',focus:'overview',updates:'core-updates',payments:'core-finance',profit:'core-finance'}
export function ReceiptBody({message,owner,latest=false}:{message:Receipt;owner:boolean;latest?:boolean}){
  const cancel=useAction()
  const intent=message.intent
  const destination=intent&&intent!=='ad_balance'&&intent!=='ad_balance_review'?destinations[intent]:undefined
  const target=useContext(WorkspacePages).find(p=>p.id===destination)
  const balance=owner&&message.source==='aios'&&(message.balanceDraft||message.balanceDecision)
  return <>
    {balance&&<PriorBalanceReply message={message}/>}
    {owner&&<MessageCommand message={message} latest={latest} onMessage={refresh} refresh={refresh}/>}
    {target&&<button type="button" className="ym-link" onClick={()=>openLink(target.href)}>{ui(target.name)} <ArrowUpRight size={15}/></button>}
    {(['queued','processing'] as string[]).includes(message.automation??'')&&<button type="button" className="ym-link"
      disabled={cancel.busy} onClick={()=>void cancel.run(()=>send(assistantPath+'?operation=cancel',{id:message.id}))}>
      <X size={15}/>{t('assistantStop')}
    </button>}
    {cancel.feedback}
  </>
}

// Older receipts remain server-side. Every page is re-authorized, including
// assignment changes and the conversation clear date on a second device.
export function ChatHistory({start,s,close}:{start:Cursor;s:Journey;close:()=>void}){
  const [stack,set]=useState([start])
  const cursor=stack.at(-1)!
  const query=useLoad<Pick<Journey,'messages'|'older'>>({
    path:assistantPath+'?operation=history&'+new URLSearchParams(cursor),language:s.language,
  },15000)
  const older=query.data?.older
  return <Modal title={t('assistantLedger')} onClose={close}>
    <div className="ym-stack ym-assistant-archive">
      <div className="ym-between">
        {older&&<button className="ym-link" onClick={()=>set([...stack,older])}>{t('olderChat')}</button>}
        <button className="ym-link" onClick={stack.length>1?()=>set(stack.slice(0,-1)):close}>{stack.length>1?ui('Новіші повідомлення'):t('assistantBack')}</button>
      </div>
      <State query={query}/>
      {query.data?.messages.slice().reverse().map((item,i)=><article key={item.time+i}>
        <small>{item.who==='me'?s.name:s.pet.pilot.name} · {stamp(item.time)}</small>
        <p dir="auto">{item.text}</p>
        {item.record&&<ReceiptBody message={item.record} owner={s.role==='owner'}/>}
      </article>)}
    </div>
  </Modal>
}
