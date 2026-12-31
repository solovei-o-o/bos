// This health check uses the public certificate. It needs no session, DB or master key.
import {get} from 'node:https'
import {readFileSync} from 'node:fs'
import {X509Certificate} from 'node:crypto'
import {rootCertificates} from 'node:tls'
const host=new URL(process.env.BOS_ORIGIN||'')
const expected=new X509Certificate(readFileSync(process.env.BOS_TLS_CERT_FILE))
const r=get({host:'127.0.0.1',port:Number(process.env.BOS_PORT||8443),path:'/_health',headers:{Host:host.host},
  ca:[...rootCertificates,expected.toString()],allowPartialTrustChain:true,servername:host.hostname,minVersion:'TLSv1.3',ecdhCurve:'X25519MLKEM768',
  agent:false,timeout:5500
},res=>{
  if(res.statusCode!==200||res.socket.getPeerCertificate().fingerprint256!==expected.fingerprint256)process.exit(1)
  let body=''
  res.on('data',c=>{if(body.length>1024)process.exit(1);body+=c})
  res.on('end',()=>{
    const response=JSON.parse(body)
    process.exit(response.ready===true&&response.workspace==='bOS'?0:1)
  })
})
r.on('timeout',()=>process.exit(1))
r.on('error',()=>process.exit(1))
