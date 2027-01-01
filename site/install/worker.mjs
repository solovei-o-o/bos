import {DurableObject} from 'cloudflare:workers'
import {cachedMarket} from './market.mjs'
import {application} from './service.mjs'
import {reserve} from './guard.mjs'
import {issuer,validSHA} from './logic.mjs'

export class Orders extends DurableObject{
  async register(challenge,operation){
    if(!validSHA(challenge)||!['hold','release','check','retire'].includes(operation))throw Error('Invalid order')
    return this.ctx.blockConcurrencyWhile(()=>reserve(this.ctx.storage,challenge,operation))
  }
}

export function worker(config){
  return {async fetch(request,env){
    const ledger=(account,challenge,operation)=>{
      const stub=env.ORDERS.get(env.ORDERS.idFromName(account))
      return stub.register(challenge,operation)
    }
    const staticFile=file=>env.ASSETS.fetch(new Request(issuer+'/'+file))
    return application({...config,ledger,staticFile,market:model=>cachedMarket(globalThis.caches?.default,fetch,model)})(request)
  }}
}
