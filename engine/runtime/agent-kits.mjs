import {X509Certificate,createHash} from 'node:crypto'
import {join} from 'node:path'
import {readFileSync,existsSync} from 'node:fs'
import {zipSync} from './desk-views.mjs'
import {inspect,fingerprint} from '../verify.mjs'
import {destination} from '../agents/frontier-mcp.mjs'
import {requireThat,one,validates} from './rooms/base.mjs'

const supported=['codex','openclaw','hermes','qwencode']
const home=join(import.meta.dirname,'..')
const rootProof=join(home,'PROOF.json')
const shipped=existsSync(rootProof)&&existsSync(join(home,'agents/offline'))
const archive=new Map()
export function connection(config){
  const origin=config.origin
  const pin=origin.startsWith('https://localhost:')?new X509Certificate(config.tls.cert).fingerprint256:'public'
  destination(origin,pin)
  return {version:1,origin,pin}
}
export function hasKits(config){
  if(!shipped)return false
  try{return !!connection(config)}catch{return false}
}
function assets(agent){
  if(archive.has(agent))return archive.get(agent)
  const pin=process.env.BOS_RELEASE_PIN??fingerprint(Buffer.from(JSON.parse(readFileSync(rootProof,'utf8')).spki,'base64'))
  const from=join(home,'agents/offline',agent)
  // Recheck the child bundle before making it available, never the main
  // instance, user home or employee files. Keep this tenant-independent.
  inspect(pin,from)
  const file=JSON.parse(readFileSync(join(from,'PROOF.json'),'utf8'))
  const items={}
  for(const name of [...file.manifest.files.map(row=>row[0]),'PROOF.json']){
    if(!/^[A-Za-z0-9._/-]+$/.test(name)||name.startsWith('/')||name.includes('..'))throw Error('Kit manifest')
    items[agent+'/'+name]=readFileSync(join(from,name))
  }
  archive.set(agent,items)
  return items
}
export function kitReply(config,input){
  requireThat(validates(input,['client'])&&one(input.client,supported))
  requireThat(hasKits(config),409,'kit_not_available')
  const {client}=input
  const data=zipSync({...assets(client),'connection.json':Buffer.from(JSON.stringify(connection(config))+'\n')},
    {level:6,mtime:new Date(2026,0,1)})
  return new Response(data,{headers:{'Content-Type':'application/zip','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff','Content-Disposition':'attachment; filename="bOS-'+client+'.zip"',
    'Content-Length':String(data.byteLength),'Content-Digest':'sha-256=:'+createHash('sha256').update(data).digest('base64')+':'}})
}
