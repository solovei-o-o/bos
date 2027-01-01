import {assert,id} from './fixture.mjs'
export async function transition(a,person,month,action,status=200){
  const headers={cookie:person.cookie},url='/api/team/ap-period'
  const response=await a.query(url+'?month='+month,{headers})
  assert.equal(response.status,200,response.data?.code)
  const {revision,hash}=response.data
  if(!action)return response.data
  const p=await a.query(url,{headers,body:{month,revision,hash,nonce:id(),action,reason:'Close check · TEST'}})
  assert.equal(p.status,status,[p.status,p.data?.code,action].join(' '))
  return p.data
}
