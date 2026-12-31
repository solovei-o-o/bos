import {isIPv4} from 'node:net'
import {check} from './configuration.mjs'

// A private, single-interface installation never falls back to all interfaces.
// Node rejects ambiguous numeric spellings before any name lookup takes place.
export function privateV4(host){
  if(typeof host!=='string'||!isIPv4(host))return false
  const [a,b]=host.split('.').map(Number)
  return a===10||a===172&&b>=16&&b<=31||a===192&&b===168
}

export function endpoint(u,settings={}){
  const host=settings.bind??'127.0.0.1'
  const value=settings.port??(u.port||443),port=Number(value)
  const lan=privateV4(host)
  check((host==='127.0.0.1'||host==='0.0.0.0'||lan)&&
    (typeof value==='number'||typeof value==='string'&&/^[0-9]{1,5}$/.test(value))&&
    Number.isInteger(port)&&port>=0&&port<=65535,'Invalid bind address or port')
  check(host==='127.0.0.1'||!['localhost','127.0.0.1'].includes(u.hostname),'Local-only TLS needs a loopback listener')
  if(lan)check(port===Number(u.port||443),'For a direct LAN server the listening port must match the company HTTPS URL')
  return {host,port,mode:lan?'lan':host==='127.0.0.1'?'loopback':'all'}
}
