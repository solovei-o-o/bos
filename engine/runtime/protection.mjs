// Local self-test with fresh disposable keys. No tenant records, connector
// secrets or files are exported. Test capability separately from TLS policy.
import {generateKeyPairSync,randomBytes,sign,verify} from 'node:crypto'
import {createSecureContext} from 'node:tls'
import {testTransport} from './transport.mjs'
import {storageReady} from './sql.mjs'
import {Safe} from './secure.mjs'
import {site,verifyCertificate} from './instance.mjs'
import {resolveSiteActor} from './core.mjs'

const passes=run=>{try{return run()===true}catch{return false}}
function envelopes(){
  const secret=randomBytes(32),sample=randomBytes(64)
  let box,result
  try{
    box=new Safe(secret,'self-test','protection')
    const data=box.wrap('sample',sample)
    result=box.unwrap('sample',data)
    if(!result.equals(sample))return false
    try{box.unwrap('different',data).fill(0);return false}catch{return true}
  }finally{box?.close();result?.fill(0);secret.fill(0);sample.fill(0)}
}
function signatures(){
  const {publicKey,privateKey}=generateKeyPairSync('ml-dsa-65')
  const sample=randomBytes(48),signature=sign(null,sample,privateKey)
  if(!verify(null,sample,publicKey,signature))return false
  sample[0]^=1
  return !verify(null,sample,publicKey,signature)
}
export function protection(instance){
  const {env,c}=instance
  const storage=passes(()=>storageReady(env.DB.handle))
  const sealed=passes(envelopes),signed=passes(signatures)
  const hybrid=passes(()=>!!createSecureContext({minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768'}))
  let until=null
  const valid=passes(()=>{
    until=verifyCertificate(site(c.origin),c.tls).validToDate.getTime()
    return true
  })
  return {at:Date.now(),ok:storage&&sealed&&signed&&hybrid&&valid,storage,envelopes:sealed,signatures:signed,
    hybrid,valid,until,mode:c.strictHybrid?'required':'preferred'}
}
const running=new WeakMap()
export async function fullProtection(instance){
  if(running.has(instance.env))return running.get(instance.env)
  const probe=(async()=>{
    const state=protection(instance)
    const observed=await testTransport(instance.c).catch(()=>({handshake:false,policy:false,fallback:'unknown'}))
    return {...state,...observed,ok:state.ok&&observed.handshake&&observed.policy}
  })()
  running.set(instance.env,probe)
  try{return await probe}finally{running.delete(instance.env)}
}
export async function protectionView(req,instance){
  const {env}=instance
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  if(actor.appRole!=='owner'||actor.mobileGrant)return Response.json({code:'owner_required'},{status:403})
  if(req.method!=='GET')return Response.json({code:'read_only'},{status:405})
  if(new URL(req.url).search)return Response.json({code:'invalid_query'},{status:400})
  const report=await fullProtection(instance)
  await actor.validate(env.DB)
  return Response.json(report)
}
