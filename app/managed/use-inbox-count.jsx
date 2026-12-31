import {useEffect,useRef,useState} from 'react'
import {buildQueue} from '../components/team/space/dot-queue.ts'
import {api} from './client.mjs'

// A signed-in Sites v9 seat has no `waiting` field. Count the authorized
// rows already in memory. In a long history, reuse the exact same versioned
// index as the 3D panel and discard text on each page. Never send countOnly
// to an older gateway or turn an incomplete page into a verified total.
export function useInboxCount(s,visible){
  const [verified,save]=useState()
  const previous=useRef()
  const stamped=Number.isSafeInteger(s.waiting)&&s.waiting>=0
  const whole=s.more?.brief===false
  const {id,role}=s.me
  useEffect(()=>{
    if(stamped||whole||!visible||!s.suite)return
    const c=new AbortController()
    const {signal}=c
    const beforePage=before=>api('history',{kind:'brief',before,states:true},signal)
    const stillCurrent=async()=>{
      const check=await api('me',{seq:s.seq,user:id},signal)
      return check.status==='same'&&check.seq===s.seq
    }
    const check=()=>buildQueue(s,previous.current,beforePage,stillCurrent,signal).then(index=>{
      if(!signal.aborted){previous.current=index;save({id,role,seq:s.seq,total:index.stats.pending})}
    })
    let timer
    check().catch(()=>{if(!signal.aborted)timer=setTimeout(()=>check().catch(()=>{}),3500)})
    return ()=>{c.abort();clearTimeout(timer)}
  },[s.suite,id,role,s.seq,visible,stamped,whole])
  if(stamped)return s.waiting
  if(whole)return s.briefs.filter(row=>row.status==='open').length
  if(verified?.id===id&&verified.role===role&&verified.seq===s.seq)return verified.total
}
