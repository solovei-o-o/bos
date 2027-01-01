import {createHmac} from 'node:crypto'
import {servicePackages} from '../core.mjs'
import {dnsName,fetchRecord,publicGet} from './transport.mjs'

// A result consists exclusively of a known metric and a bounded enum,
// integer or UTC timestamp. Upstream titles, subjects, URLs and PII are
// discarded, even when a provider returns the complete record.
const need=value=>{if(!value)throw Object.assign(Error('Invalid service configuration'),{safe:true})}
const only=(name,label,kind='id')=>({name,label,kind,optional:false})
const self=only('server','HTTPS · office.example.org','domain')
const token=only('accessKey','API token','secret')
const standard=label=>[only('record',label),token]
const hosted=label=>[self,...standard(label)]
export const forms={
  bitbucket:[only('record','workspace/repository-slug'),only('accessKey','Repository access token','secret')],
  gitea:[self,only('record','owner/repository'),only('accessKey','Personal access token','secret')],
  asana:standard('Project GID'),
  openproject:hosted('Project ID'),
  hubspot:standard('Company ID'),
  espocrm:hosted('Account ID'),
  notion:standard('Page ID · UUID'),
  bookstack:[self,only('record','Book ID'),only('user','Token ID'),only('accessKey','Token secret','secret')],
  zendesk:[only('server','Subdomain · example.zendesk.com','domain'),only('record','Ticket ID'),only('accessKey','OAuth access token','secret')],
  zammad:hosted('Ticket ID'),
  bitly:standard('Bitlink · bit.ly/Abc123'),
  shlink:hosted('Short code · Abc123'),
  mailchimp:[only('server','Data center · us21'),only('record','Audience ID'),only('accessKey','Marketing API key','secret')],
  listmonk:[self,only('user','API user'),only('record','List ID'),token],
}
const services=new Map(servicePackages.map(s=>[s.id,s]))
const integer=s=>/^[1-9][0-9]{0,20}$/.test(s)
const code=s=>/^[A-Za-z0-9_-]{1,128}$/.test(s)
const guid=s=>/^(?:[\da-f]{32}|[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i.test(s)
const uuid=s=>s.toLowerCase().replaceAll('-','')
const basic=(user,key)=>({authorization:'Basic '+Buffer.from(user+':'+key).toString('base64')})
const bearer=key=>({authorization:'Bearer '+key})
const api=key=>({'x-api-key':key})
function origin(s){
  const host=s.toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'')
  need(dnsName(host)&&new URL('https://'+host).hostname===host)
  return 'https://'+host
}
function get(url,headers){return {url,headers}}
export function target(id,c){
  need(services.has(id)&&c&&typeof c==='object'&&Object.keys(c).length===forms[id].length&&
    forms[id].every(f=>Object.hasOwn(c,f.name)&&typeof c[f.name]==='string'&&/^[\x21-\x7e]{1,2048}$/.test(c[f.name])))
  const {record:r,server:s,user:u,accessKey:key}=c
  need(key.length>=12)
  if(['asana','openproject','hubspot','bookstack','zendesk','zammad','listmonk'].includes(id))need(integer(r))
  switch(id){
    case 'bitbucket':
    case 'gitea':{
      need(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/.test(r))
      if(id==='gitea')return get(origin(s)+'/api/v1/repos/'+r,{authorization:'token '+key})
      return get('https://api.bitbucket.org/2.0/repositories/'+r+'?fields=full_name,updated_on',bearer(key))
    }
    case 'asana':
      return get('https://app.asana.com/api/1.0/projects/'+r+'?opt_fields=gid,archived',bearer(key))
    case 'openproject':
      return get(origin(s)+'/api/v3/projects/'+r,basic('apikey',key))
    case 'hubspot':
      return get('https://api.hubapi.com/crm/v3/objects/companies/'+r+'?properties=hs_lastmodifieddate',bearer(key))
    case 'espocrm':
      need(code(r))
      return get(origin(s)+'/api/v1/Account/'+r,api(key))
    case 'notion':
      need(guid(r))
      return get('https://api.notion.com/v1/pages/'+uuid(r),{...bearer(key),'notion-version':'2026-12-01'})
    case 'bookstack':
      need(code(u)&&!key.includes(':'))
      return get(origin(s)+'/api/books/'+r,{authorization:'Token '+u+':'+key})
    case 'zendesk':{
      const base=origin(s)
      need(/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.zendesk\.com$/.test(base))
      return get(base+'/api/v2/tickets/'+r,bearer(key))
    }
    case 'zammad':
      return get(origin(s)+'/api/v1/tickets/'+r,{authorization:'Token token='+key})
    case 'bitly':{
      const [domain,hash,...rest]=r.split('/')
      need(dnsName(domain)&&hash&&code(hash)&&!rest.length)
      return get('https://api-ssl.bitly.com/v4/bitlinks/'+r+'/clicks/summary?unit=day&units=-1',bearer(key))
    }
    case 'shlink':
      need(code(r))
      return get(origin(s)+'/rest/v3/short-urls/'+r,api(key))
    case 'mailchimp':
      need(/^us[1-9]\d{0,2}$/.test(s)&&code(r)&&key.endsWith('-'+s))
      return get('https://'+s+'.api.mailchimp.com/3.0/lists/'+r+'?fields=id,stats.member_count',basic('bos',key))
    case 'listmonk':
      need(/^[A-Za-z0-9_.@-]{1,150}$/.test(u))
      return get(origin(s)+'/api/lists/'+r,basic(u,key))
  }
  need(false)
}

const stamp=value=>{
  need(typeof value==='string'&&/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)?$/.test(value))
  const utc=value.includes(' ')?value.replace(' ','T')+'Z':value
  need(/(?:Z|[+-]\d\d:\d\d)$/.test(utc)&&Number.isFinite(Date.parse(utc)))
  return {kind:'updated',value:new Date(utc).toISOString()}
}
const count=(kind,value)=>{need(Number.isSafeInteger(value)&&value>=0);return {kind,value}}
const active=value=>{need(typeof value==='boolean');return {kind:'project',value:value?'active':'archived'}}
function metric(id,r,d){
  const same=n=>need((typeof n==='string'||Number.isSafeInteger(n))&&String(n)===r)
  switch(id){
    case 'bitbucket':
    case 'gitea':
      need(typeof d.full_name==='string'&&d.full_name.toLowerCase()===r.toLowerCase())
      return stamp(id==='gitea'?d.updated_at:d.updated_on)
    case 'asana':
      same(d.data?.gid)
      need(typeof d.data.archived==='boolean')
      return active(!d.data.archived)
    case 'openproject':
      same(d.id)
      need(d._type==='Project')
      return active(d.active)
    case 'hubspot':
      same(d.id)
      need(d.archived===false)
      return stamp(d.updatedAt)
    case 'espocrm':
      same(d.id)
      need(!d.deleted)
      return stamp(d.modifiedAt)
    case 'notion':
      need(d.object==='page'&&guid(d.id)&&uuid(d.id)===uuid(r)&&d.in_trash===false)
      return stamp(d.last_edited_time)
    case 'bookstack':
      same(d.id)
      return stamp(d.updated_at)
    case 'zendesk':
      same(d.ticket?.id)
      need(['new','open','pending','hold','solved','closed'].includes(d.ticket.status))
      return {kind:'ticket',value:d.ticket.status}
    case 'zammad':
      same(d.id)
      return count('stateId',d.state_id)
    case 'bitly':
      return count('clicks',d.total_clicks)
    case 'shlink':
      same(d.shortCode)
      return count('visits',d.visitsSummary?.total)
    case 'mailchimp':
      same(d.id)
      return count('members',d.stats?.member_count)
    case 'listmonk':{
      same(d.data?.id)
      // v6.2 sums a materialized total and its groups again in GET /lists/:id.
      // Only confirmed members are subscribed. Never infer them by halving
      // subscriber_count or counting unconfirmed and unsubscribed addresses.
      const groups=d.data.subscriber_statuses
      need(groups&&typeof groups==='object'&&!Array.isArray(groups)&&
        Object.entries(groups).every(([status,n])=>['confirmed','unconfirmed','unsubscribed'].includes(status)&&
          Number.isSafeInteger(n)&&n>=0))
      const total=Object.values(groups).reduce((a,b)=>a+b,0)
      need(Number.isSafeInteger(total)&&Number.isSafeInteger(d.data.subscriber_count)&&
        (d.data.subscriber_count===total||d.data.subscriber_count===2*total))
      return count('members',groups.confirmed??0)
    }
  }
  need(false)
}
export function serviceTag(env,id,c){
  if(!c||!services.has(id))return
  return createHmac('sha256',Buffer.from(env.ASTRA_DATA_KEY,'hex'))
    .update(JSON.stringify([id==='listmonk'?'bos/confirmed/1':'bos/package/1',id,forms[id].map(f=>c[f.name]),...c.privateRoute?[c.privateRoute]:[]])).digest('hex')
}
export async function inspectService(id,fields,fetcher,pin){
  const req=target(id,fields)
  if(pin){
    need(services.get(id).source&&new URL(req.url).hostname===pin.host)
    fetcher??=publicGet(undefined,undefined,pin)
  }
  try{
    const response=await fetchRecord(req,fetcher)
    return {resources:[services.get(id).name],metric:metric(id,fields.record,response)}
  }catch{return null}
}
