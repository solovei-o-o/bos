'use client'
import {useChatClock} from './clock'
import {useState} from 'react'
import {Reply,CornerLeftUp} from 'lucide-react'
import {targetPath,iconFor,type ChatDiscussion,type ChatLine,type ChatTarget} from '../../../lib/messenger'
import {ui} from '../../i18n/interface'
import {t} from '../astra-text'
import {useMessenger} from '../messenger-state'
import {Modal,Pagination,State,useLoad} from '../tools'
import {chats,pretty,previewText,useInboxRefresh} from './common'

type Props={id:string;to:ChatTarget;close:()=>void;jump:(id:string)=>void;reply:(message:ChatLine)=>void}
export function Discussion({id,to,close,jump,reply}:Props){
  const {stamp}=useChatClock()
  const {live}=useMessenger()
  const [pages,set]=useState([0])
  const after=pages.at(-1)!
  const path=chats+'?'+targetPath(to)+'&discussion='+encodeURIComponent(id)+(after?'&after='+after:'')
  const query=useLoad<ChatDiscussion>(path,live?16000:3300)
  useInboxRefresh(query.revalidate)
  const {data}=query
  const visit=(id:string)=>{close();requestAnimationFrame(()=>jump(id))}
  function line(m:ChatLine,head=false){
    const author=m.mine?ui('Ви'):pretty(m.author)
    return <article key={m.id} data-head={head} data-reply={m.id} data-self={m.mine}>
      <div className="ym-between"><strong dir="auto">{author}</strong><time dateTime={m.at}>{stamp(m.at)}</time></div>
      {!head&&m.quote&&m.quote.id!==id&&<button type="button" className="im-parent" onClick={()=>visit(m.quote!.id)}>
        <bdi>{pretty(m.quote.author)}</bdi><span dir="auto">{m.quote.body||t('imFiles')}</span></button>}
      {m.file&&<bdi>{iconFor(m.file.type)} {m.file.name}</bdi>}
      {m.body&&<p dir="auto">{previewText(m.body)}</p>}
      <div className="ym-row">
        <button type="button" className="ym-link" onClick={()=>visit(m.id)}><CornerLeftUp size={15}/>{t('imJump')}</button>
        <button type="button" className="ym-link" onClick={()=>{close();reply(m)}}><Reply size={16}/>{t('imAnswer')}</button>
      </div>
    </article>
  }
  return <Modal title={t('imDiscussion')} onClose={close}>
    <section className="im-discussion">
      <State query={query}/>
      {data&&<>
        {line(data.head,true)}
        {data.replies.map(m=>line(m))}
        {!data.replies.length&&<p className="ym-empty">{t('imNoReplies')}</p>}
      </>}
      <Pagination page={pages.length} more={!!data?.more} onPage={page=>{
        if(page<pages.length)set(pages.slice(0,page))
        else if(data?.more)set([...pages,data.replies.at(-1)!.seq])
      }}/>
    </section>
  </Modal>
}
