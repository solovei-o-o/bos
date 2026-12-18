// Shared policy for the desktop host and the server edition.
import {extraKeys,validateExtra} from './connectors.mjs'
import {resolveSiteActor} from './core.mjs'
import {logOperation} from './suite.mjs'
const fail=(status,code)=>Response.json({code},{status})
import {workspace} from './seed-company.mjs'
export function check(value,message='Invalid configuration'){
  if(!value)throw Object.assign(new Error(message),{safe:true})
}
export const supported=new Set([
 ...extraKeys,
 'BOS_TURN_URLS','BOS_TURN_SECRET',
 'TEAM_GOOGLE_CLIENT_ID','TEAM_GOOGLE_CLIENT_SECRET','TEAM_GOOGLE_DOMAIN','TEAM_GOOGLE_OWNER_EMAIL',
 'TEAM_REOWN_PROJECT_ID','TEAM_PUSH','TEAM_TRONGRID_KEY','ASTRA_API_KEY','ASTRA_MODEL',
 'LEADGEN_CLICKUP_CONFIG','BOS_SLACK_CLIENT_ID','BOS_SLACK_CLIENT_SECRET','BOS_SLACK_TEAM_ID',
 'BOS_OPENAI_CLIENT_ID','BOS_OPENAI_CLIENT_SECRET','BOS_OPENAI_AUTH_METHOD',
 'BOS_APPLE_SERVICE_ID','BOS_APPLE_TEAM_ID','BOS_APPLE_KEY_ID','BOS_APPLE_KEY',
])
export function connections(input={}){
  check(input&&typeof input==='object'&&!Array.isArray(input)&&Object.entries(input).every(([k,v])=>
    supported.has(k)&&typeof v==='string'&&v.trim().length>0&&v.length<64000),'Unrecognised connection or empty value')
  for(const group of [['TEAM_GOOGLE_CLIENT_ID','TEAM_GOOGLE_CLIENT_SECRET'],['ASTRA_API_KEY','ASTRA_MODEL'],
    ['BOS_SLACK_CLIENT_ID','BOS_SLACK_CLIENT_SECRET','BOS_SLACK_TEAM_ID'],['BOS_APPLE_SERVICE_ID','BOS_APPLE_TEAM_ID','BOS_APPLE_KEY_ID','BOS_APPLE_KEY']]){
    check(!group.some(k=>input[k])||group.every(k=>input[k]),'Incomplete connector credentials')
  }
  if(input.BOS_OPENAI_CLIENT_ID||input.BOS_OPENAI_CLIENT_SECRET||input.BOS_OPENAI_AUTH_METHOD){
    const method=input.BOS_OPENAI_AUTH_METHOD||(input.BOS_OPENAI_CLIENT_SECRET?'client_secret_basic':'none')
    check(input.BOS_OPENAI_CLIENT_ID&&['none','client_secret_basic','client_secret_post'].includes(method)&&
      (method==='none')===!input.BOS_OPENAI_CLIENT_SECRET,'Invalid OpenAI identity client')
  }
  if(input.BOS_TURN_URLS||input.BOS_TURN_SECRET){
    const urls=input.BOS_TURN_URLS?.split(',')
    check(urls?.length&&urls.length<=4&&urls.every(url=>/^turns?:[a-z\d-]+(?:\.[a-z\d-]+)+:[\d]{2,5}(?:\?transport=(?:tcp|udp))?$/i.test(url)
      &&+url.split(':')[2].split('?')[0]<=65535)&&input.BOS_TURN_SECRET?.length>=24,'Incomplete call relay')
  }
  if(input.TEAM_REOWN_PROJECT_ID)check(/^[a-f\d]{32}$/i.test(input.TEAM_REOWN_PROJECT_ID),'Invalid WalletConnect project ID')
  if(input.TEAM_GOOGLE_DOMAIN)check(/^[a-z\d-]+(?:\.[a-z\d-]+)+$/.test(input.TEAM_GOOGLE_DOMAIN),'Invalid Google domain')
  validateExtra(input,workspace,check)
  return input
}
export function documentInput(value){
  const keys=['company','principles','charter','policies']
  check(value&&typeof value==='object'&&keys.every((k,i)=>typeof value[k]==='string'&&value[k].length<=(i?8000:100)&&
    !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value[k].replace(/\r\n/g,'\n')))&&value.company.trim().length>=2&&!/[\n\r\t]/.test(value.company),'Invalid company documents')
  return Object.fromEntries(keys.map(k=>[k,value[k].trim()]))
}
export async function company(req,env){
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  const db=env.DB.handle
  const owner=actor.appRole==='owner',read=db.prepare('SELECT revision,at,content FROM bos_documents ORDER BY revision DESC LIMIT 1')
  const view=row=>({revision:row.revision,at:row.at,...JSON.parse(row.content),owner})
  if(req.method==='GET')return Response.json(view(read.get()))
  if(!owner||req.method!=='POST')return fail(403)
  let body,doc
  try{body=await req.json();doc=documentInput(body)}catch{return fail(422,'invalid_company')}
  await actor.validate(env.DB)
  return db.transaction(()=>{
    const now=read.get()
    if(body.revision!==now.revision)return Response.json({code:'stale',message:'Оновіть сторінку. Інший адміністратор уже змінив документи.'},{status:409})
    db.prepare('INSERT INTO bos_documents VALUES(?,?,?,?)').run(now.revision+1,actor.userId,new Date().toISOString(),JSON.stringify(doc))
    db.prepare("UPDATE lg_core_nodes SET title=?,mutation_id=? WHERE workspace_id=? AND id='core'").run(doc.company,crypto.randomUUID(),workspace)
    logOperation(db,actor,'bos.standards')
    return Response.json(view(read.get()))
  }).immediate()
}
