import {createRequire} from 'node:module'
import {randomBytes,randomUUID} from 'node:crypto'
import {bundle} from '../build.mjs'
import {start,fake,host} from '../../managed/test/harness.mjs'
import {vault} from '../../managed/secure.mjs'
import {serve} from '../../managed/http.mjs'
import {readFileSync} from 'node:fs'
const {Miniflare,convertV4MiniflareOptions}=createRequire(new URL('../../../site/package.json',import.meta.url))('miniflare')
export const edgeHost=['https://equipment',randomUUID(),'workers.dev'].join('.')
export const credentials=()=>({BOS_EDGE_LINK:randomBytes(32).toString('base64'),BOS_INSTANCE:randomBytes(32).toString('base64'),BOS_PUBLIC_URL:host,BOS_SITES_URL:'https://test-site.example.test'})
export async function fixture({bindings=credentials(),storage,assets,source,client,outboundService,serviceBindings,services}={}){
  source=source||await bundle('worker.mjs',true)
  const options={modules:[{type:'ESModule',path:'worker.mjs',contents:source}],compatibilityDate:'2026-12-18',compatibilityFlags:['nodejs_compat'],durableObjects:{COMPANY:{className:'Office',useSQLite:true}},ip:'127.0.0.1',port:0,bindings,...(outboundService?{outboundService}:{}),...(serviceBindings?{serviceBindings}:{}),
   ...(storage?{durableObjectsPersist:storage}:{}),...(assets?{assets:{binding:'FILES',directory:assets,run_worker_first:true,routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'}}}:{})}
  const opts=()=>services?convertV4MiniflareOptions({ip:'127.0.0.1',port:0,workers:[{...options,name:'company'},...services]}):convertV4MiniflareOptions(options)
  const mf=new Miniflare(opts())
  await mf.ready
  let intercept
  const forward=async(url,init)=>{
    if(new URL(url).origin!==edgeHost)throw Error('No outgoing network in test')
    if(intercept)intercept(url,init)
    return mf.dispatchFetch(url,init)
  }
  const worker=serve(client||{files:{},index:'Test'},forward)
  const local=start(worker)
  const config=local.config
  Object.assign(config,{BOS_EDGE_LINK:bindings.BOS_EDGE_LINK,BOS_EDGE_HOST:edgeHost})
  const call=(actor,path,body,extra={})=>worker.fetch(new Request(host+path,{method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    headers:{...fake(actor),'Content-Type':'application/json',Origin:host,...extra}}),config)
  const request=async(actor,path,body,code=200)=>{
    const r=await call(actor,path,body)
    const content=await r.text()
    if(r.status!==code)throw new Error([actor,path,body?.action||'',r.status,'expected',code,content.slice(0,220)].join(' '))
    return content?JSON.parse(content):{}
  }
  const pin=async()=>{
    const namespace=await mf.getDurableObjectNamespace('COMPANY')
    const key=await vault(config)
    const id=namespace.idFromName('office/1/'+await key.tag('office','tenant'))
    Object.assign(bindings,{BOS_MACHINE_ORIGIN:edgeHost,BOS_INTAKE_OFFICE:id.toString()})
    if(bindings.BOS_CODEX_DEVICE)bindings.BOS_CODEX_OFFICE=id.toString()
    if(bindings.BOS_DOT_OFFICE==='fixture')bindings.BOS_DOT_OFFICE=id.toString()
    await mf.setOptions(opts())
  }
  return {...local,mf,pin,worker,intercept:fn=>{intercept=fn},restart:()=>mf.setOptions(opts()),close:()=>mf.dispose(),request,call,bindings,source}
}
