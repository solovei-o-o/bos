import PostalMime from 'postal-mime'
import {Parser} from 'htmlparser2'
import {Buffer} from 'node:buffer'
import {createHmac} from 'node:crypto'
import {decrypt,encrypt} from '../affiliate/envelope.mjs'

export const maxMail=5*1024*1024
export const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
export const uid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x)
export function emailConfig(env){
  const c=JSON.parse(env.BOS_MAIL)
  if(![c.seal,c.privacy,c.office].every(hex)||new Set([c.seal,c.privacy,c.office]).size!==3||
     typeof c.origin!=='string'||!/^https:\/\/[a-z\d.-]+$/.test(c.origin)||!validDomain(c.domain)||
     !new URL(c.origin).hostname.endsWith('.'+c.domain)&&new URL(c.origin).hostname!==c.domain)throw Error('Mail service not configured')
  return c
}
const validDomain=s=>typeof s==='string'&&s.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)
export const local=s=>typeof s==='string'&&s.length<=64&&/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(s)
export function address(s){
  if(typeof s!=='string'||s.length>254||/[\s\p{Cc}]/u.test(s))return ''
  const [user,host,...extra]=s.split('@')
  return !extra.length&&user&&user.length<=64&&/^[a-zA-Z0-9!#$%&'*+/=?^_{}|~-]+(?:\.[a-zA-Z0-9!#$%&'*+/=?^_{}|~-]+)*$/.test(user)&&
    validDomain(host?.toLowerCase())?user+'@'+host.toLowerCase():''
}
export function localAddress(c,s){
  if(typeof s!=='string'||!s.toLowerCase().endsWith('@'+c.domain))return ''
  const alias=s.slice(0,-c.domain.length-1).toLowerCase()
  return local(alias)?alias+'@'+c.domain:''
}
const line=s=>typeof s==='string'?s.normalize('NFC').replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu,' ').trim().slice(0,320):''
export const mid=s=>typeof s==='string'&&/^<[^<>\s\p{Cc}]{1,253}>$/u.test(s)?s:''
const prefix=c=>['mailbox-v1',c.office,c.domain,''].join('/')
export const tag=(c,use,value)=>createHmac('sha256',Buffer.from(c.privacy,'hex')).update(prefix(c)+use+'/').update(value).digest('hex')
export const seal=(c,id,value)=>encrypt(c.seal,prefix(c)+id,JSON.stringify(value))
export const open=(c,id,value)=>JSON.parse(decrypt(c.seal,prefix(c)+id,value))
// Never render untrusted HTML, load images or contact tracking pixels.
// Preserve the actual target of a link in plain text for human review.
export function plainText(html){
  if(typeof html!=='string')return ''
  const chunks=[]
  let skip=0,link=''
  const ignored=new Set(['head','script','style','template','svg','object','iframe','noscript'])
  const block=new Set(['li','br','p','h1','h2','h3','h4','td','tr','div','hr','article','section','pre'])
  const reader=new Parser({
    onopentag(name,attrs){
      if(ignored.has(name))skip++
      if(skip)return
      if(block.has(name))chunks.push('\n')
      if(name==='a'&&typeof attrs.href==='string'&&attrs.href.length<=2048){
        try{
          const dest=new URL(attrs.href)
          if(dest.protocol==='https:'&&!dest.username&&!dest.password)link=dest.href
        }catch{}
      }
    },
    ontext(str){if(!skip)chunks.push(str)},
    onclosetag(name){
      if(ignored.has(name))skip=Math.max(0,skip-1)
      if(!skip&&name==='a'&&link){chunks.push(' ('+link+')');link=''}
    }
  },{decodeEntities:true})
  reader.end(html)
  return chunks.join('').replace(/\n{3,}/g,'\n\n')
}
export async function parseInbound(c,to,from,raw){
  if(!localAddress(c,to)||raw.byteLength>maxMail||!raw.byteLength)throw Error('Invalid envelope')
  const mail=await PostalMime.parse(raw,{attachmentEncoding:'base64',rfc822Attachments:true,maxNestingDepth:12,
    maxRfc822NestingDepth:2,maxHeadersSize:96*1024,maxPartCount:128})
  const sender=address(mail.from?.address)||address(from)
  const reply=address(mail.replyTo?.[0]?.address)||sender
  const files=(mail.attachments||[]).map((a,i)=>({
    name:line(a.filename).replace(/[/\\:]/g,'_').slice(0,135)||'file-'+(i+1),
    size:Buffer.byteLength(a.content,'base64'),data:a.content
  }))
  const text=(mail.text?.trim()?mail.text:plainText(mail.html)).replace(/[\u0000\u202A-\u202E\u2066-\u2069]/g,'').trim()
  const messageId=mid(mail.messageId)
  const meta={from:sender,to,reply,subject:line(mail.subject),messageId,name:line(mail.from?.name)}
  const fingerprint=tag(c,'incoming',JSON.stringify([meta,text,files]))
  return {meta,text,files,fingerprint}
}
export const brief=text=>text.slice(0,170).replace(/\s+/g,' ')
