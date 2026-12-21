// Share listeners within the current document, never the data their readers hold.
type Events = Map<string,Set<EventListener>>
const targets=new WeakMap<EventTarget,Events>()
type Payload<K extends string> = K extends keyof WindowEventMap ? WindowEventMap[K] : Event

function dispatch(event:Event){
  const group=targets.get(event.currentTarget!)?.get(event.type)
  if(!group)return
  for(const listener of [...group]){
    if(!group.has(listener))continue
    // One failing subscriber must not block unrelated cleanup on pagehide.
    try{listener(event)}catch(error){queueMicrotask(()=>{throw error})}
  }
}

export function listen<K extends string>(type:K,notify:(event:Payload<K>)=>void){
  const target=type==='visibilitychange'?document:window
  let events=targets.get(target)
  if(!events)targets.set(target,events=new Map())
  let group=events.get(type)
  if(!group){
    events.set(type,group=new Set())
    target.addEventListener(type,dispatch)
  }
  const listener:EventListener=e=>notify(e as Payload<K>)
  group.add(listener)
  return ()=>{
    if(!group.delete(listener)||group.size)return
    target.removeEventListener(type,dispatch)
    events.delete(type)
  }
}

// Local changes already set the fallback value. Only another tab's change
// (including storage.clear) should invalidate it.
export function preferenceUpdates(keys:readonly string[],change:string,reset:()=>void){
  return (notify:()=>void)=>{
    const other=listen('storage',event=>{
      if(event.key!==null&&!keys.includes(event.key))return
      reset()
      notify()
    })
    const local=listen(change,notify)
    return ()=>{other();local()}
  }
}
