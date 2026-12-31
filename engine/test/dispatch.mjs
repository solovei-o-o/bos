import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

// Synthetic existing CRM records in an isolated, temporary tenant. The client
// conversation itself never grants permission to make a call or issue a job.
export async function dispatch({a,owner,start}){
  const c=await start()
  const {db}=a
  const timestamp=new Date().toISOString(),client=randomUUID(),deliveryId=randomUUID(),jobId=randomUUID()
  const info=db.prepare('SELECT l.id,l.workspace_id w,l.project_id p FROM lg_leads l JOIN bos_rooms r ON r.lead=l.id WHERE r.id=?').get(c.room)
  const {w,id,p}=info
  db.prepare("UPDATE lg_leads SET phone=?,address='TEST Street',zip='90001',consent_allowed=1,consent_json=?,confirmation_status='confirmed' WHERE id=?")
    .run('+12025550112',JSON.stringify({allowed:true}),id)
  db.prepare(`INSERT INTO lg_field_jobs(id,workspace_id,lead_id,project_id,external_worker_name,title,location,created_by,created_at,updated_at)
    VALUES(?,?,?,?,'Demo worker','Site check','12 TEST Street','TEST',?,?)`).run(jobId,w,id,p,timestamp,timestamp)
  db.prepare(`INSERT INTO lg_clients(id,workspace_id,project_id,name,zip_codes_json,daily_cap,hourly_cap,timezone,working_hours_json,priority,active,created_at,updated_at)
    VALUES(?,?,?,'Test partner','[]',100,10,'UTC','{}',1,1,?,?)`).run(client,w,p,timestamp,timestamp)
  db.prepare(`INSERT INTO lg_deliveries(id,workspace_id,lead_id,client_id,project_id,state,created_at,updated_at)
    VALUES(?,?,?,?,?,'queued',?,?)`).run(deliveryId,w,id,client,p,timestamp,timestamp)
  const change=async(worker,revision=0,action='issue')=>{
    const path=worker?'/api/core/worker-handoff':'/api/core/client-handoff'
    const result=await a.query(path,{headers:{cookie:owner.cookie},body:{action,revision,...(worker?{jobId}:{deliveryId})}})
    assert.equal(result.status,200,path+' '+result.data?.code)
    if(action==='revoke')return
    const uri=new URL(result.data.url)
    assert.equal(uri.origin,a.origin)
    assert.equal(uri.pathname,worker?'/work-order':'/client')
    assert.match(uri.hash,worker?/^#job_[a-f0-9]{64}$/:/^#hnd_[a-f0-9]{64}$/)
    return uri
  }
  return {id,change,jobId,deliveryId}
}
