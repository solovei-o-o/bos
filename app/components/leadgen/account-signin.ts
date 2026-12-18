// Suggest at most a single transcription error within the already filtered account directory.
// Never substitute the suggested username in an authentication request.
export function nearUsername(typed:string,login:string|null) {
  const a=typed.trim().toLowerCase()
  const b=login?.toLowerCase()
  if(!b||a===b||a.length<4||a.length>101||Math.abs(a.length-b.length)>1)return false
  let i=0
  while(i<a.length&&a[i]===b[i])i++
  if(a.length!==b.length) {
    const [long,short]=a.length>b.length?[a,b]:[b,a]
    return long.slice(i+1)===short.slice(i)
  }
  return a.slice(i+1)===b.slice(i+1)||
    (a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))
}
