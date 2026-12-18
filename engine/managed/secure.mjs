// Input identities come only from the authenticated Sites dispatch layer.
// Do not deploy this entry point as a naked Worker accepting public headers.
export const version='7.7.7'
export class Problem extends Error {
  constructor(code,status=422){super(code);this.status=status}
}
export function check(ok,code='invalid',status=422){
  if(!ok)throw new Problem(code,status)
}
export function record(x){return !!x&&typeof x==='object'&&!Array.isArray(x)}
export function one(x,choices){check(choices.includes(x));return x}
export function exact(x,keys){check(record(x)&&Object.keys(x).every(k=>keys.includes(k)));return x}
export const uuid=()=>crypto.randomUUID()
export function uid(s){check(typeof s==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s));return s}
export function words(value,max=240,min=1){
  check(typeof value==='string')
  const s=value.normalize('NFC').trim()
  check(s.length>=min&&s.length<=max&&!/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202a-\u202e\u2066-\u2069]/u.test(s.replace(/\r\n/g,'\n')))
  check(!/(?:\b(?:sk-(?:proj-)?|gh[pousr]_|xox[bapsr]-|github_pat_)[a-zA-Z0-9_-]{20,}|\b\d{7,14}:[a-zA-Z0-9_-]{31,}|-----BEGIN [^-\n]{0,30}PRIVATE KEY-----|(?:#join=|\/invite\/)[a-zA-Z0-9_-]{22,}|\bbearer\s+[a-z0-9._-]{18,})/i.test(s),'secret')
  return s.replace(/\r\n/g,'\n')
}
export function date(v,optional=true){
  if(optional&&(v===''||v==null))return ''
  check(typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'date')
  return v
}
const utf=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true})
function encode(value){
  const bytes=new Uint8Array(value)
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
}
function decode(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),v=>v.charCodeAt(0))}
export async function vault(env){
  check(env.DB&&env.BOS_TENANT&&/^[A-Za-z0-9+/]{43}=$/.test(env.BOS_MASTER),'setup',503)
  const root=await crypto.subtle.importKey('raw',decode(env.BOS_MASTER),'HKDF',false,['deriveKey'])
  const salt=utf.encode('bos/managed/v1/'+env.BOS_TENANT)
  const key=(purpose,alg,usages)=>crypto.subtle.deriveKey(
    {name:'HKDF',hash:'SHA-256',salt,info:utf.encode(purpose)},root,alg,false,usages)
  const [data,mac]=await Promise.all([
    key('sealed records',{name:'AES-GCM',length:256},['encrypt','decrypt']),
    key('indices',{name:'HMAC',hash:'SHA-256',length:256},['sign'])
  ])
  const tag=async(domain,...parts)=>encode(await crypto.subtle.sign('HMAC',mac,utf.encode(JSON.stringify([domain,...parts]))))
  const opts=(iv,meta)=>({name:'AES-GCM',iv,tagLength:128,additionalData:utf.encode(JSON.stringify(['1',...meta]))})
  const seal=async(meta,value)=>{
    const iv=crypto.getRandomValues(new Uint8Array(12))
    const ciphertext=await crypto.subtle.encrypt(opts(iv,meta),data,utf.encode(JSON.stringify(value)))
    return '1.'+encode(iv)+'.'+encode(ciphertext)
  }
  const open=async(meta,box)=>{
    const [v,iv,c,extra]=box.split('.')
    check(v==='1'&&iv&&c&&!extra,'sealed',503)
    return JSON.parse(dec.decode(await crypto.subtle.decrypt(opts(decode(iv),meta),data,decode(c))))
  }
  return {tag,seal,open}
}
export async function who(req,env,key){
  const h=req.headers,id=h.get('oai-authenticated-user-id'),email=h.get('oai-authenticated-user-email')
  if(!id||!email)return null
  check(id.length<=512&&email.length<=320,'signin',401)
  let name=h.get('oai-authenticated-user-full-name')||''
  if(h.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){
    try{name=decodeURIComponent(name)}catch{name=''}
  }
  name=(name.trim()||email.split('@')[0]).normalize('NFC').replace(/[\p{Cc}\p{Cf}<>]/ug,'').slice(0,54)||'Member'
  return {sub:await key.tag('site account',id),name,
    founder:!!env.BOS_OWNER_LOGIN&&email.toLowerCase()===env.BOS_OWNER_LOGIN.toLowerCase()}
}
export function constant(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false
  let v=0
  for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i)
  return v===0
}
export async function readJson(req,cap=16384){
  check(/^application\/json(?:$|;)/i.test(req.headers.get('content-type')||''),'type',415)
  check(req.body,'invalid',400)
  const r=req.body.getReader(),buf=new Uint8Array(cap)
  let used=0
  for(;;){
    const {value,done}=await r.read()
    if(done)break
    if(used+value.byteLength>cap){void r.cancel().catch(()=>{});throw new Problem('size',413)}
    buf.set(value,used)
    used+=value.byteLength
  }
  try{return JSON.parse(dec.decode(buf.subarray(0,used)))}catch{throw new Problem('invalid',400)}
}
