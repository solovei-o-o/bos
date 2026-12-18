// One SQLite Durable Object per installation. The same SQL is used by the
// desktop handlers (synchronous) and the original D1 server code (async).
const binds=a=>a.map(v=>{
  if(typeof v==='boolean')return Number(v)
  if(ArrayBuffer.isView(v))return v.buffer.slice(v.byteOffset,v.byteOffset+v.byteLength)
  if(v===null||typeof v==='number'||typeof v==='string'||v instanceof ArrayBuffer)return v
  throw new TypeError('Unexpected binding')
})
const mutation=/^\s*(?:UPDATE|REPLACE|INSERT|DELETE|WITH\b)/i
export function database(storage){
  const sql=storage.sql
  let depth=0,revision=0
  function perform(query,args){
    if(query==='SELECT total_changes() n,(SELECT data_version FROM pragma_data_version) version')return {results:[{n:revision,version:1}]}
    let cursor
    try{cursor=sql.exec(query,...binds(args))}catch(error){
      if(__BOS_EDGE_TEST__)console.error('TEST SQLite',error.message.slice(0,120),query.slice(0,88))
      throw error
    }
    const columnNames=cursor.columnNames
    const results=cursor.toArray()
    const changed=mutation.test(query)&&(!/^\s*WITH\b/i.test(query)||cursor.rowsWritten>0)
    const {changes,last_row_id}=changed?sql.exec('SELECT changes() AS changes,last_insert_rowid() AS last_row_id').one():{changes:0,last_row_id:0}
    if(cursor.rowsWritten)revision+=cursor.rowsWritten
    return {success:true,results,columnNames,meta:{changes,last_row_id,rows_read:cursor.rowsRead,rows_written:cursor.rowsWritten,changed_db:changes>0}}
  }
  const transaction=fn=>{
    const exec=(...args)=>storage.transactionSync(()=>{
      depth++
      try{
        const result=fn(...args)
        if(result?.then)throw new TypeError('Database transaction must be synchronous')
        return result
      }finally{depth--}
    })
    return Object.assign(exec,{immediate:exec,deferred:exec,exclusive:exec})
  }
  const handle={
    get inTransaction(){return depth!==0},
    transaction,
    exec(text){sql.exec(text).toArray();revision++},
    prepare(query){
      return {
        get(...args){return perform(query,args).results[0]},
        all(...args){return perform(query,args).results},
        iterate(...args){return perform(query,args).results.values()},
        run(...args){const {changes,last_row_id}=perform(query,args).meta;return {changes,lastInsertRowid:last_row_id}}
      }
    }
  }
  class Statement{
    constructor(text,args=[]){this.text=text;this.args=args}
    bind(...args){return new Statement(this.text,args)}
    result(){return perform(this.text,this.args)}
    async run(){const {columnNames,...r}=this.result();return r}
    async all(){return this.run()}
    async raw(opts){const {columnNames:n,results}=this.result();return [...opts?.columnNames?[n]:[],...results.map(row=>n.map(k=>row[k]))]}
    async first(col){const row=this.result().results[0];return col===undefined?row??null:row?.[col]??null}
  }
  return {handle,prepare:q=>new Statement(q),async batch(list){
    return transaction(()=>list.map(stmt=>{
      if(!(stmt instanceof Statement))throw new TypeError('Wrong workspace')
      const {columnNames,...r}=stmt.result()
      return r
    }))()
  },async exec(text){handle.exec(text);return {count:1,duration:0}}}
}
