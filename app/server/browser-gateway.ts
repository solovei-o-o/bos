import {type browserGateway, readBrowserGateway} from './browser-gateway-config.ts'
export {browserGateway, readBrowserGateway} from './browser-gateway-config.ts'

export type RecordedAttempt={id:string;at:string}
export async function browserDial(gateway: NonNullable<ReturnType<typeof browserGateway>>, digits?: string,attempt?:RecordedAttempt) {
  // The initial browser connection needs the login only. A recorded attempt
  // has one stable destination and expiry across retries of the same request.
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(gateway.secret), { name:'HMAC', hash:'SHA-256' }, false, ['sign'])
  const sign = async (value:string) => Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))), n => n.toString(16).padStart(2,'0')).join('')
  const expiry = Math.floor((attempt?Date.parse(attempt.at):Date.now())/1000) + 90
  const nonce = digits?(attempt?.id??crypto.randomUUID()).replaceAll('-','').slice(0,16):''
  const payload = digits?[gateway.extension,expiry,nonce,digits].join('.'):''
  const [signature, password] = await Promise.all([payload?sign('call.' + payload):null, sign('login.' + gateway.extension)])
  const iceServers = await browserIceServers(gateway.turn, 'crm-' + gateway.extension)
  return {...(iceServers?{iceServers}:{}),wss:gateway.wss,domain:gateway.domain,extensions:[gateway.extension],
    ...(signature?{browserTarget:'sip:c' + payload + '.' + signature.slice(0,32) + '@' + gateway.domain}:{}),
    browserLogin:{extension:gateway.extension,password}}
}

export async function browserIceServers(turn: NonNullable<ReturnType<typeof readBrowserGateway>>['turn'], identity: string): Promise<RTCIceServer[] | undefined> {
  if (!turn) return;
  const encoder = new TextEncoder();
  const username = (Math.floor(Date.now()/1000) + 7200) + ':' + identity;
  const key = await crypto.subtle.importKey('raw', encoder.encode(turn.secret), {name:'HMAC',hash:'SHA-1'},false,['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(username)));
  return [{urls:turn.urls,username,credential:btoa(String.fromCharCode(...digest))}];
}
