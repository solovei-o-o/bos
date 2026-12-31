// Redis provides immediate wakeups. A lost wakeup, worker crash or empty
// Redis after restart is safe: the source of truth is the PG work table.
import {erpGraph as graph,evaluateOrganization} from '../core.mjs'
import edition from '../../package.json' with {type:'json'}
import {pause} from './network.mjs'
const engine='studio/1/'+edition.version
export function evaluate({spec,input,roles,seats,units}){
  if(spec.cycle==='organization')return evaluateOrganization(spec,seats,units)
  return graph.simulate(spec,input,new Set(roles))
}
export async function collect(net,token,payload){
  const {tenant,transaction,queue,signal,tasks}=net
  const body=tasks.seal('in/'+token,payload)
  await transaction(c=>c.query(`INSERT INTO bos.jobs(tenant,token,engine,phase,body)
      VALUES($1,$2,$3,'ready',$4) ON CONFLICT(tenant,token) DO NOTHING`,[tenant,token,engine,body]))
  await signal('RPUSH',queue,token)
  const end=Date.now()+9600
  while(Date.now()<end){
    const row=await transaction(async c=>(await c.query('SELECT phase,result,engine FROM bos.jobs WHERE tenant=$1 AND token=$2',[tenant,token])).rows[0])
    if(row.phase==='failed'||row.engine!==engine)throw Error('cluster_worker_version')
    if(row.phase==='done')return tasks.open('out/'+token,row.result)
    await pause(70)
  }
  throw Error('cluster_worker_unavailable')
}
export async function take(net,token=null){
  const {tasks,tenant,transaction}=net
  return transaction(async c=>{
    // Independent replicas never evaluate the same job concurrently.
    const {rows:[row]}=await c.query(`SELECT token,body FROM bos.jobs WHERE tenant=$1 AND phase='ready'
      AND engine=$2 ORDER BY (token=$3) DESC,queued_at,token LIMIT 1 FOR UPDATE SKIP LOCKED`,[tenant,engine,token])
    if(!row)return false
    let phase='done',result=null
    try{
      const payload=tasks.open('in/'+row.token,row.body)
      result=tasks.seal('out/'+row.token,evaluate(payload))
    }catch{phase='failed'}
    await c.query(`UPDATE bos.jobs SET phase=$1,result=$2,finished_at=clock_timestamp()
      WHERE tenant=$3 AND token=$4 AND phase='ready'`,[phase,result,tenant,row.token])
    return true
  })
}
export async function serve(net,quitting,onReady){
  const {queue,signal}=net
  let errors=0,ready=false
  while(!quitting()){
    try{
      const token=ready?await signal('BLPOP',queue,'1'):null
      const found=await take(net,token?.[1]??null)
      if(!ready){ready=true;onReady()}
      if(!token&&!found)await pause(net.redis.isReady?150:450)
      errors=0
    }catch{
      if(++errors>6)throw Error('cluster_worker_database')
      await pause(1200)
    }
  }
}
