// A single machine entrance for a company. The receiver cannot send to
// third parties. Every assignment is a local review decision only.
import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {randomUUID} from 'node:crypto'
import {accept,bind,campaignReference,createInbox,intakeConfig,receiptInfo,receive} from './intake.mjs'
import {decrypt} from './envelope.mjs'
import {fingerprint} from './adapter.mjs'
const ok=x=>{if(!x)throw Error('Invalid routing settings')}
const key=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,32}$/.test(x)
const text=x=>typeof x==='string'&&/^[\p{L}\d][\p{L}\d ._-]{0,62}$/u.test(x)
const id=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
const ref=x=>typeof x==='string'&&campaignReference.test(x)
function configuration(env){
  const c=intakeConfig(env)
  ok(c.central===true&&c.campaign==='1'&&c.destinationId&&Array.isArray(c.partners)&&c.partners.length<=64)
  ok(new Set(c.partners.map(p=>p.key)).size===c.partners.length)
  for(const p of c.partners)ok(key(p.key)&&text(p.label)&&['held','not_sent','rejected'].includes(p.state)&&
    (p.state!=='rejected'||/^[45]\d\d$/.test(p.result)&&typeof p.result==='string'))
  return c
}
function store(env,c){
  const addr=['hub-v1',c.office,c.origin,c.destinationId].join('/')
  return env.INBOX.get(env.INBOX.idFromName(addr))
}
export class DestinationStatus extends WorkerEntrypoint{
  async read(id,origin){
    const c=configuration(this.env)
    if(id!==c.office||origin!==c.officeOrigin)return null
    return store(this.env,c).info()
  }
  // Only the signed office owner may request these operations. There is no
  // public counterpart to this service binding and no external target input.
  async review(office,origin,actor,op){
    const c=configuration(this.env)
    if(office!==c.office||origin!==c.officeOrigin||!id(actor))return {error:403}
    return store(this.env,c).review(actor,op)
  }
}
export class Inbox extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.c=configuration(env)
    this.db=ctx.storage.sql
    createInbox(this.db)
    this.db.exec('CREATE TABLE IF NOT EXISTS routes (campaign TEXT PRIMARY KEY, target TEXT NOT NULL, rev TEXT NOT NULL)')
    this.db.exec('CREATE TABLE IF NOT EXISTS pending (visit TEXT PRIMARY KEY, campaign TEXT NOT NULL, target TEXT NOT NULL)')
    this.db.exec('CREATE TABLE IF NOT EXISTS history (t INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, previous TEXT NOT NULL, target TEXT NOT NULL)')
    this.db.exec('CREATE INDEX IF NOT EXISTS by_received ON inbox(received DESC)')
  }
  info(){
    return {...receiptInfo(this.db,this.c),mode:'central',campaign:null}
  }
  receive(x){
    return receive(this.ctx.storage,this.c,x,(db,visit,payload)=>{
      const campaign=payload.utmCampaign||''
      const rule=db.exec('SELECT target FROM routes WHERE campaign=?',campaign).toArray()[0]
      const target=this.c.partners.some(p=>p.key===rule?.target)?rule.target:''
      db.exec('INSERT INTO pending VALUES (?,?,?)',visit,campaign,target)
    })
  }
  review(actor,op){
    const c=this.c,db=this.db
    if(!id(actor)||!op||typeof op!=='object')return {error:403}
    const record=(action,subject,before,after)=>db.exec('INSERT INTO history VALUES(?,?,?,?,?,?)',Date.now(),actor,action,subject,before,after)
    if(op.action==='assign'){
      if(!ref(op.campaign)||!(op.target===''||c.partners.some(p=>p.key===op.target))||typeof op.rev!=='string')return {error:400}
      return this.ctx.storage.transactionSync(()=>{
        const old=db.exec('SELECT * FROM routes WHERE campaign=?',op.campaign).toArray()[0]
        if((old?.rev||'')!==op.rev)return {error:409}
        if(!old&&!op.target)return {error:400}
        if(!old&&db.exec('SELECT count(*) n FROM routes').one().n>=1000)return {error:409}
        if(old?.target!==op.target){
          db.exec('INSERT OR REPLACE INTO routes VALUES(?,?,?)',op.campaign,op.target,randomUUID())
          record('assign',op.campaign,old?.target||'',op.target)
        }
        return {ok:true}
      })
    }
    if(op.action==='lead'){
      if(!id(op.visit))return {error:400}
      const r=db.exec('SELECT * FROM inbox WHERE visit=?',op.visit).toArray()[0]
      if(!r)return {error:404}
      const aad=bind(c,r.visit),raw=decrypt(c.seal,aad,r.sealed)
      ok(fingerprint(c,'retry',aad+'/'+raw)===r.stamp)
      const {firstName,lastName,country,phone,email,language,subSourceId,comment}=JSON.parse(raw)
      record('inspect',r.visit,'','')
      return {lead:{firstName,lastName,country,phone,email,language,subSourceId,...(comment?{comment}:{})}}
    }
    if(op.action!=='overview'||!Number.isInteger(op.page)||op.page<0||op.page>100000)return {error:400}
    const partners=c.partners.map(p=>({key:p.key,label:p.label,state:p.state,result:p.state==='rejected'?p.result:undefined}))
    const routes=db.exec('SELECT * FROM routes ORDER BY campaign').toArray()
    const rows=db.exec('SELECT p.visit,p.campaign,p.target,i.received FROM pending p JOIN inbox i ON i.visit=p.visit ORDER BY i.received DESC, p.visit LIMIT 21 OFFSET ?',op.page*20).toArray()
    return {partners,routes,rows:rows.slice(0,20),more:rows.length>20,received:this.info().totals.received}
  }
}
export default {fetch(req,env){return accept(req,env,()=>store(env,configuration(env)))}}
