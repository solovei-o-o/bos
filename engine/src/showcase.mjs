// Local, reproducible Orbit Studio experience. Launch only from a new demo
// process. No saved credentials, real workspace directory or provider access.
import {load,openPreview,runPreview} from './preview-runtime.mjs'
import {copy,seed} from './demo-seed.mjs'
const {check}=await load('instance')
const {router}=await load('http')
const {append}=await load('work/events')
const {handleSiteApi}=await load('core')
const cookie=s=>s.split(';',1)[0]

export async function showcase(lang='uk'){
  check(Object.hasOwn(copy,lang))
  return openPreview({prefix:'bos-orbit-studio-',folder:'workspace',company:'Orbit Studio · DEMO',
    email:'employee@company.example',ports:[22000,45099]},async(store,account)=>{
    store.env.BOS_LOCAL_REHEARSAL=true
    const normal=router(store)
    const {identity,presence,assign,progress}=await seed(store,account,lang,normal,{handleSiteApi,append,check})
    const allowed=[identity.employee,identity.colleague,identity.customer,identity.buyer,identity.finance].map(cookie)
    const refuse=()=>Response.json({code:'demo_scope'},{status:403})
    const route=async req=>{
      const path=new URL(req.url).pathname,read=req.method==='GET'||req.method==='HEAD'
      // WebKit intentionally omits credentials on this static PWA request.
      if(read&&path==='/ym-notify/manifest.json')return normal(req)
      const jar=(req.headers.get('cookie')||'').split(/;\s*/)
      const active=allowed.filter(item=>jar.includes(item))
      if(active.length!==1)return refuse()
      const client=active[0]===allowed[2]
      if(path==='/api/bos/visit'){
        if(!client||req.method!=='POST'||(await req.clone().json().catch(()=>null))?.action!=='welcome')return refuse()
      }else if(path.startsWith('/api/')){
        if(client!==(path==='/api/bos/client')||path.endsWith('/upload'))return refuse()
        if(!read&&(/^\/api\/(?:leadgen\/(auth|access|phone|mail)|admin\/|worker-order|bos\/(connectors|company)|team\/(login-keys|frontier|connections|external|oauth|model|send-mail|telegram|google|slack|push))/.test(path)))return refuse()
        if(!read&&['/api/bos/client','/api/bos/clients'].includes(path)){
          const body=await req.clone().json().catch(()=>null)
          if(body?.room&&body.room!==identity.room||['signOut','invite','recover','recovery','configure','assign','access','link'].includes(body?.action))return refuse()
        }
      }else if(!read||(!path.startsWith('/assets/')&&!path.startsWith('/ym-')&&!path.endsWith('.css')&&!['/favicon.ico',...(client?['/client']:['/crm','/buyer'])].includes(path)))return refuse()
      return normal(req)
    }
    return {identity,route,presence,assign,progress}
  })
}
runPreview(import.meta.url,showcase)
