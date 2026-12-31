// The HTTP shell pins these public assets whether or not a user is signed in.
// Stage the next stylesheet during password verification. Only activate it
// after reading a valid session. No credentials or tenant details go to CSS.
let pending:Promise<HTMLLinkElement>|undefined

export async function officeStyles(activate:boolean){
  const base=document.head.querySelector<HTMLLinkElement>('link[data-office-sheet]')
  if(!base)return
  const href=base.dataset.officeSheet??'',hash=base.dataset.officeHash??''
  if(!/^\/app\.css\?v=[\w-]{22}$/.test(href)||!/^sha384-[A-Za-z0-9+/]{64}$/.test(hash))throw new Error('Missing stylesheet digest')
  const sheet=await(pending??=new Promise<HTMLLinkElement>((resolve,reject)=>{
    const link=document.createElement('link')
    link.rel='stylesheet'
    link.href=href
    link.integrity=hash
    link.media='not all'
    const fail=()=>{
      window.clearTimeout(watch)
      link.onload=link.onerror=null
      link.remove()
      pending=undefined
      reject(new Error('Unable to verify workspace stylesheet'))
    }
    const watch=window.setTimeout(fail,15_000)
    link.onload=()=>{
      window.clearTimeout(watch)
      link.onload=link.onerror=null
      resolve(link)
    }
    link.onerror=fail
    document.head.appendChild(link)
  }))
  if(activate){
    sheet.media='all'
    base.remove()
  }
}
