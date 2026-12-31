import {Buffer} from 'node:buffer'
import {readBinding,writeBinding} from './settings.mjs'
import {employee,buying} from '../runtime/work/events.mjs'
import {current,permit,rate,requireThat,validates,isId} from '../runtime/rooms/base.mjs'
import {logOperation} from '../runtime/suite.mjs'

// An AIO Manual Placement public URL, never a portal session or provider API.
// The only variable for a buyer is the creative label. Do not fetch this URL
// here: a preflight or a link preview would create a fictitious campaign visit.
const ids=['cuuid','suuid','launcher']
const purpose='aio/manual/v1'
function placement(text){
  requireThat(typeof text==='string'&&text.length<512&&/^https:\/\/[a-z0-9.-]+\/?\?[a-zA-Z0-9_.=&-]+$/.test(text))
  let url
  try{url=new URL(text)}catch{requireThat(false)}
  requireThat(url&&url.pathname==='/'&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname))
  const params=url.searchParams
  requireThat(params.size===4&&params.has('creative')&&ids.every(id=>isId(params.get(id))))
  params.set('creative','')
  return url
}
const material=context=>Buffer.from(context.key(purpose),'hex')
function get(context){
  const row=context.env.DB.handle.prepare('SELECT rev,box FROM bos_edge_keys WHERE purpose=?').get(purpose)
  return row?{rev:row.rev,entry:readBinding(material(context),purpose+'/'+row.rev,row.box)}:{rev:0,entry:null}
}
function describe({rev,entry},id){
  if(!entry||entry.destination!==id)return {rev,ready:false}
  return {rev,ready:true,campaign:entry.campaign,domain:placement(entry.url).hostname,qa:entry.qa}
}
export function withPlacement(cards,context){
  // This hook only runs for a bound service. A missing reply must not send
  // someone to the parent sign-in when the service is unreachable.
  if(!cards?.length)return [{mode:'offline'}]
  if(cards?.[0]?.mode!=='central'||!['owner','buyer'].includes(context.p.role))return cards
  const card=cards[0]
  return [{...card,placement:describe(get(context),card.id)}]
}
export async function aioLinks(req,{context,env}){
  requireThat(req.method==='POST'&&!new URL(req.url).search,405,'post_required')
  const t=await employee(req,env)
  const owner=context.p.role==='owner'&&t.owner&&t.actor.appRole==='owner'
  permit((owner||context.p.role==='buyer'&&t.actor.appRole==='affiliate')&&buying(t))
  const b=await req.json().catch(()=>null)
  requireThat(b&&['configure','disable','generate'].includes(b.action))
  permit(owner||b.action==='generate')
  const db=env.DB.handle
  rate({db,person:t.key},'aio.links',60)
  const card=(await env.BOS_DESTINATION_STATUS?.(false))?.[0]
  requireThat(card?.mode==='central',503,'destination_unavailable')
  await t.validate()
  const {rev,entry}=get(context)
  current(b.rev===rev&&b.destination===card.id)
  const keys=['action','destination','rev']
  if(b.action==='generate'){
    requireThat(validates(b,[...keys,'creative'])&&typeof b.creative==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/.test(b.creative))
    current(entry&&entry.destination===card.id)
    const url=placement(entry.url)
    url.searchParams.set('creative',b.creative)
    logOperation(db,t.actor,'bos.aio.link')
    return Response.json({url:url.href,qa:entry.qa})
  }
  let next=null
  if(b.action==='configure'){
    requireThat(validates(b,[...keys,'campaign','url','qa'])&&typeof b.campaign==='string'&&/^\d{1,12}$/.test(b.campaign)&&typeof b.qa==='boolean')
    next={destination:card.id,campaign:b.campaign,url:placement(b.url).href,qa:b.qa}
  }else requireThat(validates(b,keys)&&entry)
  const box=writeBinding(material(context),purpose+'/'+(rev+1),next)
  db.transaction(()=>{
    db.prepare('INSERT OR REPLACE INTO bos_edge_keys VALUES(?,?,?)').run(purpose,rev+1,box)
    logOperation(db,t.actor,'bos.aio.'+b.action)
  })()
  return Response.json({placement:describe({rev:rev+1,entry:next},card.id)})
}
