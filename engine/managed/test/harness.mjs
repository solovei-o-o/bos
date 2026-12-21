// Synthetic, isolated test runner. Not part of the production bundle.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import {randomBytes,randomUUID} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {serve} from '../http.mjs'
export function testDB(){
  const sql=new DatabaseSync(':memory:')
  const src=new URL('../drizzle/',import.meta.url)
  for(const file of readdirSync(src).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(file,src),'utf8'))
  const prepare=(query,args=[])=>{
    const stmt=sql.prepare(query)
    return {bind:(...params)=>prepare(query,params),first:async()=>stmt.get(...args)||null,all:async()=>({results:stmt.all(...args)}),execute:()=>stmt.run(...args)}
  }
  return {sql,prepare,async batch(stmts){
    sql.exec('BEGIN IMMEDIATE')
    try{const changes=stmts.map(s=>s.execute());sql.exec('COMMIT');return changes}catch(e){sql.exec('ROLLBACK');throw e}
  }}
}
export const host='https://studio.example.test'
export const people={owner:'Alex',buyer:'Parker',finance:'Noa',assistant:'River',visitor:'Dana',out:'Dylan'}
export const fake=id=>id?{'oai-authenticated-user-id':'test.'+id,'oai-authenticated-user-email':id+'@example.test','oai-authenticated-user-full-name':people[id]||'Unknown'}:{}
export const env=()=>({DB:testDB(),BOS_COMPANY:'Studio',BOS_TENANT:'test-tenant',BOS_MASTER:randomBytes(32).toString('base64'),BOS_OWNER_LOGIN:'owner@example.test',BOS_PUBLIC_URL:host,BOS_SITES_URL:'https://test-site.example.test'})
export function start(worker=serve({files:{},index:''})){
  const config=env(),cookies=new Map()
  const rpc=async(user,path,data={},status=200,extras={})=>{
    const r=await worker.fetch(new Request(host+path,{method:'POST',body:JSON.stringify(data),headers:{...fake(user),'X-bOS':'7',Origin:host,'Content-Type':'application/json',Cookie:cookies.get(user)||'',...extras}}),config)
    const b=await r.json()
    assert.equal(r.status,status,path+' '+(data.action||'')+' '+r.status+' '+b.error)
    if(r.headers.has('set-cookie'))cookies.set(user,r.headers.get('set-cookie').split(';')[0])
    return b
  }
  const api=(user,path,...rest)=>rpc(user,'/api/'+path,...rest)
  const act=(user,action,fields={},...rest)=>api(user,'act',{op:randomUUID(),action,...fields},...rest)
  const me=(user,status=200)=>api(user,'me',{},status)
  const code=async role=>(await api('owner','link',{role})).link.split('#join=')[1]
  const join=async(role,user=role)=>{
    await api(user,'stage',{code:await code(role)})
    assert.equal((await me(user)).role,role)
    await act(user,'join',{role})
    return (await me(user)).me
  }
  const all=async()=>{await act('owner','enroll');return {owner:(await me('owner')).me,buyer:await join('buyer'),finance:await join('finance')}}
  return {config,api,rpc,act,me,code,join,all,cookies}
}
