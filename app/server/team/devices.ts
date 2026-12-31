import {randomBytes} from 'node:crypto'
import {z} from 'zod'
import {privateHeaders} from '../identity.ts'
import {cookie,teamCookie,teamDigest,readTeamPrincipal} from './session.ts'
import {audit,conflict,forbidden,input,now,sha,type Team} from './access.ts'
import {personalKey,privateRow} from './expedition.ts'
import type {TeamEnv} from './access.ts'

const request=z.discriminatedUnion('action',[
  z.object({action:z.literal('allow'),device:z.enum(['macOS','iOS','Android']),code:z.string().regex(/^[a-f0-9]{24}$/)}).strict(),
  z.object({action:z.literal('revoke'),id:z.uuid()}).strict(),
])
const exchange=z.object({device:z.enum(['macOS','iOS','Android']),verifier:z.string().regex(/^[a-f0-9]{64}$/)}).strict()

// The app retains 256 random bits. The user confirms only a 96-bit digest
// in an authenticated browser. Neither value appears in a URL or audit log.
export const deviceChallenge=(device:string,secret:string)=>sha('astra/v1/'+device+'/'+secret).slice(0,24)
const deviceProof=(env:TeamEnv,code:string)=>env.ASTRA_MOBILE_ORIGIN
  ?sha('astra/device/v2/'+env.ASTRA_MOBILE_ORIGIN+'/'+code):sha(code)
export async function devices(req:Request,t:Team,env:TeamEnv={}){
  const {db,fence}=t
  const key=personalKey(t),parent=teamDigest(req)
  const panel=!!parent&&!!await db.prepare('SELECT 1 FROM lg_astra_windows WHERE child=?').bind(parent).first()
  if(req.method!=='GET'){
    const data=await input(req,request)
    if(data.action==='allow'){
      if(!parent||panel)throw forbidden()
      const id=crypto.randomUUID(),ms=Date.now()
      const op=db.prepare(`INSERT INTO lg_astra_devices(id,workspace_id,member_id,identity,device,proof,parent,expires,created_at)
        SELECT ?,?,?,?,?,?,?,min(?,s.expires),? FROM lg_team_sessions s
        WHERE s.hash=? AND s.workspace_id=? AND s.member_id=? AND s.user_id=? AND s.expires>?
        AND NOT EXISTS(SELECT 1 FROM lg_astra_devices d WHERE d.child=s.hash)
        AND NOT EXISTS(SELECT 1 FROM lg_astra_windows w WHERE w.child=s.hash)
        AND (SELECT COUNT(*) FROM lg_astra_devices WHERE ${privateRow} AND expires>?)<8
        AND ${fence.sql} ON CONFLICT(proof) DO NOTHING`)
        .bind(id,...key,data.device,deviceProof(env,data.code),parent,ms+3*60000,now(),parent,t.workspace,t.key,t.actor.userId,ms,
          ...key,ms,...fence.values)
      const [,result]=await db.batch([db.prepare('DELETE FROM lg_astra_devices WHERE expires<=?').bind(ms),op,
        audit(t,'device.allow',id,{device:data.device})])
      if(!result.meta.changes)throw conflict()
    }else{
      const filter=privateRow+' AND id=? AND '+fence.sql
      const args=[...key,data.id,...fence.values]
      // Deleting a connected session also removes its device by trigger. Record
      // the authorized target first so both pending and active links log once.
      await db.batch([
        db.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
          SELECT ?,workspace_id,?,'team.device.revoke',id,'{}',? FROM lg_astra_devices WHERE ${filter}`)
          .bind(crypto.randomUUID(),t.actor.userId,now(),...args),
        db.prepare('DELETE FROM lg_team_sessions WHERE hash IN (SELECT child FROM lg_astra_devices WHERE '+filter+')').bind(...args),
        db.prepare('DELETE FROM lg_astra_devices WHERE '+filter).bind(...args),
      ])
    }
  }
  const list=await db.prepare(`SELECT id,device,created_at created,expires,child IS NOT NULL connected,
    child IS ? AND child IS NOT NULL current FROM lg_astra_devices WHERE ${privateRow} AND expires>?
    ORDER BY created_at DESC`).bind(parent,...key,Date.now()).all<{
    id:string;device:string;created:string;expires:number;connected:number;current:number}>()
  return {canPair:!!parent&&!panel&&!list.results.some(d=>d.current),devices:list.results}
}
export type Devices=Awaited<ReturnType<typeof devices>>

export async function redeemDevice(req:Request,env:TeamEnv){
  if(!env.DB)throw forbidden()
  const {verifier,device}=await input(req,exchange)
  const proof=deviceProof(env,deviceChallenge(device,verifier)),ms=Date.now()
  const secret='sso.'+randomBytes(32).toString('hex'),child=sha(secret)
  const [created,marked]=await env.DB.batch([
    env.DB.prepare(`INSERT INTO lg_team_sessions(hash,workspace_id,member_id,user_id,revision,provider,expires,email,subject)
      SELECT ?,s.workspace_id,s.member_id,s.user_id,s.revision,s.provider,s.expires,s.email,s.subject
      FROM lg_astra_devices p JOIN lg_team_sessions s ON p.parent=s.hash AND p.workspace_id=s.workspace_id AND p.member_id=s.member_id
      WHERE p.proof=? AND p.device=? AND p.expires>? AND p.child IS NULL AND s.expires>?`)
      .bind(child,proof,device,ms,ms),
    env.DB.prepare(`UPDATE lg_astra_devices SET child=?,expires=(SELECT expires FROM lg_team_sessions WHERE hash=?)
      WHERE proof=? AND child IS NULL AND changes()=1 RETURNING expires`).bind(child,child,proof),
    env.DB.prepare(`INSERT INTO lg_access_audit(id,workspace_id,actor_id,action,target_id,data_json,created_at)
      SELECT ?,s.workspace_id,s.user_id,'team.device.connected',d.id,'{}',?
      FROM lg_astra_devices d JOIN lg_team_sessions s ON d.child=s.hash WHERE s.hash=?`).bind(crypto.randomUUID(),now(),child),
  ])
  if(!created.meta.changes||!marked.meta.changes)throw forbidden()
  const expiry=Number((marked.results[0] as {expires:number}|undefined)?.expires)
  const seconds=Math.floor((expiry-Date.now())/1000)
  const proofRequest=new Request(req.url,{headers:{cookie:teamCookie+'='+secret}})
  try{
    if(!Number.isFinite(seconds)||seconds<1)throw forbidden()
    const actor=await readTeamPrincipal(proofRequest,env)
    if(!actor||env.BOS_CONFIRM_ACTOR&&!await env.BOS_CONFIRM_ACTOR(actor.memberId,actor.userId))throw forbidden()
  }catch{
    await env.DB.prepare('DELETE FROM lg_team_sessions WHERE hash=?').bind(child).run()
    throw forbidden()
  }
  return Response.json({ok:true},{headers:{...privateHeaders,'Set-Cookie':cookie(teamCookie,secret,seconds)}})
}
