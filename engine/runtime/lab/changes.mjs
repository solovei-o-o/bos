// Shared by the native repository reviewer and the server. Proposed code is
// always parsed as text and never executed or imported.
import {createHash} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {containsCredential} from '../core.mjs'
import {readSyntax,cssSyntax} from './syntax.mjs'
import {advance} from './news.mjs'

export const ensure=(v,why='source')=>{if(!v)throw Error(why)}
export const hash=value=>createHash('sha256').update(value).digest('hex')
export const safeId=s=>/^[0-9a-f]{40}(?:[a-f0-9]{24})?$/.test(s)
export const safeText=text=>typeof text==='string'&&!/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/u.test(text)&&!containsCredential(text)
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const syntax=(path,text)=>{
  if(path.endsWith('.md'))return 'text'
  if(path.endsWith('.css')){cssSyntax(text);return 'css'}
  readSyntax(text,{sourceType:'module',plugins:[...path.endsWith('.mjs')?[]:['typescript'],...path.endsWith('tsx')?['jsx']:[]]})
  return 'module'
}
export function review(snapshot,answer){
  ensure(snapshot.id!=='provider'&&shape(answer,['summary','edits'])&&Array.isArray(answer.edits)&&
    answer.edits.length>0&&answer.edits.length<=6&&safeText(answer.summary)&&answer.summary.trim()&&answer.summary.length<=400,'proposal')
  const edits=answer.edits.map(item=>{
    ensure(shape(item,['before','after'])&&safeText(item.before)&&safeText(item.after)&&item.before.trim()&&
      item.before!==item.after&&item.before.length<=2500&&item.after.length<=3500,'proposal')
    const index=snapshot.text.indexOf(item.before)
    ensure(index>=0&&index===snapshot.text.lastIndexOf(item.before),'ambiguous')
    return {...item,index}
  }).sort((a,b)=>a.index-b.index)
  let text='',cursor=0
  for(const {before,after,index} of edits){
    ensure(index>=cursor,'ambiguous')
    text+=snapshot.text.slice(cursor,index)+after
    cursor=index+before.length
  }
  text+=snapshot.text.slice(cursor)
  return checked(snapshot,answer.summary,edits,text)
}
export function revision(snapshot,news){
  ensure(snapshot.id==='provider')
  const text=advance(snapshot.text,news)
  return checked(snapshot,'Codex '+news.release,[{before:snapshot.text,after:text,index:0}],text)
}
function checked(snapshot,summary,edits,text){
  ensure(text!==snapshot.text&&text.trim()&&safeText(text)&&Buffer.byteLength(text)<=32000,'proposal')
  let parser
  try{parser=syntax(snapshot.path,text)}catch{throw Error('syntax')}
  // A clean parse is only a first gate. No proposed module is run or imported.
  const preview={summary,parser,edits:edits.map(({index,before,after})=>({line:snapshot.text.slice(0,index).split('\n').length,before,after}))}
  return {snapshot,text,receipt:hash(JSON.stringify([snapshot.receipt,text,preview])),preview}
}
