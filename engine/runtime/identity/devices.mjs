import {webcrypto} from 'node:crypto'
import {uid,token,digest,isToken,requireThat as check,permit,one,time,single,rate} from '../rooms/base.mjs'
import {fields} from '../erp/policy.mjs'
import {audit,browser} from './store.mjs'

const sigLength=/^[a-zA-Z0-9_-]{86}$/
const EC={name:'ECDSA',namedCurve:'P-256'}
const publicKey=p=>{
  fields(p,['x','y'])
  for(const v of [p.x,p.y])check(isToken(v)&&Buffer.from(v,'base64url').toString('base64url')===v)
  return JSON.stringify({kty:'EC',crv:'P-256',x:p.x,y:p.y})
}
function canProve(ctx,purpose){
  const block=ctx.policy.blocked
  check(!block||block==='device'||block==='revoked'||(block==='method'&&purpose==='use'),403,'sign_in_policy')
}
function clean(db,at){
  db.prepare('DELETE FROM bos_access_challenges WHERE expires<=?').run(at)
  db.prepare('DELETE FROM bos_access_proofs WHERE expires<=?').run(at)
}
export function challenge(ctx,b){
  fields(b,['action','publicKey','purpose','name'])
  check(one(b.purpose,['register','use'])&&(b.purpose==='register'?single(b.name,56):b.name===''))
  canProve(ctx,b.purpose)
  const {db,w,issuer,subject}=ctx,nonce=token(),at=Date.now(),fingerprint=digest(publicKey(b.publicKey))
  rate({db,person:subject},'access.challenge',30)
  const purpose=JSON.stringify([b.purpose,b.name])
  clean(db,at)
  db.prepare('INSERT INTO bos_access_challenges VALUES(?,?,?,?,?,?,?)').run(w,subject,issuer,digest(nonce),fingerprint,purpose,at+90000)
  return {nonce,message:message(ctx,nonce,fingerprint,purpose)}
}
function message(ctx,nonce,fingerprint,purpose){
  return JSON.stringify(['bOS-browser-proof/v1',ctx.origin,ctx.subject,nonce,fingerprint,purpose])
}
export async function prove(ctx,b){
  fields(b,['action','nonce','publicKey','signature'])
  check(isToken(b.nonce)&&typeof b.signature==='string'&&sigLength.test(b.signature))
  const {db,w,subject,issuer,key,owner}=ctx
  const p=publicKey(b.publicKey),fingerprint=digest(p)
  rate({db,person:subject},'access.prove',32)
  const row=db.prepare(`DELETE FROM bos_access_challenges WHERE workspace=? AND subject=? AND issuer=?
    AND nonce=? AND fingerprint=? AND expires>? RETURNING purpose,expires`).get(w,subject,issuer,digest(b.nonce),fingerprint,Date.now())
  check(row,403,'challenge_expired')
  const [purpose,name]=JSON.parse(row.purpose)
  const valid=await webcrypto.subtle.importKey('jwk',JSON.parse(p),EC,false,['verify']).then(k=>webcrypto.subtle.verify(
    {name:'ECDSA',hash:'SHA-256'},k,Buffer.from(b.signature,'base64url'),Buffer.from(message(ctx,b.nonce,fingerprint,row.purpose))))
    .catch(()=>false)
  check(valid,403,'invalid_proof')
  await ctx.actor.validate(ctx.env.DB)
  return db.transaction(()=>{
    const policy=browser(ctx).policy
    canProve({policy},purpose)
    check(row.expires>Date.now(),403,'challenge_expired')
    const at=time()
    let record=db.prepare(`SELECT id,member,actor,state FROM bos_access_devices WHERE workspace=? AND fingerprint=?`).get(w,fingerprint)
    if(!record){
      check(purpose==='register',404,'device_unknown')
      rate({db,person:subject},'access.registration',8,3600000)
      check(db.prepare("SELECT count(*) n FROM bos_access_devices WHERE workspace=? AND member=? AND state!='revoked'").get(w,key).n<20,409,'device_limit')
      const id=uid()
      db.prepare('INSERT INTO bos_access_devices VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(w,id,key,subject,name,p,fingerprint,owner?'approved':'pending',at,at)
      audit(ctx,owner?'enroll':'request','device',id)
      record={id,state:owner?'approved':'pending',actor:subject,member:key}
    }
    permit(record.actor===subject&&record.member===key)
    check(record.state!=='revoked',403,'device_revoked')
    db.prepare('UPDATE bos_access_devices SET seen=? WHERE id=? AND workspace=?').run(at,record.id,w)
    if(record.state==='approved'){
      db.prepare('INSERT OR REPLACE INTO bos_access_proofs VALUES(?,?,?,?,?)').run(w,subject,issuer,record.id,Date.now()+1800000)
    }
    return {...browser(ctx),deviceCode:fingerprint.slice(0,12),pendingId:record.state==='pending'?record.id:undefined}
  }).immediate()
}
