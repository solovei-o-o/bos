// One operation, one pairing. The session and relay keys live in RAM and
// are discarded on cancel, pagehide, expiry, approval or component unmount.
import {Core} from '@walletconnect/core'
import {SignClient} from '@walletconnect/sign-client'
import {tronNetwork,type Challenge,type Order} from '../../../lib/treasury'
import {transfer,tron58} from '../../../lib/tron-transfer'

export function temporaryStorage(){
  const keys=new Map<string,unknown>()
  let active=true
  return {
    async getKeys(){return Array.from(keys.keys())},
    async getEntries<T>(){return Array.from(keys.entries()) as [string,T][]},
    async getItem<T>(key:string){return keys.get(key) as T|undefined},
    async setItem<T>(key:string,value:T){if(active)keys.set(key,value)},
    async removeItem(key:string){keys.delete(key)},
    clear(){active=false;keys.clear()}
  }
}
const requireValid=(ok:unknown)=>{if(!ok)throw Error('wallet_session')}
const readSignature=(s:unknown)=>{
  requireValid(typeof s==='string'&&/^(?:0x)?[a-f0-9]{130}$/iu.test(s))
  return String(s)
}
export async function connect(projectId:string,payment:Order|undefined,display:(uri:string)=>void,signal:AbortSignal){
  const storage=temporaryStorage()
  const customStoragePrefix='bos-'+crypto.randomUUID()
  const core=new Core({projectId,storage,customStoragePrefix,logger:'silent',telemetryEnabled:false})
  const key='_walletConnectCore_'+customStoragePrefix
  if(Reflect.get(globalThis,key)===core)Reflect.deleteProperty(globalThis,key)
  const method=payment?'tron_signTransaction':'tron_signMessage'
  let client:Awaited<ReturnType<typeof SignClient.init>>|undefined,topic='',used=false
  const check=()=>requireValid(!signal.aborted&&!used)
  function dispose(){
    storage.clear()
    core.heartbeat.stop()
    void core.relayer.transportClose().catch(()=>{})
    client=undefined
  }
  function close(){
    if(topic&&client){
      const t=topic
      topic=''
      void Promise.race([client.disconnect({topic:t,reason:{code:6000,message:'Session ended'}}),new Promise(r=>setTimeout(r,900))])
        .catch(()=>{}).then(dispose)
    }else dispose()
  }
  signal.addEventListener('abort',close,{once:true})
  try{
    check()
    client=await SignClient.init({core,projectId,logger:'silent',metadata:{name:'Workspace bOS',url:location.origin,
      description:'TRON · USDT',icons:[location.origin+'/ym-notify/ym-192.png']}})
    check()
    const {uri,approval}=await client.connect({requiredNamespaces:{tron:{chains:[tronNetwork],methods:[method],events:[]}}})
    check()
    if(!uri||!uri.startsWith('wc:')||uri.length>1600)throw Error('pairing')
    display(uri)
    const approved=await approval()
    topic=approved.topic
    check()
    const scope=approved.namespaces.tron??approved.namespaces[tronNetwork]
    requireValid(scope?.methods.includes(method))
    const choices=scope.accounts.filter(id=>id.startsWith(tronNetwork+':')).map(id=>id.slice(tronNetwork.length+1))
    const address=payment?choices.find(item=>item===payment.sender)!:choices[0]
    requireValid(address&&tron58.decode(address).length===21&&tron58.decode(address)[0]===65&&tron58.encode(tron58.decode(address))===address)
    display('')
    const instance=client
    const rpc=async(params:object)=>{
      check()
      used=true
      const result=await instance.request<{result?:{signature?:string[];txID?:string};txID?:string;signature?:string|string[]}>({
        chainId:tronNetwork,topic,request:{method,params}})
      requireValid(!signal.aborted)
      return result
    }
    return {address,async verify(c:Challenge,workspace:string){
      requireValid(!payment&&c.expires>Date.now()&&c.expires<=Date.now()+310_000&&
        /^[a-f0-9]{40}$/u.test(workspace)&&/^[a-f0-9-]{36}$/u.test(c.nonce)&&/^[a-f0-9]{96}$/u.test(c.token))
      const message=['Workspace bOS | Verify TRON address only','No transfer. No token allowance.',location.origin,
        'Workspace '+workspace,'Address '+address,'Family '+address,'WalletConnect',
        'Expires '+new Date(c.expires).toISOString(),'Nonce '+c.nonce,'Binding '+c.token].join('\n')
      requireValid(c.message===message)
      return readSignature((await rpc({address,message})).signature)
    },async sign(o:Order){
      const q=o.quote
      if(!q||!payment)throw Error('quote')
      requireValid(o.id===payment.id&&o.sender===address&&o.recipient===payment.recipient&&o.fee===payment.fee&&
        o.amount===payment.amount&&q.amount===o.amount&&q.sender===address&&q.recipient===o.recipient&&q.fee===o.fee&&
        o.state==='quoted'&&o.canSign&&o.tx===q.tx&&q.expiration>Date.now()+8000&&q.timestamp<=Date.now()+10_000)
      const transaction=transfer(q)
      requireValid(transaction.txID===q.tx)
      const reply=await rpc({address,transaction:{transaction}})
      const signed=reply.result??reply
      requireValid(signed.txID===q.tx&&Array.isArray(signed.signature)&&signed.signature.length===1)
      return readSignature(signed.signature?.[0])
    }}
  }catch{
    close()
    throw Error('wallet_session')
  }
}
export type Connection=Awaited<ReturnType<typeof connect>>
