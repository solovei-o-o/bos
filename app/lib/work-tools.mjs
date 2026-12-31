import {deskFetch} from './desk-fetch.ts'
import {localSeat} from './server-seat.ts'
import {tools} from '../../engine/managed/tools.mjs'
import {activityTool,activityPath,activityInput} from './activity-tool.mjs'
import {queueChanged} from './workspace-sync.ts'

// Hold a list of acknowledged tool names only. A compatible browser is not
// evidence of a connected model, paired CLI, or a completed agent action.
const listeners=new Set(),byRegistration=new Map()
let announced=Object.freeze([])
function notify(){
  const names=[...new Set([...byRegistration.values()].flatMap(set=>Array.from(set)))].sort()
  if(names.join()===announced.join())return
  announced=Object.freeze(names)
  listeners.forEach(fn=>fn())
}
export const registeredTools=()=>announced
export const watchRegistrations=fn=>{listeners.add(fn);return ()=>{listeners.delete(fn)}}
export function webRegistry(){
  if(typeof document==='undefined'||typeof window==='undefined'||window!==window.top)return
  try{
    const api=document.modelContext??globalThis.navigator?.modelContext
    if(typeof api?.registerTool==='function')return api
  }catch{}
}
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const within=(x,keys)=>plain(x)&&Object.keys(x).every(k=>keys.includes(k))
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s)
async function post(path,body,signal){
  const res=await deskFetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-bOS':'7'},
    credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    body:JSON.stringify(body),signal:AbortSignal.any([signal,AbortSignal.timeout(16000)])})
  if(!res.ok||!res.headers.get('Content-Type')?.startsWith('application/json'))throw Error('Operation unavailable for this account')
  return res.json()
}
// No generic endpoint, selector, account key, URL, clipboard, token or submit
// capability is exposed. Each operation is authorized on the server again.
/** @param {{current:Function,signal:AbortSignal,extras:object[],activity?:boolean,networks?:string[]}} options */
export function registerWorkspaceTools({current,signal,extras,activity=true,networks}){
  const registry=webRegistry()
  if(!registry||signal.aborted)return
  const audience=current()?.user
  if(!audience)return
  const id=audience.id,role=audience.role
  const ack=new Set(),jobs=[]
  byRegistration.set(signal,ack)
  signal.addEventListener('abort',()=>{byRegistration.delete(signal);notify()},{once:true})
  const ready=()=>{
    const page=current()
    if(signal.aborted||document.hidden||page?.user?.id!==id||page?.user?.role!==role||!page?.active)throw Error('Open the signed-in workspace first')
    return page
  }
  async function seat(){
    const snapshot=await post('/api/me',{seq:ready().seq,user:id},signal)
    if(snapshot.status!=='same'&&(snapshot.status!=='ready'||snapshot.me?.id!==id||snapshot.me?.role!==role))throw Error('Session changed')
    return ready()
  }
  const register=({name,title,description,inputSchema,annotations},run)=>{
    const execute=async (input={})=>{
      const page=ready()
      if(!within(input,Object.keys(inputSchema.properties)))throw Error('Invalid tool arguments')
      const result=await run(input,page)
      if(name!=='bos_open_view')ready()
      return result
    }
    const hints={readOnlyHint:annotations?.readOnlyHint===true,untrustedContentHint:name==='bos_dot_inbox'||name==='bos_my_work'}
    try{
      jobs.push(Promise.resolve(registry.registerTool({name,title,description,inputSchema,annotations:hints,execute},{signal}))
        .then(()=>{if(!signal.aborted)ack.add(name)}).catch(()=>{}))
    }catch{}
  }
  const views=['priorities','standards',...role==='owner'?['leads']:[],...['owner','finance'].includes(role)?['finance']:[],
    ...['owner','buyer'].includes(role)&&networks?.length!==0?['traffic']:[]]
  const scope=tool=>{
    if(tool.name!=='bos_my_work')return tool
    const inputSchema=structuredClone(tool.inputSchema)
    inputSchema.properties.view.enum=views
    if(!views.includes('traffic'))delete inputSchema.properties.channel
    else if(networks)inputSchema.properties.channel={type:'string',enum:[...networks],description:'Only for traffic. Defaults to the first allowed channel.'}
    if(!views.includes('finance'))delete inputSchema.properties.currency
    return {...tool,inputSchema}
  }
  for(const tool of tools.filter(t=>!localSeat||t.name==='bos_my_work'))register(scope(tool),async input=>{
    const name=tool.name
    if(name==='bos_my_work'){
      const view=input.view===undefined?'priorities':input.view
      if(!views.includes(view)||'channel' in input&&(view!=='traffic'||networks&&!networks.includes(input.channel))||
        'currency' in input&&view!=='finance'||'locale' in input&&view!=='standards')throw Error('Use an available report')
      if(view==='traffic'&&networks&&!('channel' in input))input={...input,channel:networks[0]}
    }
    if((name==='bos_dot_reply'||'id' in input)&&!uuid(input.id))throw Error('Use an open question id')
    if(name==='bos_dot_reply'&&(typeof input.answer!=='string'||input.answer.length>5400||!input.answer.trim()||
      input.proposal!==undefined&&!within(input.proposal,['type','title','priority','due'])))throw Error('Invalid draft')
    const page=await seat()
    const result=await post('/api/tool',{name,input},signal)
    if(name==='bos_dot_reply'){
      if(!result.delivered||result.id!==input.id)throw Error('Delivery not confirmed')
      // Compatibility with a signed older gateway which acknowledges MCP
      // writes but does not publish an invalidation at commit time.
      const snapshot=await post('/api/me',{seq:page.seq,user:id},signal).catch(()=>null)
      if(!signal.aborted&&snapshot?.me?.id===id)queueChanged(snapshot.seq)
      else queueChanged()
      await page.updated?.(input.id)
    }
    return result
  })
  if(activity)register(activityTool,async input=>{
    if(!activityInput(input))throw Error('Invalid interval')
    await seat()
    return post(activityPath,input,signal)
  })
  for(const extra of extras)register(extra,extra.verifySeat?async input=>{
    await seat()
    return extra.run(input,ready())
  }:extra.run)
  const pending=Promise.all(jobs).then(()=>{if(!signal.aborted)notify()})
  try{registry.waitForToolsUntil?.(pending)}catch{}
}
