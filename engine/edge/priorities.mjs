import {version} from '../managed/seats.mjs'
import {resolveSiteActor,teamContext,planningCatalog,visibleEntries,readRequests,personalProgress,appearance} from '../runtime/core.mjs'

// One plan and one payable ledger. The browser, Dot and the full desk use
// the same membership fences. Never include receipts, customer files,
// message content, addresses, descriptions or other people's private drafts.
export async function priorities(req,env){
  if(req.method!=='GET')return new Response(null,{status:405})
  const a=await resolveSiteActor(req,env),db=env.DB
  const t=await teamContext(db,a,env)
  const {nodes}=await planningCatalog(db,a)
  const filter=visibleEntries(a)
  const visible=await db.prepare(`SELECT e.id,e.title,e.status,e.end_date due,e.assignee_id assignee,
      ag.urgent urgent,ag.tier tier
    FROM lg_core_plan_entries e LEFT JOIN lg_astra_grades ag ON ag.workspace_id=e.workspace_id AND ag.task_id=e.id
    WHERE e.workspace_id=? AND e.kind='task' AND e.status<>'done'
      AND e.node_id IN (SELECT value FROM json_each(?)) AND ${filter.sql}
    ORDER BY e.assignee_id=? DESC, e.end_date ASC, ag.urgent DESC,e.id LIMIT 46`)
    .bind(a.workspaceId,JSON.stringify(nodes.map(n=>n.id)),...filter.args,t.key).all()
  const money=async filter=>readRequests(new Request(new URL('/api/team/finance?filter='+filter,req.url)),t)
  const [pending,open,progress,look]=await Promise.all([money('pending'),money('unpaid'),
    personalProgress(t,nodes.map(n=>n.id)).count.first(),appearance(t)])
  await t.validate()
  const expenses=[...pending.rows,...open.rows]
  return Response.json({version,source:'workspace',progress:{xp:progress.xp,done:progress.done,look},
    tasks:visible.results.slice(0,45).map(x=>({id:x.id,title:x.title,due:x.due,status:x.status,
      priority:x.urgent?'urgent':x.tier==='complex'?'focus':'normal',assignedToMe:x.assignee===t.key})),
    expenses:expenses.slice(0,45).map(x=>({id:x.id,title:x.purpose.split('\n')[0].slice(0,155),minorUnits:String(x.amount),
      decimals:x.currency==='USDT'?6:2,currency:x.currency,status:x.state,due:x.due,requestedByMe:x.mine,needsReview:x.review})),
    truncated:visible.results.length>45||pending.more||open.more||expenses.length>45})
}
