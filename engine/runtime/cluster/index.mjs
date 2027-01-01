import {network,hash} from './network.mjs'
import {attach,recordId} from './projection.mjs'
import {enabled,transport} from './models.mjs'
import {collect} from './jobs.mjs'
import {requireThat as check} from '../rooms/base.mjs'

const guard=(v,code='cluster_generation')=>{if(!v)throw Error(code);return v}
const key=(tenant,actor,req)=>hash(JSON.stringify([tenant,actor,req]))
const mark=r=>'record/'+r.collection+'/'+r.ref+'/'+r.generation
export async function connectCluster(instance,config=process.env){
  const routes=enabled(config)
  const net=network(false,config)
  try{
    const cluster=await open(instance,net)
    return {...cluster,providers:routes.map(r=>r.kind),transport:transport(routes)}
  }catch(e){await net.close();throw e}
}
async function open(instance,net){
  const {tenant,office,transaction,signal}=net
  const local=attach(instance.env.DB.handle,tenant)
  const id=instance.c.id
  let chain=Promise.resolve(),stopping=false,connection=null
  async function fence(){
    if(connection)return
    const client=await net.pg.connect()
    try{
      const {rows:[locked]}=await client.query('SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS ok',[tenant])
      guard(locked.ok,'cluster_writer_busy')
      connection=client
      const drop=()=>{
        if(connection!==client)return
        connection=null
        client.release(true)
      }
      client.once('error',drop);client.once('end',drop)
    }catch(error){client.release(true);throw error}
  }
  async function head(c){
    const row=(await c.query('SELECT head,proof,office,version FROM bos.offices WHERE tenant=$1 FOR UPDATE',[tenant])).rows[0]
    guard(row&&row.office===id&&row.version===1&&office.open('installation',row.proof)===id,'cluster_mismatch')
    return Number(row.head)
  }
  async function drain(){
    let pending
    await fence()
    while((pending=local.pending())){
      const {seq,token,body}=pending
      const {receipt,records}=JSON.parse(body)
      await transaction(async c=>{
        const current=await head(c)
        if(current===seq){
          // A successful COMMIT can lose its TCP reply. Accept only the
          // matching sealed operation; never move a restored volume forward.
          const prior=(await c.query('SELECT token,body FROM bos.changes WHERE tenant=$1 AND seq=$2',[tenant,seq])).rows[0]
          guard(prior?.token===token&&office.open('change/'+seq,prior.body)===body)
          return
        }
        guard(current===seq-1)
        if(token===hash('init:'+tenant+':'+seq)){
          await c.query(`INSERT INTO bos.commands(tenant,token,intent,action,status) VALUES($1,$2,$2,'seed','reserved')`,[tenant,token])
        }
        await c.query('INSERT INTO bos.changes(tenant,seq,token,body) VALUES($1,$2,$3,$4)',
          [tenant,seq,token,office.seal('change/'+seq,body)])
        for(const row of records){
          const stored=office.seal(mark({...row,generation:seq}),row.record)
          await c.query(`INSERT INTO bos.records(tenant,collection,ref,generation,subject,ordinal,body)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(tenant,collection,ref) DO UPDATE SET
            generation=excluded.generation,subject=excluded.subject,ordinal=excluded.ordinal,body=excluded.body
            WHERE bos.records.generation<excluded.generation`,[tenant,row.collection,row.ref,seq,row.subject,row.ordinal,stored])
        }
        const {rowCount}=await c.query(`UPDATE bos.commands SET status='committed',committed_at=clock_timestamp(),receipt=$3
          WHERE tenant=$1 AND token=$2 AND status='reserved'`,[tenant,token,office.seal('receipt/'+token,receipt)])
        guard(rowCount===1)
        await c.query('UPDATE bos.offices SET head=$2,updated_at=clock_timestamp() WHERE tenant=$1',[tenant,seq])
      })
      local.ack(seq)
      await signal('XADD',net.events,'MAXLEN','~','512','*','seq',String(seq))
    }
    await transaction(async c=>guard(await head(c)===local.state().head))
  }
  async function reserve(person,b){
    const token=key(tenant,person,b.requestId),intent=hash(JSON.stringify(b))
    const row=await transaction(async c=>{
      await c.query(`INSERT INTO bos.commands(tenant,token,intent,action,status) VALUES($1,$2,$3,$4,'reserved')
        ON CONFLICT(tenant,token) DO NOTHING`,[tenant,token,intent,b.action])
      return (await c.query('SELECT intent,status,receipt FROM bos.commands WHERE tenant=$1 AND token=$2',[tenant,token])).rows[0]
    })
    check(row.intent===intent,409,'request_id_reused')
    return {token,receipt:row.status==='committed'?{...office.open('receipt/'+token,row.receipt),replayed:true}:null}
  }
  function queue(task){
    if(stopping)throw Error('cluster_closing')
    const result=chain.then(async()=>{
      try{
        await drain()
        return await task()
      }catch(error){
        if(error.name==='RequestDenied')throw error
        check(false,503,local.pending()?'cluster_sync_pending':'cluster_unavailable')
      }
    })
    chain=result.catch(()=>{})
    return result
  }
  async function history(target,before){
    const {rows}=await transaction(c=>c.query(`SELECT collection,ref,generation,body FROM bos.records
      WHERE tenant=$1 AND collection='audit' AND ordinal<$2 AND ($3::text IS NULL OR subject=$3)
      ORDER BY ordinal DESC LIMIT 100`,[tenant,before,target?hash(target):null]))
    return rows.map(r=>{
      const {workspace,...event}=office.open(mark(r),r.body)
      return {...event,details:JSON.parse(event.details)}
    })
  }
  async function edition(design,version){
    const {rows:[record]}=await transaction(c=>c.query(`SELECT collection,ref,generation,body FROM bos.records
      WHERE tenant=$1 AND collection='versions' AND ref=$2`,[tenant,recordId('versions',[design,version])]))
    const row=office.open(mark(guard(record)),record.body)
    guard(row.design===design&&row.version===version)
    return JSON.parse(row.body)
  }
  async function status(){
    const row=await transaction(async c=>(await c.query(`SELECT count(*) FILTER(WHERE phase='ready') pending,
      count(*) FILTER(WHERE phase='done') completed FROM bos.jobs WHERE tenant=$1`,[tenant])).rows[0])
    return {revision:local.state().head,cache:await signal('PING')==='PONG',
      pending:Number(row.pending),completed:Number(row.completed)}
  }
  // Coalesce retries of one simulation. This intentionally does not hold
  // the single writer lock. The office validates the result on return.
  const trials=new Map()
  function trial(token,payload){
    if(stopping)return Promise.reject(Error('cluster_closing'))
    if(!trials.has(token)){
      if(trials.size>=48)return Promise.reject(Error('cluster_busy'))
      trials.set(token,collect(net,token,payload).finally(()=>trials.delete(token)))
    }
    return trials.get(token)
  }
  // Recover a commit left in the encrypted outbox even on an idle site.
  // Never run a model or replay a business command in this maintenance loop.
  let retry,checking=false
  async function close(){
    stopping=true
    clearInterval(retry)
    await chain
    await Promise.allSettled([...trials.values()])
    if(connection){const active=connection;connection=null;active.release(true)}
    await net.close()
  }
  try{
    await fence()
    await transaction(async c=>{
      const proof=office.seal('installation',id)
      await c.query(`INSERT INTO bos.offices(tenant,office,proof) VALUES($1,$2,$3)
        ON CONFLICT(tenant) DO NOTHING`,[tenant,id,proof])
      const current=await head(c)
      if(!local.state())guard(current===0)
      else guard(local.state().tenant===tenant)
    })
    if(!local.state())local.seed()
    await drain()
  }catch(e){
    if(connection){const c=connection;connection=null;c.release(true)}
    throw e
  }
  retry=setInterval(()=>{
    if(stopping||checking)return
    try{
      if(!local.pending())return
      checking=true
      queue(()=>{}).catch(()=>{}).finally(()=>{checking=false})
    }catch{checking=false}
  },5000)
  retry.unref()
  return {queue,reserve,capture:local.capture,drain,history,edition,status,close,trial,
    revision:()=>local.state().head}
}
