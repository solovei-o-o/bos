import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,Copy,Sparkles} from 'lucide-react'
import {Icon,ModuleIcon,useHub} from './shared'
import type {Step} from '../../../lib/agents/catalog'

// Only presentation. Remote or local answers stay text nodes. No HTML, image,
// link, command or other interactive content is interpreted by the client.
type Piece={text:string;style?:'strong'|'code'}
type Line={kind:'item'|'label'|'text'|'literal';parts:Piece[];space:boolean}
function inline(text:string){
  const parts:Piece[]=[]
  let start=0
  for(const token of text.matchAll(/\*\*([^*\n]{1,2048})\*\*|`([^`\n]{1,1024})`/gu)){
    if(token.index>start)parts.push({text:text.slice(start,token.index)})
    parts.push({style:token[1]?'strong':'code',text:token[1]??token[2]})
    start=token.index+token[0].length
  }
  if(start<text.length)parts.push({text:text.slice(start)})
  return parts
}
function lines(value:string):Line[]{
  let literal=false,space=false
  const result:Line[]=[]
  for(const line of value.split(/\r?\n/)){
    if(/^\s*```[\w+.-]*\s*$/u.test(line)){literal=!literal;continue}
    if(!line.trim()){space=true;continue}
    const prefix=literal?undefined:/^\s*(#{1,6}|[-*+•])\s+(?=\S)/u.exec(line)
    const kind=literal?'literal':!prefix?'text':prefix[1].startsWith('#')?'label':'item'
    const content=line.slice(prefix?.[0].length??0)
    result.push({kind,parts:literal?[{text:content}]:inline(content),space:space&&!!result.length})
    space=false
  }
  return result.length?result:[{kind:'text',parts:[{text:value}],space:false}]
}
function simple(list:Line[]){
  return list.map(row=>(row.space?'\n':'')+(row.kind==='item'?'• ':'')+row.parts.map(p=>p.text).join('')).join('\n')
}
export function useCopy(){
  const {t}=useHub()
  const ref=useRef<HTMLDivElement>(null)
  const [notice,set]=useState<'copied'|'manual'>()
  useEffect(()=>{
    if(!notice)return
    const handle=setTimeout(()=>set(undefined),3000)
    return ()=>clearTimeout(handle)
  },[notice])
  async function copy(content:string){
    try{
      await navigator.clipboard.writeText(content)
      set('copied')
    }catch{
      if(!ref.current)return
      const range=document.createRange(),selection=window.getSelection()
      range.selectNodeContents(ref.current)
      selection?.removeAllRanges()
      selection?.addRange(range)
      set('manual')
    }
  }
  const status=notice&&<small role="status">{notice==='copied'?
    t('Скопійовано','Скопировано','Copied','הועתק'):
    t('Скопіюйте виділений текст','Скопируйте выделенный текст','Copy the selected text','העתיקו את הטקסט המסומן')}</small>
  return {ref,status,copy,icon:notice==='copied'?<Check size={15}/>:<Copy size={15}/>}
}
export function Answer({step,summary=false}:{step:Step;summary?:boolean}){
  const {t}=useHub()
  const {ref,status,copy,icon}=useCopy()
  const list=useMemo(()=>lines(step.message),[step.message])
  const label=<small className="ah-advice"><Sparkles size={14}/>{t('Висновок ШІ','Мнение ИИ','AI interpretation','פרשנות של AI')}</small>
  const body=<div ref={ref} className="ah-message ah-model-text" tabIndex={0} dir="auto">
    {list.map((line,i)=><div key={i} data-row={line.kind} data-break={line.space||undefined}>
      {line.kind==='item'&&<span aria-hidden="true">• </span>}
      <span>{line.parts.map((p,j)=>p.style==='strong'?<strong key={j}>{p.text}</strong>:
        p.style==='code'?<code key={j} dir="auto">{p.text}</code>:p.text)}</span>
    </div>)}
  </div>
  if(!summary)return <>{label}{body}</>
  const title=t('Копіювати відповідь','Копировать ответ','Copy answer','העתקת תשובה')
  return <section className="ah-answer" data-agent-answer aria-live="polite">
    <div className="ep-row"><ModuleIcon area={step.module}/><strong dir="auto">{step.name}</strong>{label}
      <small dir="ltr">{step.model}</small>
      <Icon title={title} quiet data-agent-copy onClick={()=>copy(simple(list))}>{icon}</Icon>
    </div>
    {status}
    {body}
  </section>
}
