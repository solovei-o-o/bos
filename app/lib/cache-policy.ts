// No search terms, mail, call credentials, finance, files, provider tokens,
// write methods or permission checks may be attached to the response cache.
const routes=new Set(['desk','spaces','messenger','messages','folders','work-views','work-items','portrait','timeline','league','review-roster','calendar','guide'])
export const validator=/^"bc1-[a-f0-9]{96}"$/u
export const firstLoad='"bc1"'
export const allowCache=(path:string)=>{
  const [route,args='']=path.split('?',2)
  return route.startsWith('/api/team/')&&routes.has(route.slice(10))&&path.length<=512&&
    !Array.from(new URLSearchParams(args).keys()).some(k=>/search|query|token|key|filter|^q$/iu.test(k))
}
export const entryLimit=320*1024
