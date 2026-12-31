// The only outbound API surface for managed Core agents. Origins are fixed in
// the signed distribution. No provider response becomes a tool call or a URL.
import {agentCatalog as kit,containsCredential,seal,unpack} from '../core.mjs'
import {requireThat as check,one,single,paragraph} from '../rooms/base.mjs'

const origin=kind=>'https://'+kit.domain[kind]+(kind==='openrouter'?'/api/v1':'/v1')
const invalid=()=>check(false,502,'ai_invalid_reply')
const source=(w,id,kind)=>['bos/core/provider/v1',w,id,kind]
export const secretBox=(ctx,id,kind,value)=>seal(ctx.env,source(ctx.w,id,kind),value)
export const recover=(ctx,p)=>unpack(ctx.env,source(ctx.w,p.id,p.kind),p.credential)
export function credential(kind,value){
  check(one(kind,kit.hosted))
  check(typeof value==='string'&&value.length<=512&&/^[A-Za-z0-9._~+-]{18,512}$/.test(value),422,'ai_key')
  return value
}
async function request(transport,kind,key,path,signal,data,max=196608){
  check(one(kind,kit.hosted))
  const headers={Accept:'application/json'}
  if(key){
    credential(kind,key)
    if(kind==='anthropic')Object.assign(headers,{'x-api-key':key,'anthropic-version':'2023-06-01'})
    else headers.Authorization='Bearer '+key
  }
  if(data)headers['Content-Type']='application/json'
  const timeout=AbortSignal.timeout(data?90000:12000)
  const guard=signal?AbortSignal.any([signal,timeout]):timeout
  try{
    guard.throwIfAborted()
    const res=await transport(origin(kind)+path,{
      method:data?'POST':'GET',signal:guard,redirect:'error',referrerPolicy:'no-referrer',
      credentials:'omit',cache:'no-store',headers,...(data?{body:JSON.stringify(data)}:{})})
    if(!res.ok){
      await res.body?.cancel().catch(()=>{})
      const code=({401:'ai_key',402:'ai_balance',403:'ai_policy',404:'ai_model',429:'ai_rate'})[res.status]
      check(false,502,code??'ai_provider')
    }
    if(!/^application\/json\b/i.test(res.headers.get('content-type')||'')||!res.body||
        Number(res.headers.get('content-length')??0)>max){
      await res.body?.cancel().catch(()=>{})
      invalid()
    }
    const chunks=[]
    let size=0
    for await(const buf of res.body){
      if((size+=buf.length)>max)invalid()
      chunks.push(buf)
    }
    const value=JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if(!value||value.error)invalid()
    return value
  }catch(e){
    if(e?.name==='RequestDenied')throw e
    check(false,502,guard.aborted?'ai_timeout':'ai_unreachable')
  }
}
// Catalogue prices are a comparison aid, never an invoice or a guarantee.
// A negative OpenRouter price means the router has no fixed base price.
function rates(price){
  if(!price)return {}
  const usd=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,7})(?:\.\d{1,20})?$/.test(v)?Number(v):null
  const input=usd(price.prompt),output=usd(price.completion),request=usd(price.request??'0')
  if([input,output,request].includes(null))return {}
  return {rates:{input:input*1000000,output:output*1000000,request}}
}
function modelLabel(item,kind,token){
  const id=item?.id
  if(!kit.modelId(kind,id)||token&&id.includes(token)||containsCredential(id))return
  const name=item.name??item.display_name
  if(kind==='openrouter'&&item.architecture?.output_modalities&&!item.architecture.output_modalities.includes?.('text'))return
  return {id,...(kind==='openrouter'?rates(item.pricing):{}),name:single(name,135)&&!containsCredential(name)&&(!token||!name.includes(token))?name:id}
}
// Listing models and checking a credential never starts inference.
export async function inspect(transport,kind,key){
  check(one(kind,kit.hosted))
  if(kind!=='openrouter'||key)credential(kind,key)
  if(kind==='openrouter'&&key){
    const value=await request(transport,kind,key,'/key')
    if(!value?.data||typeof value.data!=='object')invalid()
  }
  const route=kind==='anthropic'?'/models?limit=100':'/models'
  const {data}=await request(transport,kind,kind==='openrouter'?'':key,route,undefined,undefined,8*1024*1024)
  if(!Array.isArray(data))invalid()
  const map=new Map()
  for(const item of data.slice(0,2500)){
    const row=modelLabel(item,kind,key)
    if(row)map.set(row.id,row)
  }
  if(!map.size)invalid()
  return {models:[...map.values()].sort((a,b)=>a.id.localeCompare(b.id))}
}
// This public preview is advisory. Account policy and endpoint availability
// are resolved at inference time with the same strict routing flags.
export async function catalog(transport,kind,key){
  if(kind!=='openrouter')return inspect(transport,kind,key)
  const [list,report]=await Promise.all([
    inspect(transport,kind,''),
    request(transport,kind,'','/endpoints/zdr',AbortSignal.timeout(6000),undefined,8*1024*1024).catch(()=>null)
  ])
  const entries=report?.data
  if(!Array.isArray(entries)||!entries.length||entries.length>12000)return list
  const routes=new Map()
  for(const entry of entries){
    const id=entry?.model_id
    if(!kit.modelId(kind,id))continue
    routes.set(id,(routes.get(id)??0)+1)
  }
  if(!routes.size)return list
  return {models:list.models.map(row=>({...row,zdr:routes.get(row.id)??0}))}
}
export async function validate(transport,kind,key,model){
  check(kit.modelId(kind,model),422,'ai_model')
  check(!model.includes(credential(kind,key)),422,'ai_model')
  const {models}=await inspect(transport,kind,key)
  check(models.some(m=>m.id===model),422,'ai_model')
}
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000?n:null
export function output(message,input,output){
  const text=typeof message==='string'?message.trim():''
  if(!paragraph(text,8500)||containsCredential(text))invalid()
  return {message:text,input:count(input),output:count(output)}
}
function decode(kind,r,key){
  const {usage:u}=r
  let response
  if(kind==='openrouter'){
    const c=r.choices?.[0],m=c?.message
    if(r.choices?.length!==1||c?.finish_reason!=='stop'||m?.role!=='assistant'||m.tool_calls?.length||m.function_call||m.refusal)invalid()
    response=output(m.content,u?.prompt_tokens,u?.completion_tokens)
  }else if(kind==='openai'){
    if(r.status!=='completed'||!Array.isArray(r.output)||
       r.output.some(o=>o.type!=='message'&&o.type!=='reasoning'))invalid()
    const blocks=r.output.filter(o=>o.type==='message'&&o.role==='assistant').flatMap(o=>o.content)
    if(blocks.some(b=>b?.type!=='output_text'||typeof b.text!=='string'))invalid()
    response=output(blocks.map(b=>b.text).join('\n'),u?.input_tokens,u?.output_tokens)
  }else{
    if(r.role!=='assistant'||!['end_turn','stop_sequence'].includes(r.stop_reason)||!Array.isArray(r.content)||
        r.content.some(c=>!['text','thinking','redacted_thinking'].includes(c.type)))invalid()
    const input=typeof u?.input_tokens==='number'?u.input_tokens+(u.cache_creation_input_tokens??0)+(u.cache_read_input_tokens??0):null
    response=output(r.content.filter(b=>b.type==='text').map(b=>b.text).join('\n'),input,u?.output_tokens)
  }
  if(response.message.includes(key))invalid()
  return response
}
export async function infer(transport,{kind,model},key,{instruction,prompt},signal,reportCost){
  check(one(kind,kit.hosted)&&kit.modelId(kind,model),422,'ai_model')
  credential(kind,key)
  const user={role:'user',content:prompt},n=kit.limits.answer
  const [path,body]=kind==='openrouter'?['/chat/completions',{
    model,stream:false,max_tokens:n,provider:{data_collection:'deny',zdr:true},
    messages:[{role:'system',content:instruction},user]
  }]:kind==='openai'?['/responses',{
    model,store:false,instructions:instruction,input:prompt,max_output_tokens:n
  }]:['/messages',{model,system:instruction,max_tokens:n,messages:[user]}]
  const reply=await request(transport,kind,key,path,signal,body)
  const cost=reply?.usage?.cost
  const nanos=kind==='openrouter'&&Number.isFinite(cost)&&cost>=0&&cost<=10000?Math.round(cost*1e9):null
  // Truncated or otherwise unusable replies can still have a reported cost.
  // Never interpret absent accounting information as a free request.
  if(nanos!==null)reportCost?.(nanos)
  const result=decode(kind,reply,key)
  return nanos===null?result:{...result,costNano:nanos}
}
