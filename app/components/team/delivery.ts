'use client'
import {api,jsonBody} from '../api'
import type {AlertFeed} from '../../lib/team-alerts'
import {ui} from '../i18n/interface'
import {currentLocale} from '../i18n/core'
import type {Device} from './feedback'
import {claimSignal} from './alert-receipts'

export const permission=()=>typeof window==='undefined'||!window.isSecureContext||!window.Notification?'unavailable':Notification.permission
const service=(id:string)=>'/ym-notify/'+id+'/'
export const canSubscribe=()=>!!navigator.serviceWorker&&'PushManager' in window

// The notification worker uses a separate scope for each profile. It has no
// fetch handler, cookies, message previews or offline copies of the workspace.
async function registration(identity:string,device:Device){
  const query=new URLSearchParams({lang:currentLocale(),silent:device.sound?'0':'1'})
  const reg=await navigator.serviceWorker.register('/ym-notify/sw.js?'+query,{scope:service(identity),updateViaCache:'none'})
  const worker=reg.installing??reg.waiting??reg.active
  if(!worker)throw new Error('inactive')
  if(worker.state!=='activated')await new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(()=>end(false),6000)
    function end(ok:boolean){
      clearTimeout(timer)
      worker!.removeEventListener('statechange',changed)
      if(ok)resolve();else reject(new Error('inactive'))
    }
    function changed(){
      if(worker?.state==='activated')end(true)
      else if(worker?.state==='redundant')end(false)
    }
    worker.addEventListener('statechange',changed)
    changed()
  })
  return reg
}
async function existing(identity:string){
  if(!navigator.serviceWorker)return
  const reg=await navigator.serviceWorker.getRegistration(service(identity))
  return reg?.scope===new URL(service(identity),location.origin).href?reg:undefined
}
export async function refreshWorker(identity:string,device:Device){
  const reg=await existing(identity)
  if(!reg?.active||permission()!=='granted')return
  const query=new URL(reg.active.scriptURL).searchParams
  if(query.get('lang')!==currentLocale()||query.get('silent')!==(device.sound?'0':'1'))await registration(identity,device)
}

export async function requestNotifications(identity:string,device:Device){
  if(permission()==='default')await Notification.requestPermission()
  if(permission()!=='granted')return false
  if(navigator.serviceWorker)await registration(identity,device)
  return true
}
export async function browserSignal(identity:string,device:Device,open:()=>void,test=false,active=()=>true){
  if(permission()!=='granted')return false
  const options:NotificationOptions={
    body:test?ui('Тестове сповіщення'):ui('Нові події у вашому кабінеті'),
    tag:'ym-'+identity+(test?'-test':''),silent:!device.sound,
    icon:'/ym-notify/ym-192.png',lang:currentLocale(),dir:currentLocale()==='he'?'rtl':'ltr',
  }
  try{
    const worker=await existing(identity)
    if(!active())return false
    if(worker?.active&&worker.showNotification){await worker.showNotification('Workspace bOS',options);return true}
    const item=new Notification('Workspace bOS',options)
    item.onclick=()=>{item.close();window.focus();open()}
    setTimeout(()=>item.close(),12000)
    return true
  }catch{return false}
}

// A response to the foreground tab can arrive before a background tab has
// even polled. Retain only the opaque event id. No titles or routes go here.
export function noteForeground(identity:string,event:string){
  void claimSignal(identity,event)
  try{localStorage.setItem('bos.last-signal.'+identity,event)}catch{/* Private browsing */}
}

// On devices without IndexedDB, use the shared slot, a Web Lock when
// available, and the OS notification tag to coalesce visible cards.
export async function signalOnce(identity:string,event:string,device:Device,open:()=>void,active:()=>boolean){
  const key='bos.last-signal.'+identity
  async function display(){
    try{if(localStorage.getItem(key)===event)return}catch{/* Private browsing */}
    if(!active()||await claimSignal(identity,event)===false)return
    if(await browserSignal(identity,device,open,false,active)){
      try{localStorage.setItem(key,event)}catch{/* The OS tag still coalesces cards. */}
    }
  }
  try{
    if(navigator.locks)return await navigator.locks.request(key,display)
  }catch{/* Restricted browser storage. */}
  await display()
}

function publicKey(encoded:string){
  const bytes=Uint8Array.from(atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
  if(bytes.length!==65||bytes[0]!==4)throw Error('unknown application server key')
  return bytes
}
function saveDevice(endpoint:string,action:'subscribe'|'update'|'stop',prefs:Device){
  return api('/api/team/alert-device',{method:'POST',...jsonBody(action==='stop'?{action,endpoint}
    :{action,endpoint,topics:prefs.topics,quietUntil:prefs.quietUntil})})
}
export async function startPush(feed:AlertFeed,prefs:Device){
  if(!canSubscribe()||permission()!=='granted'||!feed.publicKey)return false
  const reg=await existing(feed.identity)
  if(!reg?.active||!reg.pushManager)return false
  const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey(feed.publicKey)})
  try{await saveDevice(sub.endpoint,'subscribe',prefs)}
  catch(e){await sub.unsubscribe().catch(()=>{});throw e}
  return true
}

export async function updatePush(identity:string,prefs:Device){
  const reg=await existing(identity)
  const sub=await reg?.pushManager?.getSubscription()
  if(!sub)return false
  try{await saveDevice(sub.endpoint,'update',prefs)}
  catch(e){
    if((e as {status?:number}).status!==409)throw e
    await sub.unsubscribe().catch(()=>{})
    return false
  }
  return true
}
export async function stopPush(identity:string,prefs:Device,remove=false){
  if(remove){
    try{localStorage.removeItem('bos.last-signal.'+identity)}catch{/* Private browsing */}
    await claimSignal(identity)
  }
  const reg=await existing(identity)
  if(!reg)return
  const subscription=await reg.pushManager?.getSubscription().catch(()=>null)
  if(subscription){
    const [server,browser]=await Promise.allSettled([saveDevice(subscription.endpoint,'stop',prefs),subscription.unsubscribe()])
    if(server.status==='rejected'&&!(browser.status==='fulfilled'&&browser.value))throw Error('device disconnect failed')
  }
  if(remove){
    for(const note of await reg.getNotifications?.()??[])note.close()
    await reg.unregister()
  }
}
export function watchNotifications(identity:string,open:()=>void){
  const worker=navigator.serviceWorker
  if(!worker)return
  function receive(event:MessageEvent){
    if(event.origin!==location.origin||event.data?.identity!==identity)return
    if(event.data?.type==='ym:check')event.ports[0]?.postMessage(true)
    else if(event.data?.type==='ym:alerts')open()
  }
  worker.addEventListener('message',receive)
  return ()=>worker.removeEventListener('message',receive)
}
