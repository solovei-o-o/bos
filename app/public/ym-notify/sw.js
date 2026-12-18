// Dedicated notification scope, no interception or caching of application traffic.
const identity=new URL(self.registration.scope).pathname.split('/').at(-2)
const options=new URL(self.location.href).searchParams
const body={
  uk:'Нові події у вашому кабінеті',ru:'Новые события в вашем кабинете',
  he:'אירועים חדשים בסביבת העבודה שלך',en:'New activity in your workspace',
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('push',event=>{
  const lang=options.get('lang')
  event.waitUntil(self.registration.showNotification('Workspace bOS',{
    body:body[lang]||body.en,icon:'/ym-notify/ym-192.png',tag:'ym-'+identity,
    lang,dir:lang==='he'?'rtl':'ltr',silent:options.get('silent')!=='0',
  }))
})
async function matches(client){
  const channel=new MessageChannel()
  const response=new Promise(resolve=>{
    const timer=setTimeout(()=>resolve(false),500)
    channel.port1.onmessage=event=>{clearTimeout(timer);resolve(event.data===true)}
  })
  try{
    client.postMessage({type:'ym:check',identity},[channel.port2])
    return await response
  }catch{return false}
  finally{channel.port1.close()}
}
async function focusWorkspace(){
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const candidates=tabs.filter(c=>new URL(c.url).origin===self.location.origin&&c.frameType==='top-level')
  const index=(await Promise.all(candidates.map(matches))).findIndex(Boolean)
  if(index>=0){
    const tab=candidates[index]
    await tab.focus()
    tab.postMessage({type:'ym:alerts',identity})
  }else{
    // Login and the normal server-side checks still apply. No private record
    // identifier or session information is ever sent in a navigation URL.
    await self.clients.openWindow('/crm?alerts='+encodeURIComponent(identity))
  }
}
self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil(focusWorkspace())
})
