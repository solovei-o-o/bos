import type {CSSProperties} from 'react'
import {BellDot,GitBranch,Link2,UserRound,UsersRound,Wallet} from 'lucide-react'
import type {words} from '../../../lib/journey'
import type {Snapshot,Relation,Channel} from './cloud'

export type LinkKind=Relation|'unread'
export type Filter=LinkKind|keyof NonNullable<Snapshot['plan']['work']>|Channel|'review'|'answered'|'applied'|'principle'|'process'
export function names(w:ReturnType<typeof words>){
  return {
    meta:'Meta',google:'Google',tiktok:'TikTok',chatgpt:'ChatGPT',
    planned:w('У плані','В плане','Planned','מתוכנן'),
    active:w('У роботі','В работе','In progress','בתהליך'),
    blocked:w('Перешкоди','Блокеры','Blocked','חסום'),
    principle:w('Принципи','Принципы','Principles','עקרונות'),
    process:w('Процеси','Процессы','Processes','נהלים'),
    review:w('Перевірити','Проверить','Review','לבדיקה'),
    answered:w('Відповіді','Ответы','Answered','נענו'),
    applied:w('Застосовано','Применено','Applied','יושמו'),
    mine:w('Мої завдання','Мои задачи','My tasks','המשימות שלי'),
    assigned:w('Завдання колег','Задачи коллег','Team tasks','משימות הצוות'),
    blocks:w('Залежності','Зависимости','Dependencies','תלויות'),
    parent:w('Підзавдання','Подзадачи','Subtasks','משימות משנה'),
    requested:w('Мої запити','Мои заявки','My requests','הבקשות שלי'),
    submitted:w('Запити команди','Запросы команды','Team requests','בקשות צוות'),
    unread:w('Непрочитані','Непрочитанные','Unread','לא נקראו')
  }
}
const types={
  mine:[UserRound,'#ffc091'],assigned:[UsersRound,'#8ad6ff'],
  blocks:[Link2,'#ffb18e'],parent:[GitBranch,'#c7abff'],
  requested:[Wallet,'#f3acff'],submitted:[Wallet,'#ebabfc'],unread:[BellDot,'#7ff2dc']
} as const
export type Link={key:LinkKind;from:number;to:number;count:number;open:number;title:string}
export function links(s:Snapshot|undefined,finance:number,w:ReturnType<typeof words>,plan=1,team=2){
  const labels=names(w)
  const data=s?.plan.relations
  const lines:Link[]=[]
  function add(key:LinkKind,from:number,to:number,n:number,open=to){
    if(n>0&&Number.isSafeInteger(n)&&from>=0&&to>=0)lines.push({key,from,to,open,count:n,title:labels[key]})
  }
  if(data){
    add('mine',0,plan,data.mine)
    add('assigned',team,plan,data.assigned)
    add('blocks',plan,plan,data.blocks)
    add('parent',plan,plan,data.parent)
    add('requested',0,finance,data.requested)
    add('submitted',team,finance,data.submitted)
  }
  if(s)add('unread',team,0,s.floor.peers.reduce((n,p)=>n+p.unread,0),team)
  return lines
}

// No default routes. A lane is one granted relation or a labelled bundle.
// Long lists are opened at the destination, never materialized behind the map.
export function Relations({edges,open}:{edges:Link[];open:(edge:Link)=>void}){
  const total=edges.reduce((sum,e)=>sum+e.count,0)
  return <div className="cw-network" data-relations={total}>
    <svg aria-hidden="true" focusable="false">{edges.map(({key,count,from,to})=>{
      const lanes=total>10||count>3?1:count
      return <g key={key} data-wire={key} data-from={from} data-to={to} data-count={count}
        style={{'--wire':types[key][1],'--weight':count===lanes?'1.8px':'3.5px'} as CSSProperties}>
        {Array.from({length:lanes},(_,i)=><path key={i}/>)}
        <circle r="3.3"/><circle r="5.2" strokeWidth="2"/>
      </g>
    })}</svg>
    <div className="cw-tags">{edges.map(edge=>{
      const {key,title,count}=edge
      const [Icon,color]=types[key]
      const text=title+' · '+count
      const light=(show:boolean)=>(el:HTMLButtonElement)=>el.closest('.cw-network')?.querySelector('[data-wire="'+key+'"]')?.toggleAttribute('data-highlight',show)
      return <button key={key} type="button" title={text} aria-label={text} data-bundle={key} aria-haspopup="dialog"
        onFocus={e=>light(true)(e.currentTarget)} onBlur={e=>light(false)(e.currentTarget)}
        onPointerEnter={e=>light(true)(e.currentTarget)} onPointerLeave={e=>light(false)(e.currentTarget)}
        style={{'--wire':color} as CSSProperties} onClick={()=>open(edge)}>
        <Icon/><span>{title}</span><b>{count}</b>
      </button>
    })}</div>
  </div>
}
