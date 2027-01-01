// A fresh deployment has no Durable Object id in its settings. Keep a single
// pointer in the company namespace. It contains neither an account nor a
// second ledger. Its only writer is this Worker's signed-in owner path.
const indexName='bOS/installation/v1'
const manual=env=>/^[a-f0-9]{64}$/.test(env.BOS_DOT_OFFICE||'')
export const automatic=env=>env.BOS_DOT_AUTO==='first-owner'&&!!env.BOS_PUBLIC_URL&&
  !!env.BOS_MACHINE_ORIGIN&&!env.BOS_DOT_OFFICE&&!env.BOS_INTAKE_OFFICE
export const isDirectory=(ctx,env)=>automatic(env)&&env.COMPANY.idFromName(indexName).toString()===ctx.id.toString()
export async function register(ctx,env,claim){
  if(!isDirectory(ctx,env))return null
  return ctx.blockConcurrencyWhile(async()=>{
    const row=await ctx.storage.get('owner-office-v1')
    if(row)return row.origin===env.BOS_PUBLIC_URL&&row.gateway===env.BOS_SITES_URL?row.id:null
    if(!claim||!/^[a-f0-9]{64}$/.test(claim)||claim===ctx.id.toString())return null
    const id=env.COMPANY.idFromString(claim).toString()
    await ctx.storage.put('owner-office-v1',{id,origin:env.BOS_PUBLIC_URL,gateway:env.BOS_SITES_URL})
    return id
  })
}
export async function resolution(env,claim){
  if(manual(env))return env.BOS_DOT_OFFICE
  if(!automatic(env))return null
  return env.COMPANY.getByName(indexName).installation(claim??null)
}
export async function ownerMatch(office,msg,owner){
  const env=office.env
  if(!automatic(env)||office.pinned)return
  if(!owner||msg.actor!==owner.id||msg.host!==env.BOS_MACHINE_ORIGIN||msg.origin!==env.BOS_PUBLIC_URL)return
  const id=office.ctx.id.toString()
  if(env.COMPANY.idFromName('office/1/'+msg.tenant).toString()!==id)return
  office.pinned=await resolution(env,id)===id
}
