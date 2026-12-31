// These same options drive the HTTPS listener and the private handshake check.
// The probe sends no traffic and does not observe a user's browser connection.
import {duplexPair} from 'node:stream'
import {createServer,connect,checkServerIdentity} from 'node:tls'
import {isIP} from 'node:net'
import {X509Certificate} from 'node:crypto'

export const hybridGroup='X25519MLKEM768'
export function transport(c){
  return {key:c.tls.key,cert:c.tls.cert,minVersion:'TLSv1.3',
    ecdhCurve:c.strictHybrid?hybridGroup:hybridGroup+':X25519:prime256v1'}
}

function exchange(config,hostname,curve){
  return new Promise(resolve=>{
    const [left,right]=duplexPair()
    let client,peer,server,accepted=false,closed=false
    const finish=state=>{
      if(closed)return
      closed=true
      clearTimeout(timeout)
      client?.destroy()
      peer?.destroy()
      left.destroy()
      right.destroy()
      resolve(state)
    }
    const fail=()=>finish('error')
    const timeout=setTimeout(fail,3000)
    try{
      const leaf=new X509Certificate(config.cert)
      server=createServer(config,socket=>{
        peer=socket
        peer.on('error',fail)
        accepted=peer.getProtocol()==='TLSv1.3'&&!peer.isSessionReused()
        socket.end('ok')
      })
      server.on('error',fail)
      server.on('tlsClientError',error=>{
        // An arbitrary timeout or certificate failure is not proof of rejection.
        finish(error.code==='ERR_SSL_NO_SUITABLE_KEY_SHARE'?'no-share':'error')
      })
      left.on('error',fail)
      right.on('error',fail)
      server.emit('connection',left)
      const opts={socket:right,host:hostname,ca:leaf.toString(),allowPartialTrustChain:true,
        checkServerIdentity:(_,cert)=>checkServerIdentity(hostname,cert),rejectUnauthorized:true,
        minVersion:'TLSv1.3',maxVersion:'TLSv1.3',ecdhCurve:curve}
      if(!isIP(hostname))opts.servername=hostname
      client=connect(opts)
      let verified=false,received=''
      client.on('secureConnect',()=>{
        const name=client.getEphemeralKeyInfo()?.name
        verified=client.authorized&&client.getProtocol()==='TLSv1.3'&&!client.isSessionReused()&&
          client.getPeerCertificate().fingerprint256===leaf.fingerprint256&&name?.toUpperCase()===curve.toUpperCase()
      })
      client.on('data',part=>{received+=part.toString('ascii')})
      client.on('end',()=>finish(accepted&&verified&&received==='ok'?'established':'error'))
      client.on('error',fail)
    }catch{fail()}
  })
}
export async function testTransport(c){
  const hostname=new URL(c.origin).hostname
  const [hybrid,compat]=await Promise.all([hybridGroup,'X25519'].map(curve=>exchange(transport(c),hostname,curve)))
  return {handshake:hybrid==='established',fallback:compat==='no-share'?'blocked':compat==='established'?'allowed':'unknown',
    policy:compat===(c.strictHybrid?'no-share':'established')}
}
