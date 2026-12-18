import type {membershipFence} from './accounts.ts'
import {aduPartnerDesk} from '../lib/adu-partner.ts'
import {garageDesk} from '../lib/garage-visit.ts'
import {parseSaleReport} from './sale-report.ts'

// One expiring test slot per workspace. A real prompt always has a hex ID,
// a SHA-256 sender and a positive Telegram message ID. The test namespace
// can never match those keys. No real contact or customer number is resolved.
const testSlot="sender='test-only' AND message_id=0 AND lead_id='test-only'"
const validBot=`EXISTS(SELECT 1 FROM lg_sales_telegram WHERE workspace_id=? AND revision=? AND username<>'')`
const expires=()=>new Date(Date.now()+10*60_000).toISOString()
const pending=`workspace_id=? AND ${testSlot} AND lead_revision=? AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')`

type TestStep={phase:'open'|'confirm'|'done';until:string;gd?:boolean;adu?:boolean;checkedAt?:string}
export async function botTestStatus(db:D1Database,w:string,revision:number):Promise<TestStep|null>{
  const row=await db.prepare(`SELECT report_json,expires_at FROM lg_sale_prompts WHERE ${pending}`)
    .bind(w,revision).first<{report_json:string;expires_at:string}>()
  if(!row)return null
  const {phase,gd,adu,checkedAt}=JSON.parse(row.report_json)
  return {phase,until:row.expires_at,...phase==='done'?{gd,adu,checkedAt}:{}}
}

async function start(db:D1Database,w:string,revision:number,id:string,until:string,
    state:{phase:'open'}|{phase:'confirm';by:string},f:ReturnType<typeof membershipFence>){
  const saved=await db.prepare(`INSERT INTO lg_sale_prompts
    (id,workspace_id,sender,message_id,lead_id,lead_revision,result_revision,report_json,expires_at)
    SELECT ?,?,'test-only',0,'test-only',?,0,?,? WHERE ${validBot} AND ${f.sql}
    ON CONFLICT(workspace_id,sender,message_id) DO UPDATE SET
      id=excluded.id,lead_revision=excluded.lead_revision,report_json=excluded.report_json,expires_at=excluded.expires_at
    WHERE lg_sale_prompts.lead_id='test-only'`)
    .bind(id,w,revision,JSON.stringify(state),until,w,revision,...f.values).run()
  return saved.meta.changes>0
}

export async function beginBotTest(db:D1Database,w:string,revision:number,keyHash:string,f:ReturnType<typeof membershipFence>){
  const until=expires()
  return await start(db,w,revision,'link:'+keyHash,until,{phase:'open'},f)?{phase:'open',until}:null
}

type TestInput={linkHash?:string;direct:boolean;callback?:string}
export async function handleBotTest(db:D1Database,w:string,revision:number,by:string,input:TestInput){
  if(input.callback){
    const id=/^test:[a-f0-9]{32}$/.exec(input.callback)?.[0]
    if(!id)return null
    const condition=`${pending} AND id=? AND json_extract(report_json,'$.phase')='confirm'
      AND json_extract(report_json,'$.by')=? AND ${validBot}`
    const args=[w,revision,id,by,w,revision]
    if(!await db.prepare('SELECT 1 FROM lg_sale_prompts WHERE '+condition).bind(...args).first())return null
    // Exercise the real parser and project mapping. Never query real orders,
    // invoke commitSale, trigger delivery or record revenue in this path.
    const projects=await db.prepare('SELECT id FROM lg_projects WHERE workspace_id=? AND active=1 AND id IN (?,?)')
      .bind(w,garageDesk,aduPartnerDesk).all<{id:string}>()
    function verify(text:string,desk:string,cents:number){
      const p=parseSaleReport(text)
      return p?.projectId===desk&&p.report.totalMinor===cents&&p.report.partsMinor===0&&
        projects.results.some(row=>row.id===desk)
    }
    const gd=verify('ID: 990001\nDesk: GD\nTotal: 125$cash\nNo parts',garageDesk,12500)
    const adu=verify('ID: 990002\nDesk: ADU\nTotal: $155 card\nNo parts',aduPartnerDesk,15500)
    const checkedAt=new Date().toISOString()
    const saved=await db.prepare('UPDATE lg_sale_prompts SET report_json=?,expires_at=? WHERE '+condition)
      .bind(JSON.stringify({phase:'done',gd,adu,checkedAt}),expires(),...args).run()
    if(!saved.meta.changes)return null
    // Only coarse results in Worker diagnostics. Never emit a chat, link or report.
    console.info('Telegram Sold test: GD '+(gd?'pass':'fail')+', ADU '+(adu?'pass':'fail'))
    return {text:`TEST ONLY\nService A · ${gd?'Passed':'Check desk'}\nADU · ${adu?'Passed':'Check desk'}\nNo sales, revenue or Meta events were created.`}
  }
  const id='test:'+crypto.randomUUID().replaceAll('-','')
  const state={phase:'confirm' as const,by}
  if(input.linkHash){
    const opened=await db.prepare(`UPDATE lg_sale_prompts SET id=?,report_json=?,expires_at=? WHERE ${pending}
      AND id=? AND json_extract(report_json,'$.phase')='open' AND ${validBot}`)
      .bind(id,JSON.stringify(state),expires(),w,revision,'link:'+input.linkHash,w,revision).run()
    if(!opened.meta.changes)return null
  }else if(!input.direct||!await start(db,w,revision,id,expires(),state,
    {sql:'EXISTS(SELECT 1 FROM lg_sales_telegram WHERE workspace_id=? AND revision=? AND sender=?)',values:[w,revision,by]}))return null
  return {text:'TEST ONLY · Sample reports\nService A · $125 cash\nADU · $155 card\nCheck both desks without recording any sales. Expires in 10 minutes.',
    buttons:[{text:'Run both tests',callback_data:id}]}
}
