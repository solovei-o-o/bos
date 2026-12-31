// One editor, one outstanding command. Never keep financial payloads outside
// the mounted form. A lost response is retried only by an explicit user action.
export function createSubmission(post:<T>(path:string,body:unknown)=>Promise<T>,receipt:'requestId'|'op'='requestId'){
  let retry:{key:string;id:string}|undefined
  let active=false
  return {
    get pending(){return active},
    async submit<T=unknown>(path:string,fields:Record<string,unknown>):Promise<T>{
      if(active)throw Error('submission_pending')
      active=true
      try{
        const key=JSON.stringify([path,fields])
        if(retry?.key!==key)retry={key,id:crypto.randomUUID()}
        const result=await post<T>(path,{...fields,[receipt]:retry.id})
        retry=undefined
        return result
      }finally{active=false}
    }
  }
}
