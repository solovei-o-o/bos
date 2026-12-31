import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {resolveSiteActor} from '../runtime/core.mjs'
import {permit} from '../runtime/rooms/base.mjs'

// Probe the actual tenant key derivation without writing a fixture to a live
// office. No claims about the client's TLS handshake or server disk format.
function probe(key){
  const challenge=randomBytes(32),iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const sealed=Buffer.concat([cipher.update(challenge),cipher.final()])
  const open=payload=>{
    const reader=createDecipheriv('aes-256-gcm',key,iv)
    reader.setAuthTag(cipher.getAuthTag())
    return Buffer.concat([reader.update(payload),reader.final()])
  }
  if(!challenge.equals(open(sealed)))return false
  sealed[0]^=1
  try{open(sealed);return false}catch{return true}
}
export async function protection(req,{env,context}){
  const actor=await resolveSiteActor(req,env)
  permit(actor.appRole==='owner'&&req.method==='GET')
  await actor.validate(env.DB)
  const db=env.DB.handle
  const storage=!!db.prepare('SELECT 1 FROM bos_edge_grants g INNER JOIN bos_instance i ON i.id=g.tenant WHERE g.singleton=1 AND g.owner=?').get(context.p.id)
  const envelopes=['object','connectors','data'].every(name=>probe(Buffer.from(context.key(name),'hex')))
  // This endpoint can only be invoked through the verified Sites envelope.
  const gateway=!!env.BOS_SITES_SEAT&&env.LEADGEN_SITE_ORIGIN===new URL(req.url).origin
  const lock=!!env.BOS_STEP_UP(actor)
  return Response.json({at:Date.now(),server:true,ok:storage&&envelopes&&gateway,storage,envelopes,gateway,lock})
}
