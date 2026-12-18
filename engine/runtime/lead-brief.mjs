// Compare equal rolling windows of received enquiries at one instant. Status
// is today's state of each cohort, never a reconstructed historical snapshot.
// Only counts leave this module. It never retrieves a contact, ID or address.
const day=86400000
const empty=()=>({received:0,valid:0,new:0,contacting:0,noAnswer:0,callback:0,confirmed:0,other:0})
export function leadBrief(db,workspace,now=Date.now()){
  const [from,split,until]=[2,1,0].map(k=>new Date(now+1-k*day).toISOString())
  const result={from,split,until,current:empty(),previous:empty()}
  const rows=db.prepare(`SELECT
      CASE WHEN created_at>=? THEN 1 ELSE 0 END AS recent,
      CASE
        WHEN quality_status!='valid' OR duplicate_of IS NOT NULL THEN 'excluded'
        WHEN confirmation_status IN ('new','pending','not_started') THEN 'new'
        WHEN confirmation_status='no_answer' THEN 'noAnswer'
        WHEN confirmation_status IN ('callback','confirmed','contacting') THEN confirmation_status
        ELSE 'other' END AS bucket,
      COUNT(*) AS n
    FROM lg_leads
    WHERE workspace_id=? AND is_test=0 AND created_at>=? AND created_at<?
    GROUP BY 1,2`).all(split,workspace,from,until)
  for(const {recent,bucket,n} of rows){
    const group=recent?result.current:result.previous
    group.received+=n
    if(bucket!=='excluded'){
      group.valid+=n
      group[bucket]+=n
    }
  }
  return result
}
