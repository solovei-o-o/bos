// Optional owner workstation. A native client is a public client, not proof
// of the caller's identity. It needs a short owner-issued pairing window,
// S256, the same signed in owner in bOS and separate confirmation in the UI.
// No chat, event subscription, action or draft scope is issued here.
import {randomBytes} from 'node:crypto'

export function callbackPort(uri){
  const found=typeof uri==='string'&&/^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})\/callback$/.exec(uri)
  return found&&+found[1]>=1024&&+found[1]<=65535?Number(found[1]):undefined
}
function supported(m){
  if(!Array.isArray(m?.redirect_uris)||m.redirect_uris.length!==1||!callbackPort(m.redirect_uris[0]))return false
  if(m.application_type!=='native'||m.client_name!=='Codex'||m.token_endpoint_auth_method!=='none')return false
  if(m.response_types?.length!==1||m.response_types[0]!=='code'||!Array.isArray(m.grant_types)||
     !m.grant_types.includes('authorization_code')||m.grant_types.some(t=>!['authorization_code','refresh_token'].includes(t)))return false
  const scopes=typeof m.scope==='string'?m.scope.split(' '):[]
  return scopes.includes('focus:read')&&scopes.every(s=>['focus:read','offline_access'].includes(s))
}
const pendingKey='dot-link-v1/codex-registration'
const liveKey='dot-link-v1/codex-connection'
export function ownerDevice(storage,access,current,same){
  const owner=async(user,base)=>access.resolve(user)?.role==='owner'&&await current(user,base)
  const ready=(row,phase)=>row?.phase===phase&&row.until>Date.now()
  async function revoke(user){
    await storage.transaction(async tx=>{
      for(const key of [pendingKey,liveKey]){
        const row=await tx.get(key)
        if(row?.user===user)await tx.delete(key)
      }
    })
  }
  async function status(user,base){
    if(!base||!await owner(user,base))return {connected:false}
    const [guest,live]=await Promise.all([storage.get(pendingKey),storage.get(liveKey)])
    const valid=r=>r?.user===user&&same(r.base,base)&&r.until>Date.now()
    return {connected:valid(live),...(valid(guest)?{pending:guest.until}:{})}
  }
  async function arm(user,base){
    if(!base||!await owner(user,base))return
    const row={user,base,nonce:randomBytes(24).toString('hex'),phase:'issued',until:Date.now()+600000}
    // An existing workstation must be disconnected explicitly to replace it.
    const ok=await storage.transaction(async tx=>{
      const live=await tx.get(liveKey)
      if(live?.user===user&&same(live.base,base)&&live.until>Date.now())return false
      await tx.put(pendingKey,row)
      return true
    })
    if(ok)return {connected:false,pending:row.until}
  }
  async function enroll(m){
    if(!supported(m))return false
    const before=await storage.get(pendingKey)
    if(!ready(before,'issued')||!await owner(before.user,before.base))return false
    return storage.transaction(async tx=>{
      const row=await tx.get(pendingKey)
      if(!ready(row,'issued')||!same(row.nonce,before.nonce))return false
      await tx.put(pendingKey,{...row,uri:m.redirect_uris[0],phase:'registered'})
      return true
    })
  }
  async function reserve(uri){
    if(!callbackPort(uri))return
    const before=await storage.get(pendingKey)
    if(!ready(before,'registered')||uri!==before.uri||!await owner(before.user,before.base))return
    return storage.transaction(async tx=>{
      const row=await tx.get(pendingKey)
      if(!ready(row,'registered')||!same(row.nonce,before.nonce)||uri!==row.uri)return
      await tx.put(pendingKey,{...row,phase:'confirm'})
      return row
    })
  }
  async function authorized(user,attempt){
    if(!attempt||attempt.user!==user||!await owner(user,attempt.base))return false
    const row=await storage.get(pendingKey)
    return ready(row,'confirm')&&same(row.nonce,attempt.nonce)
  }
  async function save(user,attempt,link){
    if(!await authorized(user,attempt))return false
    return storage.transaction(async tx=>{
      const row=await tx.get(pendingKey)
      if(!ready(row,'confirm')||!same(row.nonce,attempt.nonce))return false
      await tx.delete(pendingKey)
      await tx.put(liveKey,{user,base:row.base,link,until:Date.now()+30*86400000})
      return true
    })
  }
  async function active(user,link){
    const row=await storage.get(liveKey)
    return row?.user===user&&same(link,row.link)&&row.until>Date.now()&&await owner(user,row.base)
  }
  return {arm,enroll,reserve,authorized,save,active,status,revoke}
}
