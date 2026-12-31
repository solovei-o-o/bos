'use client'
import {useEffect,useEffectEvent,useRef,useState,useSyncExternalStore} from 'react'
import {ArrowRight,LockKeyhole,Search} from 'lucide-react'
import {chatTarget,roomFromText,sharePath,taskFromText,type Conversation,type DialogList,type TaskChat} from '../../../lib/messenger'
import {personKey} from '../../../lib/message-request'
import {t} from '../astra-text'
import {useMessenger,type MessageOffer,type ThreadChoice} from '../messenger-state'
import {Modal,State,useLoad,type Desk} from '../tools'
import {Avatar,chats,display,optionsFor,previewText,shareRecipient} from './common'
import './chats.css'

export default function DraftPicker({offer,close,desk}:{offer:MessageOffer;desk:Desk;close:(choice?:ThreadChoice)=>void}){
  const {name,text,room}=offer.note
  const {outbox}=useMessenger()
  useSyncExternalStore(outbox.subscribe,outbox.snapshot,outbox.snapshot)
  const {task,post}=offer
  const [checking,check]=useState(false),[stale,warn]=useState(false)
  const operation=useRef<AbortController|null>(null)
  useEffect(()=>()=>operation.current?.abort(),[])
  const query=useLoad<DialogList&Partial<Pick<TaskChat,'task'>>>(post?chats+sharePath(post):task?chats+'?task='+encodeURIComponent(task.id):chats+'?limit=400')
  const [find,search]=useState(''),[manual,choose]=useState<string>()
  const finished=useRef(false)
  const assigned=query.data?.task
  const verified=!!task&&assigned?.id===task.id&&assigned.assignee===task.assignee&&assigned.due===task.due&&assigned.title===task.title
  const allowed=(post&&(query.error||!desk.rooms.some(r=>r.id===post.room))?[]:query.data?.rows??[]).filter(r=>task?verified&&'peer' in r.to&&r.to.peer===task.assignee:room?'room' in r.to&&r.to.room===room&&desk.rooms.some(v=>v.id===room):'peer' in r.to)
  const key=personKey(name)
  const exact=post?[]:room||task?allowed:allowed.filter(r=>[display(r),display(r).split(' · ')[0]].some(word=>personKey(word)===key))
  const direct=exact.length===1&&(room||!query.data?.more)?exact[0]:undefined
  const selected=direct??allowed.find(r=>chatTarget(r.to)===manual)
  const note=selected&&outbox.get(selected.to,selected.draft)
  const keep=!!note&&(!!note.text||!!note.file||!!note.quote)
  const linked=!!text&&!!note?.text&&!!(roomFromText(note.text)||taskFromText(note.text))&&!!(post||task)
  const disabled=linked||!!note?.other||note?.state==='sending'||!!note&&(note.text.length+text.length+(note.text?1:0)>(room?4000:8000))
  async function insert(row:Conversation){
    if(finished.current||disabled)return
    finished.current=true
    if(post){
      check(true);warn(false)
      const controller=new AbortController()
      operation.current=controller
      const timer=window.setTimeout(()=>controller.abort(),10000)
      try{
        const latest=await shareRecipient(post,row.to,controller.signal)
        if(!latest||controller.signal.aborted)throw new Error()
        outbox.absorb(latest.to,latest.draft)
        const now=outbox.get(latest.to,latest.draft)
        if(!note||now.version!==note.version||now.nonce!==note.nonce||now.other||now.state==='sending')throw new Error()
        row=latest
      }catch{
        warn(true);choose(undefined);query.retry();finished.current=false
        return
      }finally{
        window.clearTimeout(timer)
        operation.current=null;check(false)
      }
    }
    if(text)outbox.update(row.to,row.draft,{text:[note?.text,text].filter(Boolean).join('\n')},false)
    close(optionsFor(row.to))
  }
  const accept=useEffectEvent(()=>{if(direct&&!keep&&!disabled)insert(direct)})
  useEffect(()=>{
    if(!direct||keep||disabled)return
    const frame=requestAnimationFrame(accept)
    return ()=>cancelAnimationFrame(frame)
  },[direct,keep,disabled])
  const rows=allowed.filter(r=>!find.trim()||personKey(display(r)).includes(personKey(find)))
  if(direct&&!keep&&!disabled)return null
  return <Modal title={t(post?'imShare':'coNewDraft')} busy={checking} onClose={()=>close()}>
    <section className="im-pick">
      <State query={post&&query.error?{error:t('imShareChanged'),retry:query.retry}:query}/>
      {stale&&!query.error&&<p className="ym-warning" role="alert">{t('imShareChanged')}</p>}
      {query.data&&!(post&&query.error)&&<>
        <div className="im-pick-brief"><strong dir="auto">{name}</strong>{post?<p>{t('imShareNote')}</p>:text&&<p dir="auto">{previewText(text)}</p>}</div>
        {!direct&&task?<p className="ym-warning" role="alert">{t('imTaskChanged')}</p>:!direct&&room?<p role="alert">{t('coNoRoom')}</p>:!direct&&<>
          <b>{t(post?'imShareWho':'coMatch')}</b>
          <label className="ym-dialog-search"><Search size={16}/><input type="search" value={find} aria-label={t('coFindPeople')}
            placeholder={t('coFindPeople')} disabled={checking} onChange={e=>{search(e.target.value);choose(undefined)}}/></label>
          <div className="im-pick-list">
            {rows.map(row=><button type="button" key={chatTarget(row.to)} disabled={checking} aria-pressed={selected===row}
              onClick={()=>choose(chatTarget(row.to))}><Avatar row={row}/><bdi>{display(row)}</bdi></button>)}
            {!rows.length&&<p>{t('imNone')}</p>}
          </div>
        </>}
        {selected&&<div className="ym-row"><LockKeyhole size={16}/><bdi>{display(selected)}</bdi></div>}
        {keep&&!!text&&<section><strong>{t(post?'imShareAdd':'coOldDraft')}</strong>
          <p dir="auto">{previewText(note?.text||'')||note?.file?.name||note?.quote?.body}</p></section>}
        {disabled&&<p className="ym-warning">{t(linked?'imOtherLink':'macKeepDraft')}</p>}
        <div className="ym-row">
          <button type="button" className="ym-btn" disabled={checking} onClick={()=>close()}>{t('imCancel')}</button>
          {selected&&<button type="button" className="ym-btn ym-primary" disabled={disabled||checking} onClick={()=>void insert(selected)}>
            {t(!text?'coCompose':keep?'coAdd':'coInsert')}<ArrowRight size={16}/></button>}
        </div>
      </>}
    </section>
  </Modal>
}
