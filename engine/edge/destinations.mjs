// Read-only private binding. Do not copy unknown RPC fields into the UI.
import {isIP} from 'node:net'
const label=s=>typeof s==='string'&&/^[\p{L}\d][\p{L}\d ._-]{0,62}$/u.test(s)
const count=x=>Number.isSafeInteger(x)&&x>=0
function card(d,owner){
  if(!d)return null
  const {company,label:name,language,mode,destinationId:id,ip,totals}=d
  if(!label(company)||!label(name)||typeof id!=='string'||!/^\d{1,14}$/.test(id))return {mode:'offline'}
  const base={company,label:name,language,mode,id}
  if(mode==='central'){
    if(language!=='auto'||d.campaign!==null)return {mode:'offline'}
    if(!owner)return base
    const {received,lastReceived}=totals
    if(!count(received)||!(lastReceived===null||count(lastReceived)&&lastReceived<8640000000000000))return {mode:'offline'}
    return {...base,received,lastReceived}
  }
  if(mode==='inbox'){
    if(language!=='auto'||typeof d.campaign!=='string'||!/^[1-9]\d{0,11}$/.test(d.campaign))return {mode:'offline'}
    base.campaign=d.campaign
    if(!owner)return base
    const {received,lastReceived}=totals
    if(!count(received)||!(lastReceived===null||count(lastReceived)&&lastReceived<8640000000000000))return {mode:'offline'}
    // An inbox has no enabled outbound IP, so never claim one in its card.
    return {...base,received,lastReceived}
  }
  if(!['hold','test','live'].includes(mode)||language!=='EN')return {mode:'offline'}
  if(!owner)return base
  const {created,review,rejected,approval}=totals
  if(![created,review,rejected,approval].every(count)||isIP(ip)!==4)return {mode:'offline'}
  return {...base,ip,created,review,rejected,approval}
}
export async function destinationCards(env,id,owner){
  const read=async service=>{
    let timer
    try{
      const slow=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Destination unavailable')),1750)})
      return card(await Promise.race([service.read(id,env.BOS_PUBLIC_URL),slow]),owner)
    }catch{return {mode:'offline'}}finally{clearTimeout(timer)}
  }
  // A stale deployment may have leftover bindings. Only the single office
  // destination is trusted. Never fail over to another receiver.
  if(!env.AIO_DESTINATION_0)return
  const destination=await read(env.AIO_DESTINATION_0)
  return destination?[destination]:undefined
}
