import {useEffect,useRef,useState} from 'react'
import {isWorkspacePlugin} from './chatgpt-workspace.mjs'
import {watchReads} from './refresh-loop.ts'
import {privateNotice} from './workspace-sync.ts'

export type Marker={status:'sending'|'delivered'|'retry';at?:number}
type RequestRow={status:string;seq:number;at:number}
export type Transfer={phase:'offered'|'reading'|'received'|'saving'|'saved';at:number;until:number}
type OfferSlot=Transfer&{seq:number}
export type Channel={plugin?:string;offers?:OfferSlot[];assist?:boolean;exchange?:Transfer|null;checked:number;linked:boolean;subscriptions:number;expires?:number;seq?:number;notice?:Marker|null}
export type ChannelState={status:'idle'|'checking'|'verified'|'offline';result?:Channel;refresh:()=>void}
const safe=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
const validTransfer=(r:Transfer)=>!!r&&safe(r.at)&&safe(r.until)&&r.at<=r.until&&
  ['offered','reading','received','saving','saved'].includes(r.phase)
export function transferFor(s:Channel|undefined,seq:number){
  return s?.seq===seq?s.exchange:s?.offers?.find(row=>row.seq===seq)
}
export function inProgress(s:Channel|undefined){
  const list=s?.offers?.length?s.offers:s?.exchange?[s.exchange]:[]
  const weight={offered:0,reading:1,received:2,saving:3,saved:-1}
  return list.reduce<Transfer|undefined>((best,q)=>!best||weight[q.phase]>weight[best.phase]||
    weight[q.phase]===weight[best.phase]&&q.at>best.at?q:best,undefined)
}
export async function inspectChannel(seq:number|undefined,signal:AbortSignal){
  const read=async<T>(path:string,data:object)=>{
    const res=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal,AbortSignal.timeout(11500)]),headers:{'Content-Type':'application/json','X-bOS':'7'},body:JSON.stringify(data)})
    if(!res.ok||!res.headers.get('Content-Type')?.startsWith('application/json'))throw Error('offline')
    return res.json() as Promise<T>
  }
  const info=await read<Channel>('/api/bos/dot-live',{op:'connection',seq})
  if(!info||typeof info.linked!=='boolean'||!safe(info.subscriptions)||(!info.linked&&info.subscriptions!==0)||
    info.subscriptions>0&&!safe(info.expires))throw Error('incomplete')
  const note=info.notice
  if(note!=null&&(!['sending','retry','delivered'].includes(note.status)||note.status!=='sending'&&!safe(note.at)))throw Error('incomplete')
  const ex=info.exchange
  const offers=info.offers
  if(info.assist!==undefined&&(info.assist!==true||!info.linked)||ex&&(!info.assist||!validTransfer(ex))||
    offers!==undefined&&(!info.assist||!Array.isArray(offers)||offers.length>6||
      !offers.every(r=>validTransfer(r)&&safe(r.seq)&&r.seq>0)||new Set(offers.map(r=>r.seq)).size!==offers.length))throw Error('incomplete')
  return {plugin:isWorkspacePlugin(info.plugin)?info.plugin:undefined,assist:info.assist,exchange:ex,offers,checked:Date.now(),linked:info.linked,subscriptions:info.subscriptions,expires:info.expires,seq,
    notice:note?{status:note.status,at:note.at}:null} as Channel
}

// The state and count are the user's own and are never kept in browser
// storage. Only one timer is used, however many questions are on screen.
export function useDotChannel(enabled:boolean,account:string,rows:RequestRow[]):ChannelState{
  const open=rows.filter(q=>q.status==='open').reduce<RequestRow|undefined>((m,q)=>!m||q.seq>m.seq?q:m,undefined)
  const seq=open?.seq
  const [data,set]=useState<{account:string;seq?:number;result?:Channel;failed?:boolean}>()
  const check=useRef<()=>void>(()=>{})
  useEffect(()=>{
    if(!enabled||!account)return
    let delay=15000,attempt=0
    const loop=watchReads(async signal=>{
      try{
        const result=await inspectChannel(seq,signal)
        if(signal.aborted)return
        const follow=seq&&result.subscriptions&&(!result.notice||result.notice.status==='sending')
        delay=result.offers?.length||result.exchange&&result.exchange.phase!=='saved'?3000:follow&&attempt++<6?1200:seq?8000:30000
        set({account,seq,result})
      }catch{if(!signal.aborted){delay=15000;set({account,seq,failed:true})}}
    },()=>delay,{focus:true,online:true,refreshEvent:privateNotice,trailingDelay:120})
    check.current=()=>{attempt=0;loop.refresh()}
    return ()=>{loop.stop();check.current=()=>{}}
  },[enabled,account,seq])
  const active=enabled&&!!account&&data?.account===account&&seq===data.seq?data:undefined
  return {status:!enabled?'idle':active?.failed?'offline':active?.result?'verified':'checking',result:active?.result,refresh:()=>check.current()}
}
