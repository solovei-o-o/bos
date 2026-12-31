// An existing encrypted office must keep posting Finance, AP and IAM in
// one local transaction. Capture the ERP writes in that very transaction.
// A PG outage after local commit leaves an encrypted replayable envelope.
// No replay ever invokes a business handler or a payment a second time.
import {hash} from './network.mjs'
const tableKeys={
  master:['id'],designs:['id'],versions:['design','version'],tests:['seq'],runs:['id'],steps:['run','revision'],
  links:['workspace','source','ref'],dimensions:['event'],journals:['id'],plans:['run'],
  employment:['run','action'],audit:['seq'],notes:['seq']
}
export const recordId=(name,values)=>hash(JSON.stringify([name,...values]))
const item=(name,r)=>{
  const ids=tableKeys[name].map(k=>r[k])
  const subject=r.target??r.run??r.design??r.id??r.event??null // Never derive a lookup from user text.
  return {collection:name,ref:recordId(name,ids),ordinal:r.seq??r.revision??r.version??null,
    subject:subject&&hash(subject),record:r}
}
export function attach(db,tenant){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_cluster_local(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),tenant TEXT NOT NULL,head INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_cluster_outbox(
      seq INTEGER PRIMARY KEY,token TEXT NOT NULL UNIQUE,body TEXT NOT NULL);
    CREATE TEMP TABLE IF NOT EXISTS bos_erp_dirty(
      name TEXT NOT NULL,idx INTEGER NOT NULL,PRIMARY KEY(name,idx))`)
  const rows=new Map()
  for(const name of Object.keys(tableKeys)){
    const table='bos_erp_'+name
    rows.set(name,db.prepare('SELECT * FROM '+table+' WHERE rowid=?'))
    for(const action of ['INSERT','UPDATE']){
      db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS bos_cluster_${name}_${action} AFTER ${action} ON main.${table}
        BEGIN INSERT INTO bos_erp_dirty VALUES('${name}',new.rowid) ON CONFLICT(name,idx) DO NOTHING; END;`)
    }
  }
  const state=()=>db.prepare('SELECT * FROM bos_cluster_local WHERE singleton=1').get()
  const pending=()=>db.prepare('SELECT seq,token,body FROM bos_cluster_outbox ORDER BY seq LIMIT 1').get()
  const add=db.prepare('INSERT INTO bos_cluster_outbox VALUES (?,?,?)')
  const insert=(seq,token,receipt,records)=>{
    add.run(seq,token,JSON.stringify({receipt,records}))
  }
  function seed(){
    db.transaction(()=>{
      if(state())throw Error('cluster_already_linked')
      db.prepare('INSERT INTO bos_cluster_local VALUES (1,?,0)').run(tenant)
      let seq=0,records=[]
      const flush=()=>{
        ++seq
        insert(seq,hash('init:'+tenant+':'+seq),{ok:true},records)
        records=[]
      }
      // Imported local installations are cut into bounded encrypted batches.
      // No employee identities, login keys, sessions or connector credentials
      // from the existing system are copied into cloud tables.
      for(const name of Object.keys(tableKeys)){
        for(const row of db.prepare('SELECT * FROM bos_erp_'+name+' ORDER BY rowid').iterate()){
          records.push(item(name,row))
          if(records.length===50)flush()
        }
      }
      if(records.length||!seq)flush()
    }).immediate()
  }
  function capture(token,receipt){
    if(!db.inTransaction)throw Error('cluster_atomicity')
    if(pending())throw Error('cluster_pending')
    const records=db.prepare('SELECT name,idx FROM bos_erp_dirty ORDER BY name,idx').all().map(({name,idx})=>{
      const row=rows.get(name).get(idx)
      if(!row)throw Error('cluster_lost_delta')
      return item(name,row)
    })
    insert(state().head+1,token,receipt,records)
    db.exec('DELETE FROM bos_erp_dirty')
  }
  function ack(seq){
    db.transaction(()=>{
      if(db.prepare('UPDATE bos_cluster_local SET head=? WHERE singleton=1 AND tenant=? AND head=?')
        .run(seq,tenant,seq-1).changes!==1)throw Error('cluster_generation')
      if(db.prepare('DELETE FROM bos_cluster_outbox WHERE seq=?').run(seq).changes!==1)throw Error('cluster_pending')
    }).immediate()
  }
  return {seed,state,pending,capture,ack}
}
