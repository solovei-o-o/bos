import {fingerprint,termWeight,weight,type Query,type Fingerprint} from '../../../../lib/discovery.ts'
import type {Brief} from '../cloud'
import {permit,threadOf,type Subject} from '../orbit/conversations.ts'
import {wantsCount} from './indices.ts'

type Kind='answer'|'prompt'
export type TextRange={source:Kind;from:number;to:number}
export type Passage={source:Kind;before:string;word:string;after:string}
type Found={label:string;room:Subject;thread?:string;at:number;anchor:number;score:number;range?:TextRange;snippet?:Passage}
type Around={room?:Subject;thread?:string}
const reply=/^(?:(?:what did )?(?:dot|the assistant|the agent) (?:say|write|respond)|що (?:сказав|написав) (?:дот|dot|асистент|агент)|что (?:сказал|написал) (?:дот|dot|ассистент|агент)|מה ענה (?:דוט|dot|הסוכן))(?: |$)/u
const mine=/(?:^| )(?:я (?:питав|питала|запитував|запитувала|просив|просила|спрашивал|спрашивала|просил|просила)|i (?:ask|asked|wrote|write)|my (?:question|prompt)|моє (?:питання|запитання)|мой вопрос|мое сообщение|מה שאלתי|השאלה שלי)(?: |$)/u
const part=/^(?:say|respond|write|wrote|i|ask|asked|question|prompt|питав|питала|запитував|запитувала|просив|просила|питання|запитання|вопрос|спрашивал|спрашивала|просил|просила|написав|написал|сказав|сказал|מה|ענה|דוט|הסוכן|שאלתי|השאלה|שלי)$/u
export function speaking(q:Query):Kind|undefined{
  if(wantsCount(q)||q.has('dashboard','mcp','hour','minute'))return
  if(mine.test(q.input))return 'prompt'
  if(reply.test(q.input)||q.has('answered')&&
    (q.has('thread','last','context','dot','agent')||q.terms.length>1))return 'answer'
}

// Weak keys have the same lifetime as rows already read by this seat.
type Index={text:string;answer:string;section:string;prompt:Fingerprint;details:Fingerprint;tags:Fingerprint}
const index=new WeakMap<Brief,Index>()
function condensed(text:string){
  const words=fingerprint(text,16384)
  words.words=Array.from(new Set(words.words))
  return words
}
function catalog(item:Brief,text:string,answer:string,section:string){
  const hit=index.get(item)
  if(hit&&hit.text===text&&hit.answer===answer&&hit.section===section)return hit
  const prompt=condensed(text),details=condensed(answer),zone=fingerprint(section)
  const tags={text:section,concepts:new Set([...zone.concepts,...details.concepts]),words:[...zone.words,...details.words]}
  const record={text,answer,section,prompt,details,tags}
  index.set(item,record)
  return record
}

// Search inside the same permission-filtered replies already present in this
// tab. Only an opaque sequence and numeric offsets follow a selected link.
// Keep literal user content as plain text in React even when it resembles HTML.
function passage(text:string,source:Kind,terms:string[],input:string){
  let from=0,to=0,best=0
  // Look for literal user words first. Only try inflections, layout and
  // neighbouring spellings on distinct tokens if that lookup misses.
  const raw=new Set(input.split(' '))
  const seen=new Set<string>()
  for(const token of text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}\p{N}]+)*/gu)){
    if(!terms.length)break
    const word=token[0].toLowerCase()
    if(seen.has(word))continue
    seen.add(word)
    const f=fingerprint(word)
    let score=0
    for(const term of terms)score=Math.max(score,termWeight(f,term))
    if(score>0&&raw.has(f.text))score+=5
    if(score>best){
      best=score;from=token.index;to=from+token[0].length
      if(best===35)break
    }
  }
  const start=Math.max(0,from-38)
  const end=Math.min(text.length,from+114)
  const excerpt=(a:number,b:number)=>text.slice(a,b).replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g,'').replace(/\s+/gu,' ')
  const snippet={source,before:(start?'…':'')+excerpt(start,from),word:excerpt(from,Math.min(to,end)),after:excerpt(to,end)+(end<text.length?'…':'')}
  return {range:{source,from,to},snippet}
}

export function threadMatches(q:Query,items:Brief[],role:string,around:Around,label:(id:Subject)=>string){
  const typed=speaking(q)
  const plain=!q.input,onlyHere=q.has('context')&&!!around.room
  const terms=q.terms.filter(t=>!['context','thread','last'].includes(t)&&
    !(typed&&(['self','answered','dot','agent'].includes(t)||part.test(t))))
  const seen=new Set<string>()
  const rows:Found[]=[]
  for(const item of items){
    if(typeof item.text!=='string')continue
    const {room,thread,text}=threadOf(item)
    if(!permit(room,role))continue
    const match=room===around.room&&(thread??'')===(around.thread??'')
    if(onlyHere&&(!match&&(typed||q.has('thread')||around.thread)||room!==around.room))continue
    const unique=room+'/'+(thread??'')
    const answer=item.status==='answered'&&typeof item.answer==='string'?item.answer:''
    if(typed==='answer'&&(!answer||q.has('dot','agent')&&item.via==='manual'))continue
    if(!typed&&(plain||!terms.length)&&seen.has(unique))continue
    const title=text.trim().split('\n',1)[0].slice(0,142)
    if(!title)continue
    const doc=terms.length?catalog(item,text,answer,room+' '+label(room)):undefined
    const score=plain?9:!doc?typed||q.has('thread','last','context')?36:0:
      weight(q,doc.prompt,typed==='prompt'?undefined:doc.tags,terms)
    if(!score)continue
    seen.add(unique)
    const source=typed||(answer&&doc&&terms.some(t=>!termWeight(doc.prompt,t)&&termWeight(doc.details,t))?'answer':'prompt')
    const value=source==='answer'?answer:text
    const show=!!typed||!!doc&&(source==='answer'||text.length>title.length)
    const near=room===around.room
    // Materialize the excerpt only for a visible result or an actual jump.
    let hit:ReturnType<typeof passage>|undefined
    const extract=()=>show&&value?(hit??=passage(value,source,terms,q.input)):undefined
    rows.push({label:title,room,thread,at:source==='answer'&&item.answered||item.at,anchor:item.seq,
      score:score+(near?9:0)+(thread&&match?10:0)+(q.has('thread')?35:0)+(typed?150:0),
      get snippet(){return extract()?.snippet},get range(){return extract()?.range}})
    if(plain&&rows.length===3)break
  }
  if(typed&&q.has('last'))return rows.sort((a,b)=>b.at-a.at||b.anchor-a.anchor).slice(0,1)
  return rows
}
