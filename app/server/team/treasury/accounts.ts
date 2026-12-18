import {z} from 'zod'
import {usdtContract} from '../../../lib/team.ts'
import {accountPath,type Challenge,type Details,type Treasury,type WalletProof} from '../../../lib/treasury.ts'
import {audit,conflict,fail,forbidden,input,invalid,line,now,type Team,type TeamEnv} from '../access.ts'
import {validTron} from '../tron.ts'
import {sign} from '../payables/private.ts'
import {signedBy} from './signatures.ts'
import {labelFor,readLabel} from './label.ts'

const tron=line(34).refine(validTron)
const details=z.object({source:z.enum(['core','connect']),address:tron,family:tron,slot:z.int().min(0).max(99999),
  since:z.iso.date().refine(v=>v>='2019-01-01'&&Date.parse(v)<=Date.now()),
  name:line(70).refine(v=>!/[\p{Cf}]/u.test(v))}).strict().refine(v=>
  (v.slot===0)===(v.address===v.family)&&(v.source==='core'||v.slot===0))
const signature=z.string().regex(/^(?:0x)?[\da-f]{130}$/iu)
const action=z.discriminatedUnion('action',[
  z.object({action:z.literal('challenge'),details}).strict(),
  z.object({action:z.literal('link'),details,nonce:z.uuid(),expires:z.int().positive(),token:z.string().regex(/^[0-9a-f]{96}$/u),
    signature,rootSignature:signature.optional()}).strict()
])
const proof=(t:Team,v:{id:string;address:string;family:string;slot:number;source:string;actor:string;created:string;receipt:string})=>
  sign(t,'wallet-link',[v.id,v.address,v.family,v.slot,v.source,v.actor,v.created,v.receipt])
const tenant=(t:Team)=>sign(t,'workspace',t.workspace).slice(0,40)
const wc=(env:TeamEnv)=>/^[a-f\d]{32}$/iu.test(env.TEAM_REOWN_PROJECT_ID??'')?env.TEAM_REOWN_PROJECT_ID!:null
type Watch={id:string;address:string;name:string;active:number;checked:string|null;balance:string|null}&WalletProof&
  {actor:string;receipt:string;proof:string}
export async function treasury(t:Team,env:TeamEnv):Promise<Treasury>{
  if(!t.finance||t.actor.mobileGrant)throw forbidden()
  const {results}=await t.db.prepare(`SELECT w.id,w.address,w.name,w.active,w.checked,w.balance,
    l.family,l.slot,l.source,l.created_at created,l.actor,l.receipt,l.proof FROM lg_team_wallets w
    LEFT JOIN lg_wallet_links l ON w.workspace_id=l.workspace_id AND w.id=l.wallet_id
    WHERE w.workspace_id=? AND w.contract=? ORDER BY w.active DESC,w.created_at,w.id`)
    .bind(t.workspace,usdtContract).all<Watch>()
  const wallets=results.map(w=>{
    if(w.source&&w.proof!==proof(t,w))throw fail(409,'wallet_proof','Не вдалося підтвердити адресу гаманця.')
    return {id:w.id,name:readLabel(t,w.id,w.name),address:w.address,active:!!w.active,checked:w.checked,balance:w.balance,
      link:w.source?{source:w.source,family:w.family,slot:w.slot,created:w.created}:null}
  })
  return {workspace:tenant(t),seat:sign(t,'wallet/seat',[t.workspace,t.key,t.actor.userId]).slice(0,40),wallets,canSign:t.finance,projectId:wc(env),transfersEnabled:true}
}
// The browser cannot supply arbitrary signed text. The challenge authorizes
// only address registration, for this seat and origin, for five minutes.
function challenge(t:Team,origin:string,v:Details,nonce:string,expires:number):Challenge{
  const token=sign(t,'wallet-proof/v1',[tenant(t),origin,t.key,t.actor.userId,t.revision,v,nonce,expires])
  const message=[
    'Workspace bOS | Verify TRON address only',
    'No transfer. No token allowance.',
    origin,'Workspace '+tenant(t),
    'Address '+v.address,'Family '+v.family,
    v.source==='core'?'Path '+accountPath(v.slot):'WalletConnect',
    'Expires '+new Date(expires).toISOString(),'Nonce '+nonce,'Binding '+token
  ].join('\n')
  return {nonce,token,expires,message}
}
export async function accounts(req:Request,t:Team,env:TeamEnv){
  if(!t.finance||t.actor.mobileGrant)throw forbidden()
  if(req.method==='GET')return treasury(t,env)
  const p=await input(req,action),v=p.details
  const {db,workspace,fence,actor}=t
  const origin=new URL(req.url).origin
  const current=await treasury(t,env)
  const root=current.wallets.find(w=>w.address===v.family&&w.active&&w.link?.source==='core'&&w.link.slot===0)
  if(v.slot>0&&!root)throw forbidden()
  const existing=current.wallets.find(w=>w.address===v.address)
  if(existing?.link){
    if(p.action==='link'&&existing.link.family===v.family&&existing.link.slot===v.slot&&existing.link.source===v.source&&
      await db.prepare('SELECT 1 FROM lg_wallet_links WHERE workspace_id=? AND wallet_id=? AND receipt=? AND actor=?')
        .bind(workspace,existing.id,p.token,actor.userId).first()&&challenge(t,origin,v,p.nonce,p.expires).token===p.token)return {id:existing.id}
    throw fail(409,'wallet_bound','Ця адреса вже підключена.')
  }
  if(existing&&!existing.active)throw fail(409,'wallet_paused','Спочатку відновіть відстеження адреси.')
  if(p.action==='challenge')return challenge(t,origin,v,crypto.randomUUID(),Date.now()+300_000)
  if(p.expires<Date.now()||p.expires>Date.now()+300_000)throw invalid()
  const expected=challenge(t,origin,v,p.nonce,p.expires)
  if(expected.token!==p.token||!signedBy(v.address,expected.message,p.signature)||v.slot>0&&(!p.rootSignature||
    !signedBy(v.family,expected.message,p.rootSignature)))throw forbidden()
  const id=existing?.id??crypto.randomUUID()
  const stamp=now(),stampKey=proof(t,{...v,id,actor:actor.userId,created:stamp,receipt:p.token})
  const statements:D1PreparedStatement[]=[]
  const safe=`NOT EXISTS(SELECT 1 FROM lg_team_transfers x JOIN lg_team_requests r ON r.workspace_id=x.workspace_id AND r.transfer=x.id
     WHERE x.workspace_id=? AND x.recipient=?)`
  const guard=`${fence.sql} AND ${safe} AND (?=0 OR EXISTS(SELECT 1 FROM lg_team_wallets w JOIN lg_wallet_links l
    ON w.workspace_id=l.workspace_id AND l.wallet_id=w.id WHERE w.workspace_id=? AND w.id=? AND w.address=? AND w.active=1
    AND l.source='core' AND l.slot=0))`
  const args=[...fence.values,workspace,v.address,v.slot,workspace,root?.id??'',v.family]
  if(!existing)statements.push(db.prepare(`INSERT INTO lg_team_wallets(id,workspace_id,address,name,created_at,member_id,since,contract)
    SELECT ?,?,?,?,?,?,?,? WHERE ${guard}`).bind(id,workspace,v.address,labelFor(env,workspace,id,v.name),stamp,t.key,
      Date.parse(v.since),usdtContract,...args))
  statements.push(db.prepare(`INSERT INTO lg_wallet_links(workspace_id,wallet_id,family,slot,source,receipt,actor,created_at,proof)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ${guard} AND EXISTS(SELECT 1 FROM lg_team_wallets
    WHERE workspace_id=? AND id=? AND address=? AND contract=? AND active=1)`)
    .bind(workspace,id,v.family,v.slot,v.source,p.token,actor.userId,stamp,stampKey,...args,workspace,id,v.address,usdtContract),
    audit(t,'wallet.link',id,{origin:v.source,child:v.slot>0}))
  try{
    const result=await db.batch(statements)
    if(!result.at(-2)?.meta.changes)throw conflict()
  }catch(e){if(/UNIQUE/iu.test(String(e)))throw conflict();throw e}
  return {id}
}
