// Off by default. Only the server operator can authorize self-hosted services
// on a private network. No CIDRs, browser-selected IPs, TLS exceptions or DNS
// fallbacks. Each pin applies to one advertised adapter, one FQDN and one host.
import {isAbsolute} from 'node:path'
import {servicePackages} from '../core.mjs'
import {read} from '../secure.mjs'
import {dnsName} from './transport.mjs'
import {privateV4} from '../listener.mjs'

const eligible=new Set(servicePackages.filter(e=>!!e.source).map(e=>e.id))
const bad=()=>{throw Object.assign(Error('Check BOS_PRIVATE_CONNECTORS_FILE and its private file permissions.'),{safe:true})}
export function privateConnectors(file){
  const hosts=new Map()
  if(file===undefined)return hosts
  try{
    if(!isAbsolute(file))bad()
    const value=JSON.parse(read(file,8192))
    if(!value||Array.isArray(value)||typeof value!=='object')bad()
    for(const [id,pin] of Object.entries(value)){
      if(!eligible.has(id)||!pin||typeof pin!=='object'||Object.keys(pin).length!==2||
        !Object.hasOwn(pin,'host')||!Object.hasOwn(pin,'ipv4')||!dnsName(pin.host)||!privateV4(pin.ipv4))bad()
      hosts.set(id,Object.freeze({host:pin.host,ipv4:pin.ipv4}))
    }
    return hosts
  }catch{bad()}
}
