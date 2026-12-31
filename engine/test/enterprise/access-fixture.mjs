import {webcrypto as wc} from 'node:crypto'
import {office,id,assert} from './fixture.mjs'
import {accessPolicy as acl} from '../../dist/runtime/core.mjs'
export {acl}
export const limited=(f='classic')=>({...acl.selected(),front:f,scope:'role',
  fields:[...acl.fields],rights:acl.rights(2)})
export async function identityOffice(t){
  const lease=await office(t),{a,owner}=lease
  const send=async (p=owner,path='access?view=me',body=null,want=200)=>{
    const res=await a.query(path.startsWith('/')?path:'/api/bos/'+path,{body,headers:{cookie:p.cookie}})
    assert.equal(res.status,want,[path,body?.action,res.status,res.data?.code].join(' '))
    if(want===200)assert.equal(res.h['cache-control'],'private, no-store')
    return res.data
  }
  const who=p=>send(p)
  const map=()=>send(owner,'access?view=directory')
  const manage=async (b,want,login=owner)=>send(login,'access',{requestId:id(),revision:(await map()).revision,...b},want)
  const rule=(target,id,rule,want)=>manage({action:'rule',target,id,rule},want)
  const device=async()=>{
    const pair=await wc.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['verify','sign'])
    const {x,y}=await wc.subtle.exportKey('jwk',pair.publicKey)
    const publicKey={x,y}
    const sign=async(p,purpose='register',name=purpose==='register'?'Test browser':'')=>{
      const {nonce,message}=await send(p,'access',{action:'challenge',purpose,name,publicKey})
      const signature=Buffer.from(await wc.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,Buffer.from(message))).toString('base64url')
      return {action:'prove',signature,nonce,publicKey}
    }
    return {sign,register:async(p,mode='register',code)=>send(p,'access',await sign(p,mode),code)}
  }
  const relog=async p=>{
    const {email:login,password}=p.credentials
    const response=await a.query('/api/leadgen/auth/login',{body:{login,password}})
    assert.equal(response.status,200)
    return {cookie:response.h['set-cookie'][0].split(';')[0]}
  }
  return {...lease,send,who,map,manage,rule,device,relog}
}
