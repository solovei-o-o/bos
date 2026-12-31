// A wake-up only. Each open desk re-authorizes before it reads its own
// preferences. No member id, app name, destination or revision on the bus.
const topic='bos:pin-change'
function channel(){
  try{return new BroadcastChannel(topic)}catch{return null}
}
export function wakePins(){
  window.dispatchEvent(new Event(topic))
  const bus=channel()
  try{bus?.postMessage(null)}catch{}finally{bus?.close()}
}
export function watchPins(update:()=>void){
  const bus=channel()
  if(bus)bus.onmessage=update
  window.addEventListener(topic,update)
  return ()=>{bus?.close();window.removeEventListener(topic,update)}
}
