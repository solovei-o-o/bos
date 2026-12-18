import {randomUUID} from 'node:crypto'

// Disposable showcase only. No routable phone, email or integration key.
// The existing service conversation supplies one more new enquiry in the demo.
export function sampleIntake(env,workspace,seller,now=Date.now()){
  if(env.BOS_LOCAL_REHEARSAL!==true)throw Error('Only a disposable rehearsal can use sample intake')
  const db=env.DB.handle
  const s=db.prepare("SELECT project_id,team_id,id FROM lg_sources WHERE workspace_id=? AND name='Direct' AND active=1 LIMIT 1").get(workspace)
  if(!s)throw Error('No rehearsal source')
  const sample=[
    ['new','no_answer','callback','confirmed','contacting','no_answer','confirmed','callback','confirmed','no_answer','rejected'],
    ['confirmed','no_answer','contacting','callback','confirmed','confirmed','confirmed','rejected']
  ]
  const contact=db.prepare(`INSERT INTO lg_contacts(id,workspace_id,first_name,last_name,phone,email,created_at,updated_at)
    VALUES(?,?,?,'DEMO','',NULL,?,?)`)
  const place=db.prepare(`INSERT INTO lg_properties(id,workspace_id,zip,address,normalized_address,created_at,updated_at)
    VALUES(?,?,'','','',?,?)`)
  const lead=db.prepare(`INSERT INTO lg_leads(id,workspace_id,project_id,team_id,source_id,contact_id,property_id,external_id,payload_hash,
    first_name,last_name,phone,zip,address,normalized_address,campaign,creative,subid,quality_status,confirmation_status,is_test,
    currency,consent_allowed,consent_json,created_at,updated_at,operator_id,callback_at,first_call_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,'DEMO','','','','','DEMO','','','valid',?,0,'USD',0,'{"allowed":false}',?,?,?,?,?)`)
  for(const [window,items] of sample.entries())for(const [i,status] of items.entries()){
    const person=randomUUID(),property=randomUUID(),id=randomUUID()
    const label='Sample '+(i+1+window*12)
    const ms=now-(window*24+i+1)*3600000
    const at=new Date(ms).toISOString(),update=new Date(ms+900000).toISOString()
    const callback=status==='callback'?new Date(now+3600000*(i+1)).toISOString():null
    contact.run(person,workspace,label,at,at)
    place.run(property,workspace,at,at)
    lead.run(id,workspace,s.project_id,s.team_id,s.id,person,property,'DEMO-'+id,'DEMO',label,status,at,update,seller,callback,status==='new'?null:update)
  }
}
