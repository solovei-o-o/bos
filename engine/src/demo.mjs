// Only bundled by the native app. Disposable, encrypted tenant. No command
// line secrets, disk key, network integrations or routes into an existing site.
import {randomUUID} from 'node:crypto'
import {load,openPreview,runPreview} from './preview-runtime.mjs'
const {check,workspace}=await load('instance')
const {resources}=await load('http')
const {handleSiteApi}=await load('core')
const {customerApi}=await load('rooms/handler')

const scenario={
  uk:['Марта','Привіт! Хочу обговорити проєкт. Коли можемо зустрітися в п’ятницю?'],
  ru:['Марта','Привет! Хочу обсудить проект. Когда можем встретиться в пятницу?'],
  en:['Marta','Hi! I’d like to discuss the project. When can we meet on Friday?'],
  he:['מרתה','היי! אשמח לדבר על הפרויקט. מתי נוכל להיפגש ביום שישי?']
}
const allowed=new Set(['pulse','state','read','message','personal','note','track','propose','choose','decline','withdraw',
  'deliver','review','market','document','draft','issue','returnDocument','sign','focus','endLive'])
async function seed(store,account,locale){
  const {c,env}=store,[name,intro]=scenario[locale]
  const inner=(path,body,session)=>new Request(c.origin+'/api/'+path,{method:'POST',headers:{
    'Content-Type':'application/json',origin:c.origin,'cf-connecting-ip':'127.0.0.1',
    ...(session?{cookie:session.split(';')[0]}:{})},body:JSON.stringify(body)})
  const response=await handleSiteApi(inner('leadgen/auth/login',{login:account.email,password:account.password}),env)
  const employee=response.headers.getSetCookie()[0]
  check(response.ok&&/^__Host-leadgen_session=[a-f0-9]{64}; /.test(employee))
  const staff=body=>customerApi(inner('bos/clients',{...body,requestId:randomUUID()},employee),env,workspace)
  const {settings:s}=await (await staff({action:'list'})).json()
  const setting=await staff({action:'configure',revision:s.revision,enabled:true,trading:true,
    source:s.sources.find(v=>v.name==='Direct').id,headline:'Forma Studio',intro:''})
  check(setting.ok)
  const entered=await customerApi(inner('bos/visit',{action:'visit',name,intro,allow:true,requestId:randomUUID()}),env,workspace)
  const customer=entered.headers.getSetCookie()[0],{id:room}=await entered.json()
  check(entered.ok&&/^__Host-bosclient-[a-f0-9]{16}=[a-zA-Z0-9_-]{43}; /.test(customer))
  return {employee,customer,room}
}
export async function demo(locale){
  check(Object.hasOwn(scenario,locale))
  return openPreview({prefix:'bos-scene-',folder:'studio',company:'Forma Studio · DEMO',
    email:'studio@demo.example',ports:[15000,45100]},async(store,account)=>{
    const identity=await seed(store,account,locale)
    const asset=resources()
    // This is the whole HTTP surface. No company login, connector, clock,
    // visitor creation, upload, invite, attachment or remote assistant route.
    const route=async request=>{
      const {pathname:path}=new URL(request.url)
      if(['GET','HEAD'].includes(request.method)){
        if(path==='/tour')return asset('/client',request)
        if(path==='/service.css'||path.startsWith('/assets/')||path.startsWith('/ym-')){
          const item=asset(path,request)
          if(item)return item
        }
      }
      if(request.method==='POST'&&['/api/bos/clients','/api/bos/client'].includes(path)){
        const body=await request.clone().json().catch(()=>null)
        if(body?.room===identity.room&&allowed.has(body.action))return customerApi(request,store.env,workspace)
      }
      return Response.json({code:'demo_scope'},{status:404})
    }
    return {identity,route}
  })
}
runPreview(import.meta.url,demo)
