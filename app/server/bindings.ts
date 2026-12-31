// Scope checks and the SQL stay in the caller. Each statement belongs to
// the supplied database. Never cache a bound statement, result or identity.
export type Param = string | number | null
export type Row = Record<string, unknown>

// Keep array arguments and positional bindings separate so that an array
// is never accidentally passed as a single placeholder.
export const statement=(db:D1Database,sql:string,values:readonly Param[]=[])=>db.prepare(sql).bind(...values)
export const query=(db:D1Database,sql:string,...values:Param[])=>statement(db,sql,values)
export const prepareFor=<T extends Param=Param>(db:D1Database)=>(sql:string,...values:T[])=>statement(db,sql,values)
export const first=(db:D1Database,sql:string,values:readonly Param[]=[])=>statement(db,sql,values).first<Row>()
export async function rows(db:D1Database,sql:string,values:readonly Param[]=[]){
  return (await statement(db,sql,values).all<Row>()).results??[]
}
export async function all<T>(db:D1Database,sql:string,...values:Param[]){
  return (await statement(db,sql,values).all<T>()).results
}
