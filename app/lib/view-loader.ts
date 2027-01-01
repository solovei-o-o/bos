// Static imports and public styles only. An unsuccessful read can be
// retried without executing sign-in, a form submit or any application action.
function tick(delay:number){
  return new Promise<void>(resolve=>{
    function ready(){
      window.removeEventListener('online',ready)
      window.clearTimeout(id)
      resolve()
    }
    const id=window.setTimeout(ready,delay)
    window.addEventListener('online',ready)
  })
}
export async function readChunk<T>(read:()=>Promise<T>){
  for(const ms of [220,800,0]){
    if(!navigator.onLine)await tick(15000)
    if(!navigator.onLine)break
    try{return await read()}
    catch(e){
      if(!(e instanceof TypeError&&/fetch|import|module|network|load/i.test(e.message)||
        e instanceof Error&&e.message==='Unable to verify workspace stylesheet'))throw e
      if(ms)await tick(ms)
    }
  }
  return null
}
