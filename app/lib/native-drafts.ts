// A Work answer is always inert text. No URL, action to run, recipient,
// owner, project, money, date, or published state can cross this bridge.
const secret=/(?:\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{18,}|gh[pousr]_[A-Za-z0-9_]{16,}|xox[bpars]-[\w-]{15,}|AIza[\w-]{30,}|eyJ[A-Za-z0-9_-]{10,}\.[\w-]{10,}\.[\w-]{8,})|-----BEGIN [^-\n]{0,32}PRIVATE KEY-----|__Host-leadgen_session[\w-]*\s*=|\b(?:access[_-]?token|secret|password|api[_-]?key|refresh[_-]?token|authorization)["']?\s*[:=]\s*["']?\S{6,}|\bBearer\s+\S{9,})/i
export type DraftKind='plan'|'studio'|'mail'
export function readDraft(value:unknown,token:string,allowed:readonly string[]){
  if(!value||typeof value!=='object'||Array.isArray(value))return
  const data=value as Record<string,unknown>,{kind,title,body,slot}=data
  if(typeof title!=='string'||typeof body!=='string'||!token||slot!==token||
    Object.keys(data).some(k=>!['kind','title','body','slot'].includes(k)))return
  if(kind!=='plan'&&kind!=='studio'&&kind!=='mail'||!allowed.includes(kind))return
  if(title.length>160||body.length>(kind==='studio'?900:3000)||/[\r\n]/.test(title)||
     (kind==='studio'?(title!==''||!body.trim()):!title.trim()))return
  for(const part of [title,body]){
    if(/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(part)||secret.test(part))return
  }
  return {id:kind,title:title.trim(),body:body.trim()} as const
}
