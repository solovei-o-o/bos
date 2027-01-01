import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers'
import {MailStore} from './store.mjs'
import {emailConfig,localAddress,maxMail,parseInbound} from './message.mjs'

const box=(env,c)=>env.MAILBOX.get(env.MAILBOX.idFromName('mailbox-v1/'+c.office+'/'+c.domain))
export class Mailbox extends DurableObject{
  constructor(ctx,env){
    super(ctx,env)
    this.mail=new MailStore(ctx.storage,emailConfig(env),env.OUTBOUND)
  }
  accepts(email){return this.mail.accepts(email)}
  async receive(to,from,raw){
    const c=emailConfig(this.env)
    if(!this.mail.accepts(to))return false
    const parsed=await parseInbound(c,to,from,raw)
    return this.mail.inbound(parsed)
  }
  run(auth,b){return this.mail.run(auth,b)}
}
export class OfficeMail extends WorkerEntrypoint{
  async work(office,origin,auth,request){
    const c=emailConfig(this.env)
    if(office!==c.office||origin!==c.origin)return {error:403,code:'not_available'}
    return box(this.env,c).run(auth,request)
  }
}
// No fetch handler and no HTTP routes. The RFC 5321 envelope controls
// delivery. To, Cc, Reply-To and message content never grant access.
export default {
  async email(message,env){
    const c=emailConfig(env),to=localAddress(c,message.to)
    const reject=()=>message.setReject('Recipient unavailable')
    if(!to||!await box(env,c).accepts(to))return reject()
    if(message.rawSize>maxMail)return message.setReject('Message size exceeds 5 MiB')
    const raw=await new Response(message.raw).arrayBuffer()
    if(!await box(env,c).receive(to,message.from,raw))return reject()
  }
}
