import {Buffer} from 'node:buffer'
import wasm from './bos_flex_tls.wasm'
import {transfer} from './tunnel.mjs'

export const pinned=true
const valid=ok=>{if(!ok)throw Error('Egress unavailable')}
export async function exchange(route,u,token,signal){
  const path=u.pathname+u.search
  valid(u.origin==='https://flexcard.cards'&&/^\/api\/v1\/(?:cards\/cards|finance\/(?:accounts|transactions)|coins\/wallets)\/\?limit=\d+&offset=\d+(?:&card=\d+|&id__in=\d{1,16}(?:%2C\d{1,16}){0,49})?$/.test(path))
  valid(/^[!-~]{20,220}$/.test(token))
  return transfer(wasm,JSON.parse(route),()=>Buffer.from('GET '+path+' HTTP/1.1\r\nHost: flexcard.cards\r\nAccept: application/json\r\nAccept-Encoding: identity\r\nConnection: close\r\nUser-Agent: bOS/8.0\r\nX-API-KEY: '+token+'\r\n\r\n'),signal)
}
