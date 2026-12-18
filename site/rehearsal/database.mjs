import initSqlJs from 'sql.js/dist/sql-wasm.js'
import wasmBinary from 'sql.js/dist/sql-wasm.wasm'
import {CompanyDB} from '../../engine/runtime/sql.mjs'

// Dedicated worker. The only filesystem is sql.js's anonymous in-memory DB.
// Statements are finalized after every call even if a role is switched mid-read.
export async function database(){
  const SQL=await initSqlJs({wasmBinary})
  const db=new SQL.Database()
  db.run('PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY; PRAGMA trusted_schema=OFF;')
  let count=0
  const handle={
    exec(sql){db.exec(sql)},
    close(){db.close()},
    transaction(run){
      const go=(...args)=>{
        const id='demo_'+(++count)
        db.run('SAVEPOINT '+id)
        try{
          const out=run(...args)
          if(out?.then)throw Error('Asynchronous transaction')
          db.run('RELEASE '+id)
          return out
        }catch(e){db.run('ROLLBACK TO '+id);db.run('RELEASE '+id);throw e}
      }
      go.immediate=go.deferred=go.exclusive=go
      return go
    },
    prepare(sql){
      const apply=(args,fn)=>{
        const stmt=db.prepare(sql)
        try{
          if(args.length)stmt.bind(args.map(a=>a===true?1:a===false?0:a))
          return fn(stmt)
        }finally{stmt.free()}
      }
      const take=s=>Object.fromEntries(Object.entries(s.getAsObject()).map(([k,v])=>[k,v instanceof Uint8Array?Buffer.from(v):v]))
      let columns
      return {
        columns(){return columns??=apply([],s=>s.getColumnNames().map(name=>({name})))},
        get reader(){return this.columns().length>0},
        get readonly(){return !/\b(?:UPDATE|INSERT|DELETE|REPLACE)\s/i.test(sql)},
        get(...args){return apply(args,s=>s.step()?take(s):undefined)},
        all(...args){return apply(args,s=>{
          const rows=[]
          while(s.step())rows.push(take(s))
          return rows
        })},
        iterate(...args){return this.all(...args)[Symbol.iterator]()},
        run(...args){return apply(args,s=>{
          s.step()
          return {changes:db.getRowsModified(),lastInsertRowid:db.exec('SELECT last_insert_rowid()')[0].values[0][0]}
        })}
      }
    }
  }
  return new CompanyDB(handle)
}
