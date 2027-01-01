import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {isAbsolute,join} from 'node:path'
import {Pool,createClient} from './drivers.mjs'

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const full=s=>/^[a-f0-9]{64}$/.test(s)
export const hash=s=>createHash('sha256').update(s).digest('hex')
const need=(v,code)=>{if(!v)throw new Error(code);return v}
const hostname=(s)=>need(/^[a-z0-9][a-z0-9.-]{0,215}$/.test(s??'')&&s,'cluster_host')
export const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))

// Redis only receives opaque work keys and progress cursors. Payloads,
// snapshots and replies are authenticated before use. The worker has only
// the independent job key; no company key, finance key or API DB password.
export function box(key,scope){
  if(!Buffer.isBuffer(key)||key.length!==32)throw Error('cluster_key')
  return {
    seal(mark,object){
      const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce)
      cipher.setAAD(Buffer.from(scope+'/'+mark))
      const data=Buffer.concat([cipher.update(JSON.stringify(object),'utf8'),cipher.final()])
      return Buffer.concat([nonce,cipher.getAuthTag(),data])
    },
    open(mark,bytes){
      need(Buffer.isBuffer(bytes)&&bytes.length>=29,'cluster_box')
      const d=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12))
      d.setAAD(Buffer.from(scope+'/'+mark));d.setAuthTag(bytes.subarray(12,28))
      return JSON.parse(Buffer.concat([d.update(bytes.subarray(28)),d.final()]).toString('utf8'))
    },
    close(){key.fill(0)}
  }
}
export function network(worker=false,config=process.env){
  const dir=config.BOS_CLUSTER_DIR
  need(typeof dir==='string'&&isAbsolute(dir),'cluster_mount')
  const read=name=>readFileSync(join(dir,name),'utf8').trim()
  const key=name=>{const s=read(name);need(full(s),'cluster_key');return s}
  const tenant=read('tenant')
  need(uuid.test(tenant),'cluster_tenant')
  const host=hostname(config.BOS_PG_HOST??'bos-pg'),cache=hostname(config.BOS_REDIS_HOST??'bos-redis')
  const ca=read('ca.crt')
  const ssl={ca,rejectUnauthorized:true,minVersion:'TLSv1.3'}
  // Never pick up PGPASSWORD, connection URLs, default search paths or an
  // alternate certificate policy from the operator's login environment.
  const pg=new Pool({host,port:5432,database:'bos',user:worker?'bos_runner':'bos_api',
    password:key('postgres'),ssl:{...ssl,servername:host},connectionTimeoutMillis:3200,
    statement_timeout:6500,query_timeout:9000,idle_in_transaction_session_timeout:10000,
    options:'-c search_path=pg_catalog',max:worker?2:4,application_name:worker?'bos-studio-worker':'bos-erp'})
  pg.on('error',()=>{})
  const redis=createClient({username:worker?'runner':'office',password:key('redis'),disableOfflineQueue:true,
    commandsQueueMaxLength:120,socket:{host:cache,port:6379,tls:true,...ssl,servername:cache,
      connectTimeout:1700,reconnectStrategy:n=>Math.min(3000,120+200*n)}})
  redis.on('error',()=>{})
  redis.connect().catch(()=>{})
  const tasks=box(Buffer.from(key('jobs'),'hex'),tenant+'/jobs/1')
  const office=worker?null:box(Buffer.from(key('storage'),'hex'),tenant+'/storage/1')
  const queue='bos:'+tenant+':queue'
  const events='bos:'+tenant+':events'
  async function transaction(fn){
    const c=await pg.connect()
    let bad=false
    try{
      await c.query('BEGIN')
      await c.query("SELECT set_config('bos.tenant',$1,true)",[tenant])
      const result=await fn(c)
      await c.query('COMMIT')
      return result
    }catch(error){
      try{await c.query('ROLLBACK')}catch{bad=true}
      throw error
    }finally{c.release(bad)}
  }
  async function signal(...args){
    if(!redis.isReady)return null
    try{return await redis.sendCommand(args,{timeout:args[0]==='BLPOP'?2400:480,rejectInFlight:true})}catch{return null}
  }
  async function close(){
    if(redis.isOpen)redis.destroy()
    await pg.end()
    tasks.close();office?.close()
  }
  return {pg,redis,tenant,office,tasks,queue,events,transaction,signal,close}
}
