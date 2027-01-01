import {Buffer} from 'node:buffer'
import {reportInput,reconcilePublished} from '../../app/server/traffic-reports.ts'
import {employee,assistantAccess} from '../runtime/work/events.mjs'
import {isId,permit,rate,requireThat,validates} from '../runtime/rooms/base.mjs'
import {privateJson} from '../runtime/private-response.mjs'
import {logOperation} from '../runtime/suite.mjs'
import {readBinding,writeBinding} from './settings.mjs'
import {authorizedCard} from './flexcard.mjs'

// A finance working copy is independent of the buyer's publication stream.
// Card labels are stored here too. This handler has no provider capability.
export async function financeRecords(req,{env,context}){
  const t=await employee(req,env)
  permit(assistantAccess(env,t.actor))
  const db=env.DB.handle,w=t.workspace,seat=t.key
  const material=Buffer.from(context.key('finance/work/'+seat),'hex')
  const sources=db.prepare(`SELECT s.id,s.name,p.name project FROM lg_sources s JOIN lg_projects p
    ON p.workspace_id=s.workspace_id AND p.id=s.project_id WHERE s.workspace_id=? AND p.active=1 AND s.active=1`).all(w)
  const funding=db.prepare('SELECT id FROM lg_buyer_funding_sources WHERE workspace_id=?').all(w).map(({id})=>({id,name:'№ '+id.slice(0,8)}))
  // An unallocated internal report may precede the first funding source.
  if(!funding.length)funding.push({id:'00000000-0000-4000-8000-000000000000',name:'Без розподілу'})
  const read=r=>({id:r.id,revision:r.revision,data:readBinding(material,r.id+'/'+r.revision,r.box)})
  const q=new URL(req.url).searchParams
  if(req.method==='GET'){
    const card=q.get('card')
    if(card!==null){
      permit(authorizedCard(db,context.key,card))
      const row=db.prepare("SELECT * FROM bos_edge_finance_work WHERE seat=? AND kind='card' AND id=?").get(seat,card)
      return privateJson(row?read(row):{id:card,revision:0,data:{category:'other'}})
    }
    const rows=db.prepare("SELECT * FROM bos_edge_finance_work WHERE seat=? AND kind='report' ORDER BY updated DESC").all(seat)
    return privateJson({sources,funding,rows:rows.map(read)})
  }
  permit(req.method==='POST'&&!q.size)
  rate({db,person:seat},'finance.work',90)
  const b=await req.json()
  if(b?.action==='review'){
    await reconcilePublished(env.DB,t.actor,env.workspaceAssistantSeat,b)
    return privateJson({ok:true})
  }
  requireThat(b&&validates(b,['kind','id','revision','data'])&&Number.isSafeInteger(b.revision)&&b.revision>=0)
  const {kind,id,revision}=b
  let data
  if(kind==='card'){
    permit(authorizedCard(db,context.key,id))
    requireThat(b.data&&validates(b.data,['category'])&&['media','software','operations','other'].includes(b.data.category))
    data={category:b.data.category}
  }else{
    permit(kind==='report')
    const result=reportInput.safeParse(b.data)
    requireThat(isId(id)&&result.success)
    data=result.data
    requireThat((data.topupMinor||data.feeMinor||data.setupMinor||data.lines.length)&&
      new Set(data.lines.map(l=>JSON.stringify([l.sourceId,l.day]))).size===data.lines.length)
    requireThat(!data.legacyTopupId&&!data.reason&&data.timeZone==='America/Los_Angeles'&&
      data.from<=data.topupDay&&data.topupDay<=data.to&&funding.some(f=>f.id===data.fundingId)&&
      data.lines.every(l=>l.day>=data.from&&l.day<=data.to&&sources.some(s=>s.id===l.sourceId)))
  }
  await t.validate()
  return db.transaction(()=>{
    permit(db.prepare('SELECT 1 WHERE '+t.fence.sql).get(...t.fence.values))
    if(kind==='card')permit(authorizedCard(db,context.key,id))
    const old=db.prepare('SELECT revision FROM bos_edge_finance_work WHERE seat=? AND kind=? AND id=?').get(seat,kind,id)
    requireThat((old?.revision??0)===revision,409,'stale')
    const box=writeBinding(material,id+'/'+(revision+1),data)
    db.prepare('INSERT OR REPLACE INTO bos_edge_finance_work(seat,kind,id,revision,box,updated) VALUES(?,?,?,?,?,?)')
      .run(seat,kind,id,revision+1,box,Date.now())
    logOperation(db,t.actor,'finance.work.'+kind)
    return privateJson({ok:true,revision:revision+1})
  }).immediate()
}
