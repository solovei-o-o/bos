'use client'
import {useEffect,useState} from 'react'
import {AtSign,Bookmark,FileText,ImageIcon,LoaderCircle,MessageCircle,Mic,RefreshCw} from 'lucide-react'
import {chatTarget,iconFor,type ChatTarget,type ChatHit,type Conversation,type Matches} from '../../../lib/messenger'
import {api,jsonBody} from '../../api'
import {ui} from '../../i18n/interface'
import {readError} from '../tools'
import {t} from '../astra-text'
import {chats,display,pretty,when} from './common'

export type Filter='all'|'attention'|'saved'|'media'|'files'|'voice'
type SearchProps={q:string;to?:ChatTarget;rows:Conversation[];jump:(hit:ChatHit)=>void;initial?:Filter;visible?:boolean}
const filters=[
  ['all','imMessages',MessageCircle],['attention','imForMe',AtSign],['media','imPhoto',ImageIcon],['files','imFiles',FileText],['voice','imVoices',Mic],['saved','imSaved',Bookmark],
] as const
export function SearchResults({q,to,rows,jump,initial='all',visible=true}:SearchProps){
  const [filter,choose]=useState<Filter>(initial)
  const [next,move]=useState(1)
  const query=JSON.stringify({action:'search',q,filter,to,page:next})
  const [payload,set]=useState<{query:string;result?:Matches;error?:string}>()
  const [n,retry]=useState(0)
  const empty=!q&&filter==='all'
  useEffect(()=>{
    if(!visible||empty)return
    const abort=new AbortController()
    const load=()=>{
      if(document.hidden||abort.signal.aborted)return
      void api<Matches>(chats,{method:'POST',signal:abort.signal,...jsonBody(JSON.parse(query))}).then(result=>{
        if(!abort.signal.aborted)set({query,result})
      }).catch(error=>{
        if(!abort.signal.aborted)set({query,error:readError(error)})
      })
    }
    const timer=setTimeout(load,225),sync=setInterval(load,7000)
    window.addEventListener('ym:refresh-inbox',load)
    document.addEventListener('visibilitychange',load)
    return ()=>{
      abort.abort();clearTimeout(timer);clearInterval(sync)
      window.removeEventListener('ym:refresh-inbox',load)
      document.removeEventListener('visibilitychange',load)
    }
  },[query,n,empty,visible])
  const {result,error}=payload?.query===query?payload:{}
  return <div className="im-results">
    <div className="im-filters">
      {filters.filter(([id])=>id!=='attention'||!to||'room' in to).map(([id,label,Icon])=><button key={id} type="button" title={t(label)} aria-label={t(label)}
        onClick={()=>{choose(id);move(1)}} aria-pressed={filter===id} data-chat-filter={id}>
        <Icon size={16}/>{filter===id&&<span>{t(label)}</span>}</button>)}
    </div>
    {filter==='attention'&&<small>{t('imMentionsBlurb')}</small>}
    {filter==='saved'&&<small>{t('imOnlyMe')}</small>}
    {empty?<p className="ym-empty">{t('imSearch')}</p>:error?<button className="ym-link" onClick={()=>retry(n+1)}><RefreshCw size={15}/>{ui(error)}</button>:
      !result?<div className="ym-loading" role="status"><LoaderCircle size={16}/></div>:<>
        {next>1&&<button className="ym-link" onClick={()=>move(n=>n-1)}>{ui('Назад')}</button>}
        {!result.hits.length&&<p className="ym-empty">{t('imNone')}</p>}
        {result.hits.map(h=>{
          const chat=rows.find(r=>chatTarget(r.to)===chatTarget(h.to))
          return <button key={chatTarget(h.to)+h.id} className="im-hit" type="button" data-hit={h.id} onClick={()=>jump(h)}>
            <strong>{!to&&chat?<bdi>{display(chat)}</bdi>:h.mine?ui('Ви'):<bdi>{pretty(h.author)}</bdi>}<time>{when(h.at)}</time></strong>
            <span dir="auto">{h.file?iconFor(h.file.type)+' '+h.file.name+' ':''}{h.body}</span>
          </button>
        })}
        {result.more&&<button type="button" className="ym-link" onClick={()=>move(n=>n+1)}>{t('imMore')}</button>}
      </>}
  </div>
}
