// Operator state never contains a plaintext kubeconfig, password or database
// key. Keep the 32-byte recovery file and encrypted profile in separate stores.
import {spawnSync} from 'node:child_process'
import {randomBytes,randomUUID,X509Certificate} from 'node:crypto'
import {resolve,dirname,join} from 'node:path'
import {existsSync,readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {Safe,read,save,outside,guard} from '../secure.mjs'
import {keyfile,generateFile} from '../credentials.mjs'
import {verifyCertificate,documentInput,site} from '../instance.mjs'
import {normalized} from '../market/inventory.mjs'
import {validate,ensure} from './kube.mjs'
const key=()=>randomBytes(32).toString('hex')
const codec=k=>new Safe(k,'v1','kubernetes')
function unpack(bytes){try{return JSON.parse(bytes.toString())}finally{bytes.fill(0)}}
function location(file){
  const recovery=process.env.BOS_RECOVERY_FILE
  ensure(file&&recovery&&outside(dirname(resolve(file)),resolve(recovery)),'Set BOS_RECOVERY_FILE outside the private profile directory')
  guard(dirname(resolve(file)),true)
  return recovery
}
export function load(file){
  const root=keyfile(location(file)),box=codec(root)
  try{
    const profile=unpack(box.unwrap('bootstrap',read(file,524288)))
    validate(profile.options)
    return profile
  }finally{box.close();root.fill(0)}
}
export function store(file,state,replace){
  const recovery=location(file)
  if(!replace&&!existsSync(recovery))generateFile(recovery)
  const root=keyfile(recovery),box=codec(root)
  const bytes=Buffer.from(JSON.stringify(state))
  try{save(file,box.wrap('bootstrap',bytes),replace)}finally{box.close();root.fill(0);bytes.fill(0)}
}
function authority(){
  const cwd=mkdtempSync(join(tmpdir(),'bos-sign-'))
  const ssl=(...args)=>{
    const p=spawnSync('openssl',args,{cwd,timeout:14000,stdio:['ignore','pipe','pipe']})
    ensure(p.status===0,'OpenSSL 3 is required for internal certificates')
  }
  const text=name=>readFileSync(join(cwd,name),'utf8')
  try{
    const ec=['-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes']
    ssl('req','-x509',...ec,'-days','730','-keyout','ca.key','-out','ca.crt','-subj','/CN=bOS private services',
      '-addext','basicConstraints=critical,CA:TRUE','-addext','keyUsage=critical,keyCertSign,cRLSign')
    const result={ca:text('ca.crt')}
    for(const name of ['pg','redis']){
      const host='bos-'+name
      writeFileSync(join(cwd,'server.cnf'),'basicConstraints=critical,CA:FALSE\nauthorityKeyIdentifier=keyid,issuer\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:'+host+'\n')
      ssl('req','-new',...ec,'-keyout','private','-out','request','-subj','/CN='+host)
      ssl('x509','-req','-in','request','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial',
        '-days','364','-out','signed.crt','-extfile','server.cnf')
      const leaf=new X509Certificate(text('signed.crt'))
      ensure(leaf.checkHost(host)&&leaf.verify(new X509Certificate(result.ca).publicKey),'Internal certificate could not be verified')
      result[name+'Key']=text('private')
      result[name+'Cert']=text('signed.crt')
    }
    return result
  }finally{rmSync(cwd,{recursive:true,force:true})}
}
export function tls(input){
  const cert=readFileSync(input.certFile,'utf8'),key=read(input.keyFile,65536).toString()
  ensure(cert.length<=65536&&!cert.includes('PRIVATE KEY'),'Provide a certificate chain without private keys')
  verifyCertificate(site(input.origin),{cert,key})
  return {cert,key}
}
export function profile(input){
  const {namespace,origin,pin,image,workers=2,storageClass,pullSecret,providers=[]}=input
  const options=validate({namespace,origin,image,pin,workers,storageClass,pullSecret,providers,version:1,tenant:randomUUID()})
  const {email,password,packages}=input
  ensure(typeof email==='string'&&email.length<=100&&/^[a-z\d._+-]+@[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(email),'Use the work email of the owner')
  ensure(typeof password==='string'&&password.trim().length>=16&&password.length<=128&&!/\p{Cc}/u.test(password)&&
    password.toLowerCase()!==email.toLowerCase(),'Use a new owner password (16–128 characters)')
  const {company}=documentInput({company:input.company,policies:'',charter:'',principles:''})
  if(packages!==undefined)normalized(packages)
  const keys={...tls(input),...authority(),master:key(),pgApi:key(),pgRunner:key(),redisApi:key(),
    redisRunner:key(),admin:key(),storage:key(),jobs:key(),archive:key()}
  return {options,keys,bootstrap:{company,email,password,packages}}
}
export function renewed(p,input){
  ensure(!p.bootstrap&&input&&!Array.isArray(input)&&typeof input==='object'&&
    Object.keys(input).every(k=>k==='keyFile'||k==='certFile')&&
    (Object.keys(input).length===0||input.keyFile&&input.certFile),'Supply both TLS files or an empty object')
  const next={...p,options:validate({...p.options,certId:randomBytes(8).toString('hex')}),keys:{...p.keys,...authority()}}
  if(input.certFile||input.keyFile)Object.assign(next.keys,tls({...input,origin:p.options.origin}))
  verifyCertificate(site(next.options.origin),next.keys)
  return next
}
