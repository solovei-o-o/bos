'use client'
import {api,jsonBody} from '../../api'
import {mentionsIn,type Mention} from '../../../lib/mentions'
import {chatTarget,type SyncedDraft,type ChatTarget,type Quote} from '../../../lib/messenger'

type Payload={text:string;mentions?:Mention[];quote?:Quote;file?:File}
export type Note=Payload & {nonce:string|null;version:number;state:'pending'|'synced'|'error'|'conflict'|'sending'|'unconfirmed'|'unsent';other?:SyncedDraft}
const fresh=(d:SyncedDraft):Note=>({text:d.text,quote:d.quote,mentions:d.mentions,version:d.version,nonce:d.nonce,state:'synced'})
const key=()=>crypto.randomUUID()
type Ticket={to:ChatTarget;note:Note;pending?:Promise<void>;timer?:number;last?:number;idle?:number;verifying?:boolean;checkedAt?:number}
const post=(value:unknown,signal?:AbortSignal,keepalive=false)=>api<{version:number}>('/api/team/messenger',{method:'POST',...jsonBody(value),signal,keepalive})

// One short-lived outbox per authorized seat. No private text or file in
// localStorage, URL/history, global singletons, BroadcastChannel or notices.
export class Outbox {
  private rows=new Map<string,Ticket>()
  private watchers=new Set<()=>void>()
  private revision=0
  private controller=new AbortController()
  subscribe=(callback:()=>void)=>{this.watchers.add(callback);return ()=>{this.watchers.delete(callback)}}
  snapshot=()=>this.revision
  get=(to:ChatTarget,remote:SyncedDraft):Note=>{
    const n=this.rows.get(chatTarget(to))?.note
    return !n||n.state==='synced'&&!n.file&&remote.version>=n.version?fresh(remote):n
  }
  private changed(){this.revision++;for(const cb of this.watchers)cb()}
  private keep(to:ChatTarget,note:Note){
    const id=chatTarget(to),ticket=this.rows.get(id)??{to,note}
    ticket.note=note;this.rows.set(id,ticket);this.changed()
    return ticket
  }
  private alive(ticket:Ticket){return this.rows.get(chatTarget(ticket.to))===ticket}
  // Polls can arrive out of order. Never roll back a draft on a stale response.
  absorb(to:ChatTarget,remote:SyncedDraft){
    const id=chatTarget(to),item=this.rows.get(id)
    // The conversation and list are independent requests. Keep the newest
    // known revision in this seat until logout, including empty receipts. A
    // delayed timeline must never replace text or resurrect a sent draft.
    if(!item){
      if(remote.version>0)this.keep(to,fresh(remote))
      return
    }
    const n=item.note
    if(n.state==='sending'||remote.version<n.version)return
    if(n.state==='unconfirmed'||(n.state==='unsent'&&remote.version>n.version)){
      // A newer version can be another device's work or the receipt of our
      // own send. A blank draft on its own is not evidence of delivery.
      if(!item.checkedAt||Date.now()-item.checkedAt>4000)void this.checkDelivery(item,remote)
      return
    }
    if(n.state==='synced'&&!n.file){
      if(remote.version>n.version||remote.nonce!==n.nonce)this.keep(to,fresh(remote))
      return
    }
    if(item.pending||remote.version<=n.version||n.other&&n.other.version>=remote.version)return
    if(remote.nonce&&remote.nonce===n.nonce)this.keep(to,{...fresh(remote),file:n.file})
    else this.keep(to,{...n,state:'conflict',other:remote})
  }
  update(to:ChatTarget,remote:SyncedDraft,patch:Partial<Payload>,typed=true){
    const value=this.get(to,remote)
    if(value.state==='sending')return
    const n:Note={...value,...patch,nonce:key(),state:value.other?'conflict':'pending'}
    n.mentions=mentionsIn(n.text,n.mentions)
    const ticket=this.keep(to,n)
    window.clearTimeout(ticket.timer)
    if(typed&&patch.text!==undefined&&patch.text!==value.text)this.typing(ticket,!!patch.text)
    if(!n.other)ticket.timer=window.setTimeout(()=>void this.flush(ticket),540)
  }
  private typing(item:Ticket,on:boolean){
    const time=Date.now()
    if(on&&item.last&&time-item.last<3000)return
    if(!on&&!item.last)return
    item.last=on?time:0
    if(!on)window.clearTimeout(item.idle)
    void post({action:'typing',to:item.to,enabled:on},this.controller.signal).catch(()=>{})
    if(on){
      window.clearTimeout(item.idle)
      item.idle=window.setTimeout(()=>this.typing(item,false),4100)
    }
  }
  choose(to:ChatTarget,mine:boolean){
    const n=this.rows.get(chatTarget(to))?.note
    if(!n?.other)return
    if(mine){
      const ticket=this.keep(to,{...n,nonce:key(),version:n.other.version,state:'pending',other:undefined})
      void this.flush(ticket)
    }else this.keep(to,fresh(n.other))
  }
  private async flush(item:Ticket,keepalive=false):Promise<void>{
    if(!this.alive(item))return
    if(item.pending){await item.pending;return}
    if(!['pending','error'].includes(item.note.state))return
    const {note:n,to}=item
    window.clearTimeout(item.timer)
    item.pending=post({action:'draft',to,text:n.text,mentions:n.mentions,version:n.version,nonce:n.nonce,reply:n.quote?.id??null},
      this.controller.signal,keepalive).then(({version})=>{
      if(!this.alive(item))return
      const next=item.note
      this.keep(to,{...next,version,state:next.nonce===n.nonce?'synced':'pending'})
    }).catch((e:{status?:number})=>{
      if(!this.alive(item))return
      if(e.status===403||e.status===404){
        this.rows.delete(chatTarget(to));this.changed()
      }else{
        this.keep(to,{...item.note,state:'error'})
      }
      if(e.status===409||e.status===404||e.status===403)window.dispatchEvent(new Event('ym:refresh-inbox'))
    }).finally(()=>{
      item.pending=undefined
      if(this.alive(item)&&item.note.state==='pending')item.timer=window.setTimeout(()=>void this.flush(item),150)
    })
    await item.pending
  }
  private async checkDelivery(item:Ticket,remote?:SyncedDraft){
    const {to,note}=item
    if(!note.nonce||item.verifying||!this.alive(item))return false
    item.verifying=true;item.checkedAt=Date.now()
    const controller=new AbortController(),cancel=()=>controller.abort(),session=this.controller.signal
    const timeout=window.setTimeout(cancel,5000)
    session.addEventListener('abort',cancel,{once:true})
    try{
      const result=await api<{sent:boolean}>('/api/team/messenger',{method:'POST',
        ...jsonBody({action:'receipt',to,nonce:note.nonce}),
        signal:controller.signal})
      if(!this.alive(item)||item.note!==note||typeof result?.sent!=='boolean')return false
      if(result.sent){
        this.keep(to,remote&&remote.version>note.version?fresh(remote):
          {text:'',state:'synced',version:note.version+1,nonce:null})
        return true
      }
      if(remote&&remote.version>note.version&&remote.nonce!==note.nonce){
        this.keep(to,{...note,state:'conflict',other:remote})
      }else this.keep(to,{...note,state:'unsent',version:Math.max(note.version,remote?.version??0)})
    }catch(e){
      const status=(e as {status?:number}).status
      if(this.alive(item)&&item.note===note&&(status===403||status===404)){
        this.rows.delete(chatTarget(to));this.changed()
      }
    }finally{
      window.clearTimeout(timeout)
      session.removeEventListener('abort',cancel)
      item.verifying=false
    }
    return false
  }
  retry(to:ChatTarget){
    const item=this.rows.get(chatTarget(to))
    if(item?.note.state==='unconfirmed')void this.checkDelivery(item)
    else if(item)void this.flush(item)
  }
  async deliver(to:ChatTarget,remote:SyncedDraft,submit:(note:Note&{nonce:string})=>Promise<unknown>){
    const existing=this.rows.get(chatTarget(to)),snapshot=this.get(to,remote)
    if(!snapshot.nonce||snapshot.other||snapshot.state==='unconfirmed'||snapshot.state==='sending'||!snapshot.text.trim()&&!snapshot.file)return false
    // Finish a save already on the wire, or cancel the debounce and let
    // delivery atomically consume its exact draft. Edits on other devices
    // are protected by the draft version and nonce in the same transaction.
    if(existing?.pending)await existing.pending
    const current=this.get(to,remote)
    if(current.nonce!==snapshot.nonce||current.state==='sending'||current.other)return false
    const item=this.keep(to,{...current,state:'sending'})
    window.clearTimeout(item.timer);this.typing(item,false)
    try{
      const result=await submit({...current,nonce:snapshot.nonce})
      // A successful HTTP status can still have a truncated response body.
      if(!result||typeof result!=='object'||!('id' in result)||typeof result.id!=='string'||
        !result.id||('room' in to&&result.id!==snapshot.nonce))throw new TypeError('Missing delivery receipt')
      if(this.alive(item))this.keep(to,{text:'',state:'synced',version:current.version+1,nonce:null})
      return true
    }catch(e){
      const status=(e as {status?:number}).status
      if(this.alive(item)&&(e instanceof TypeError||status===408||status&&status>=500)){
        this.keep(to,{...current,state:'unconfirmed'})
        return this.checkDelivery(item)
      }
      if(this.alive(item))this.keep(to,{...current,state:'error'})
      throw e
    }
  }
  release(to:ChatTarget){
    const item=this.rows.get(chatTarget(to))
    if(!item)return
    this.typing(item,false)
    if(item.note.state==='pending')void this.flush(item)
  }
  pending=()=>[...this.rows.values()].some(({note})=>!!note.file||note.state!=='synced')
  attach(){
    this.controller=new AbortController()
    const unload=(e:BeforeUnloadEvent)=>{if(this.pending()&&e.isTrusted){e.preventDefault();e.returnValue=''}}
    const hidden=()=>{
      if(!document.hidden)return
      for(const item of this.rows.values()){
        this.typing(item,false)
        if(item.note.state==='pending')void this.flush(item,true)
      }
    }
    const connected=()=>{
      for(const item of this.rows.values()){
        if(item.note.state==='unconfirmed')void this.checkDelivery(item)
      }
    }
    window.addEventListener('online',connected)
    window.addEventListener('beforeunload',unload)
    document.addEventListener('visibilitychange',hidden)
    return ()=>{
      this.controller.abort()
      for(const item of this.rows.values()){window.clearTimeout(item.timer);window.clearTimeout(item.idle)}
      this.rows.clear()
      window.removeEventListener('online',connected)
      window.removeEventListener('beforeunload',unload)
      document.removeEventListener('visibilitychange',hidden)
    }
  }
}
