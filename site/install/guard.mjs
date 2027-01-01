// An account-scoped, serial reservation. This component never receives a
// provider token, server password, IP, email, company name or model input.
export async function reserve(store,challenge,action,now=Date.now()){
  const last=await store.get('latest')
  if(action==='release'){
    if(last?.challenge===challenge){
      await store.delete('latest')
      await store.delete(challenge)
    }
    return 'released'
  }
  const record=await store.get(challenge)
  if(record==='closed')return 'closed'
  if(record)return 'same'
  if(action==='check')return 'absent'
  // Only an order that has never been sent can be replaced. If its old
  // request arrives later, even after the next checkout, it cannot bill.
  if(action==='retire'){
    await store.put({[challenge]:'closed'})
    return 'closed'
  }
  if(action!=='hold')throw Error('Unknown reservation operation')
  if(last&&now-last.at<3600000)return 'busy'
  await store.put({latest:{challenge,at:now},[challenge]:true})
  return 'held'
}
