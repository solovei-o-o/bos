import {homedir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {X509Certificate} from 'node:crypto'
import {credentials,plan,namespace,ensure,keyName,validate} from './kube.mjs'
import {read as privateFile} from '../secure.mjs'
const asList=items=>({apiVersion:'v1',kind:'List',items})
export function client(o,context){
  ensure(/^[A-Za-z0-9][A-Za-z0-9_.@:/-]{0,299}$/.test(context??''),'Supply the exact kubectl context name')
  // Do not surface stderr. kubectl schema/admission failures can repeat a
  // manifest or Secret. No Secrets in argv or last-applied annotations.
  function run(args,input,timeout=50000){
    const p=spawnSync('kubectl',['--context',context,'-n',o.namespace,...args],
      {cwd:homedir(),env:{...process.env,HOME:homedir()},input:input===undefined?undefined:Buffer.isBuffer(input)?input:JSON.stringify(input),
       timeout,maxBuffer:16*1024*1024,stdio:['pipe','pipe','pipe']})
    const reason=p.error?.code==='ETIMEDOUT'?'timeout':p.error?.code==='ENOENT'?'kubectl is missing':
      (p.stderr?.toString().match(/\((NotFound|Forbidden|AlreadyExists|Conflict|Invalid|Unauthorized|BadRequest)\)/)?.[1]??'check connectivity, storage and events')
    ensure(p.status===0,'kubectl '+args.slice(0,2).join(' ')+' failed ('+reason+')')
    return p.stdout
  }
  const read=(...args)=>run(args).toString().trim()
  const lookup=(name,path)=>read('get',name,'--ignore-not-found','-o','jsonpath='+path)
  const checkOffice=(create=false)=>{
    const actual=lookup('namespace/'+o.namespace,'{.metadata.name}')
    if(!actual&&create){run(['create','-f','-'],namespace(o));return}
    ensure(actual===o.namespace&&lookup('namespace/'+o.namespace,'{.metadata.annotations.bos\\.workspace/tenant}')===o.tenant,
      'Cluster, namespace or company ID mismatch')
  }
  const apply=items=>{if(items.length)run(['apply','--server-side','--field-manager=bos-install','-f','-'],asList(items))}
  const wait=name=>{
    console.info('Checking '+name)
    run(['rollout','status',name,'--timeout=210s'],undefined,218000)
  }
  const removeSecret=name=>run(['delete','secret',name,'--ignore-not-found'])
  return {context,namespace:o.namespace,run,read,lookup,checkOffice,apply,wait,removeSecret}
}
export function installed(c,o,successor){
  c.checkOffice()
  // A stale local profile cannot roll a cluster back to retired keys.
  const editions=successor?[o,successor]:[o]
  const current=c.lookup('statefulset/bos-office','{.spec.template.spec.volumes[?(@.name=="keys")].secret.secretName}')
  ensure(editions.some(x=>keyName(x,'bos-office')===current),'Use the current office profile or resume a pending certificate change')
  const pg=c.lookup('statefulset/bos-pg','{.spec.template.spec.volumes[?(@.name=="keys")].secret.secretName}')
  ensure(editions.some(x=>keyName(x,'bos-pg')===pg),'Resume the pending certificate change with its original profile')
}
export function expiration(keys){
  return {webCertificate:new X509Certificate(keys.cert).validToDate,servicesCertificate:new X509Certificate(keys.pgCert).validToDate}
}
export function ready(c){
  for(const name of ['statefulset/bos-pg','deployment/bos-redis','deployment/bos-worker','statefulset/bos-office'])c.wait(name)
  if(c.lookup('deployment/bos-models','{.metadata.name}'))c.wait('deployment/bos-models')
  c.run(['exec','bos-office-0','-c','office','--','node','docker/health.mjs'])
  // Check the connected installation, not merely that the HTTPS port opened.
  const info=JSON.parse(c.read('exec','bos-office-0','-c','office','--','node','runtime/cluster/probe.mjs'))
  ensure(info.postgres&&info.redis&&info.worker,'PostgreSQL, Redis or worker connectivity check failed')
  return info
}
// Resolve only an explicitly named registry. Never copy a workstation's
// entire Docker config, local credential helpers or an unrelated registry.
export function pullCredential(options,file=process.env.BOS_CLUSTER_PULL_FILE){
  if(!options.pullSecret||!file)return null
  validate(options)
  const name=options.pullSecret,registry=options.image.split('/')[0]
  ensure(registry.includes('.')||registry.includes(':'),'Use the explicit registry host in the pinned image address')
  let auth
  try{
    const config=JSON.parse(privateFile(file,65536))
    auth=config.auths[registry]?.auth
  }catch{}
  ensure(typeof auth==='string'&&/^[A-Za-z0-9+/]{4,16384}={0,2}$/.test(auth),'Provide a private Docker auth file for this registry')
  const bytes=Buffer.from(auth,'base64')
  try{
    const split=bytes.indexOf(58)
    ensure(bytes.toString('base64')===auth&&split>0&&split<bytes.length-1&&!bytes.some(b=>b===0||b===10||b===13),
      'Invalid registry credential')
    const config=Buffer.from(JSON.stringify({auths:{[registry]:{auth}}}))
    try{
      return {apiVersion:'v1',kind:'Secret',metadata:{name,namespace:options.namespace},immutable:true,
        type:'kubernetes.io/dockerconfigjson',data:{'.dockerconfigjson':config.toString('base64')}}
    }finally{config.fill(0)}
  }finally{bytes.fill(0)}
}
function checkPull(c,options){
  if(!options.pullSecret)return
  const name='secret/'+options.pullSecret
  let type=c.lookup(name,'{.type}')
  if(!type){
    const value=pullCredential(options)
    ensure(value,'Set an image pull secret in the tenant namespace or supply BOS_CLUSTER_PULL_FILE')
    c.run(['create','-f','-'],value)
    type=c.lookup(name,'{.type}')
  }
  ensure(['kubernetes.io/dockerconfigjson','kubernetes.io/dockercfg'].includes(type),'Incompatible registry secret type')
}
export function services(c,p,resources=plan(p.options)){
  const {options,keys,bootstrap}=p
  c.checkOffice(!!bootstrap)
  checkPull(c,options)
  const existing=new Set(c.read('get','secrets','-o','name').split('\n'))
  for(const item of credentials(options,keys,bootstrap)){
    if(!existing.has('secret/'+item.metadata.name))c.run(['create','-f','-'],item)
    else ensure(c.lookup('secret/'+item.metadata.name,'{.immutable}')==='true','Refusing to use mutable credentials')
  }
  // Bring up policies before Pods. A failed initialization is resumable.
  const isWork=x=>x.kind==='Deployment'||x.kind==='StatefulSet'
  c.apply(resources.filter(x=>!isWork(x)))
  c.apply(resources.filter(x=>isWork(x)&&['bos-pg','bos-redis'].includes(x.metadata.name)))
  c.wait('statefulset/bos-pg')
  c.wait('deployment/bos-redis')
}
export function stage(c,p,resources=plan(p.options)){
  const {keys,bootstrap}=p
  services(c,p,resources)
  if(p.options.providers?.length){
    c.apply(resources.filter(x=>x.kind==='Deployment'&&x.metadata.name==='bos-models'))
    c.wait('deployment/bos-models')
  }else if(c.lookup('deployment/bos-models','{.metadata.name}')){
    // The office's egress policy was already narrowed by services().
    c.run(['delete','deployment/bos-models','service/bos-models','networkpolicy/bos-models','--ignore-not-found'])
  }
  c.apply(resources.filter(x=>['Deployment','StatefulSet'].includes(x.kind)&&['bos-office','bos-worker'].includes(x.metadata.name)))
  const report=ready(c)
  if(bootstrap)c.removeSecret('bos-first-use')
  return {...report,...expiration(keys)}
}
