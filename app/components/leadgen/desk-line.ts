export const echoUri='sip:333@192.0.2.83'
export type LineState={phase:'dialing'|'live'|'ended'|'failed';muted:boolean;held:boolean;started:number|null}
export async function deskLine(key:string,id:string,action:'start'|'status'|'mute'|'unmute'|'hold'|'resume'|'end'):Promise<LineState>{
 const r=await fetch('http://127.0.0.1:18933/call',{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7500),
 headers:{'Content-Type':'application/json','Authorization':'Bearer '+key},body:JSON.stringify({id,action})})
 if(!r.ok)throw Error('desk line unavailable')
 const s=await r.json() as LineState
 if(!['dialing','live','ended','failed'].includes(s.phase)||typeof s.held!=='boolean'||typeof s.muted!=='boolean')throw Error('invalid desk state')
 return s
}
