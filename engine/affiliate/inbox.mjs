import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {accept,createInbox,intakeConfig,receiptInfo,receive} from './intake.mjs'
function store(env,c){
  const key=['inbox-v1',c.office,c.origin,c.campaign,c.destinationId].join('/')
  return env.INBOX.get(env.INBOX.idFromName(key))
}
export class DestinationStatus extends WorkerEntrypoint{
  async read(id,origin){
    const c=intakeConfig(this.env)
    if(id!==c.office||origin!==c.officeOrigin||!c.destinationId)return null
    return store(this.env,c).info()
  }
}
export class Inbox extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    createInbox(ctx.storage.sql)
  }
  info(){return receiptInfo(this.ctx.storage.sql,intakeConfig(this.env))}
  receive(x){return receive(this.ctx.storage,intakeConfig(this.env),x)}
}
export default {fetch(req,env){return accept(req,env,c=>store(env,c))}}
