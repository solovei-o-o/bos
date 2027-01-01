import SQLite from 'better-sqlite3-multiple-ciphers'
import {lstatSync,chmodSync} from 'node:fs'

const pager={cipher:'sqlcipher',legacy:4,hmac_use:1,hmac_algorithm:2,kdf_algorithm:2,kdf_iter:256000,plaintext_header_size:0}
const controls={trusted_schema:0,foreign_keys:1,temp_store:2,secure_delete:1,mmap_size:0,journal_mode:'wal',synchronous:2}
export function storageReady(db){
  return Object.entries({...pager,...controls}).every(([key,value])=>String(db.pragma(key,{simple:true}))===String(value))
}

// Single Node writer. Each D1 batch runs to completion in a single
// IMMEDIATE transaction. No request can interleave a changes() check.
class Query {
  constructor(owner,sql,args=[]){
    this.owner=owner
    this.sql=sql
    this.args=args
  }
  bind(...values){
    if(values.some(v=>v===undefined))throw new Error('Undefined SQL value')
    return new Query(this.owner,this.sql,values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):
      typeof v==='boolean'?Number(v):v))
  }
  async first(field){
    const a=this.owner.execute(this,'get')
    return field===undefined?a??null:a?.[field]??null
  }
  async all(){return this.owner.execute(this)}
  async run(){return this.owner.execute(this)}
  async raw(options){
    const r=await this.all()
    const head=r.results.length?Object.keys(r.results[0]):this.owner.handle.prepare(this.sql).columns().map(v=>v.name)
    return [...options?.columnNames?[head]:[],...r.results.map(v=>head.map(k=>v[k]))]
  }
}
function parameters(sql,values){
  if(!/\?\d/u.test(sql))return values
  // SQLite permits numbered parameters and positional parameters in one
  // statement. Respect reused numbers and ignore quoted text and comments.
  const positional=new Set(),numbered=new Set()
  let top=0
  for(const token of sql.match(/'(?:(?:'')|[^'])*'|"(?:(?:"")|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\?\d*/gu)??[]){
    if(token==='?')positional.add(++top)
    else if(token.startsWith('?')){
      const index=Number(token.slice(1))
      numbered.add(index)
      positional.delete(index)
      top=Math.max(top,index)
    }
  }
  if(!numbered.size)return values
  if(top!==values.length)throw new Error('Parameter count mismatch')
  const named=Object.fromEntries([...numbered].map(i=>[i,values[i-1]]))
  return [named,...values.filter((v,i)=>!numbered.has(i+1))]
}
export class CompanyDB{
  // Named capability for month close across the AP and enterprise journals.
  bosErpPeriods=true
  #cache=new Map()
  constructor(handle){
    this.handle=handle
    this.changes=handle.prepare('SELECT changes() n,last_insert_rowid() id')
  }
  prepare(sql){return new Query(this,sql)}
  execute(q,mode=''){
    if(!(q instanceof Query)||q.owner!==this)throw new Error('Mismatched statement')
    let stmt=this.#cache.get(q.sql)
    if(!stmt){
      stmt=this.handle.prepare(q.sql)
      if(this.#cache.size>=220)this.#cache.delete(this.#cache.keys().next().value)
      this.#cache.set(q.sql,stmt)
    }
    const args=parameters(q.sql,q.args)
    if(mode==='get')return stmt.get(...args)
    let results=[],changes=0,lastId=0
    if(stmt.reader){
      results=stmt.all(...args)
      if(!stmt.readonly){
        const info=this.changes.get()
        changes=info.n
        lastId=info.id
      }
    }else{
      const info=stmt.run(...args)
      changes=info.changes
      lastId=info.lastInsertRowid
    }
    return {success:true,results,meta:{changes,last_row_id:lastId,rows_read:results.length,rows_written:changes,changed_db:changes>0}}
  }
  async batch(list){
    if(!list.length)return []
    return this.handle.transaction(()=>list.map(q=>this.execute(q))).immediate()
  }
  async exec(sql){this.handle.exec(sql);return {count:1,duration:0}}
  close(){this.#cache.clear();this.handle.close()}
}

export function connect(path,material,create=false){
  if(!Buffer.isBuffer(material)||material.length!==32)throw new Error('Missing database key')
  if(!create){
    const s=lstatSync(path)
    if(!s.isFile()||s.isSymbolicLink()||s.size<4096||s.nlink!==1||process.platform!=='win32'&&(s.mode&0o077))throw new Error('Database permissions or header')
  }
  const db=new SQLite(path,{fileMustExist:!create,timeout:5000})
  try{
    if(create)chmodSync(path,0o600)
    for(const [key,value] of Object.entries(pager)){
      db.pragma(key+'='+value)
      if(String(db.pragma(key,{simple:true}))!==String(value))throw new Error('Required pager encryption not available')
    }
    const secret=Buffer.from(material.toString('hex'),'ascii')
    try{db.key(secret)}finally{secret.fill(0)}
    db.prepare('SELECT count(*) FROM sqlite_schema').get()
    db.pragma('trusted_schema=OFF')
    db.pragma('foreign_keys=ON')
    db.pragma('temp_store=MEMORY')
    db.pragma('secure_delete=ON')
    db.pragma('mmap_size=0')
    db.pragma('cache_size=-16384')
    db.pragma('journal_mode=WAL')
    db.pragma('synchronous=FULL')
    if(!storageReady(db))throw new Error('Storage controls unavailable')
    return new CompanyDB(db)
  }catch{
    db.close()
    throw new Error('Could not unlock the encrypted database')
  }
}
