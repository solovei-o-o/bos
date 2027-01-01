import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type CSSProperties} from 'react'
import {ArrowDownRight,ArrowUpRight,Box,Check,ChevronRight,CircleStop,CornerDownRight,GitBranch,Hand,Layers3,Maximize2,Minus,Plus,Scan,ShieldCheck,UsersRound,Wallet} from 'lucide-react'
import {handles,isChoice,type Trace} from '../../../lib/enterprise/graph'
import {dutiesFor} from './labels'
import {edges,height,isRole,nodes,rule,width,type Block,type Edge,type Link} from './drawing'
import {numeric,type Diagram} from './model'
import {Icon,useApp} from './shared'
type Point={x:number;y:number}
type Position=Point&{scale:number}
type Drag={at:Point;view:Position;node?:Block;offset:Point;pointer:number;moved:boolean}
const icons={task:Box,approval:ShieldCheck,role:UsersRound,finance:Wallet,stage:Layers3,stop:CircleStop,branch:GitBranch}
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))
const pos=(n:number)=>clamp(Math.round(n),0,32000)
export function wire(a:Point,b:Point,edge:Edge){
  const dx=b.x-a.x,dy=b.y-a.y
  const alternate=edge.port==='otherwise'||edge.port==='inherits'
  const vertical=Math.abs(dy)>height+8&&(Math.abs(dx)<width*.8||edge.port==='parent')
  const offset=alternate?19:0
  if(vertical){
    const from=a.y+(dy>0?height:0),to=b.y+(dy>0?-7:height+7)
    const x1=a.x+width/2+offset,x2=b.x+width/2+offset,y=(from+to)/2
    return `M${x1},${from} C${x1},${y} ${x2},${y} ${x2},${to}`
  }
  const left=dx<0,sign=left?-1:1
  const from=a.x+(left?0:width),to=b.x+(left?width+7:-7),y1=a.y+height/2+offset,y2=b.y+height/2+offset
  if(Math.abs(dx)>width*2.35&&Math.abs(dy)<height){
    const foot=Math.max(a.y,b.y)+height+32+offset
    return `M${a.x+width*.5},${a.y+height} Q${a.x+width*.5},${foot} ${a.x+width*.5+25*sign},${foot} H${b.x+width*.5-25*sign} Q${b.x+width*.5},${foot} ${b.x+width*.5},${b.y+height+6}`
  }
  const d=sign*clamp(Math.abs(to-from)/2,36,140)
  return `M${from},${y1} C${from+d},${y1} ${to-d},${y2} ${to},${y2}`
}
const at=(e:PointerEvent<HTMLDivElement>)=>({x:e.clientX,y:e.clientY})
export function Stage({body,readOnly,selected,select,move,port,arm,errors,trace=[],cursor,fit,fullscreen,toggleFull}:{
  body:Diagram;readOnly:boolean;selected:string;select:(id:string)=>void;move:(id:string,pos:Point)=>void;
  port:Link|null;arm:(link:Link|null)=>void;errors:string[];trace?:Trace[];cursor?:string;fit:number;fullscreen:boolean;toggleFull:()=>void
}){
  const {t,locale,home}=useApp()
  const ref=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null),skip=useRef(false)
  const [size,resize]=useState({w:0,h:0}),[custom,apply]=useState<Position|null>(null)
  const [ghost,lift]=useState<{id:string;pos:Point}|null>(null)
  const uid=useId().replaceAll(':','')
  const all=nodes(body),lines=useMemo(()=>edges(body),[body]),map=new Map(all.map(n=>[n.id,n]))
  const minX=Math.min(...all.map(n=>n.x),32000),minY=Math.min(...all.map(n=>n.y),32000)
  const w=Math.max(0,...all.map(n=>n.x))-minX+width,h=Math.max(0,...all.map(n=>n.y))-minY+height
  const scale=clamp(Math.min((size.w-68)/w,(size.h-135)/h),.15,1.12)
  const view=custom??{x:(size.w-w*scale)/2-minX*scale,y:((size.h-14)-h*scale)/2-minY*scale,scale}
  const actions=dutiesFor(t)
  const bounds=(node:Block)=>ghost?.id===node.id?ghost.pos:node
  useLayoutEffect(()=>{
    const el=ref.current!
    const measure=()=>resize({w:el.clientWidth,h:el.clientHeight})
    const observer=new ResizeObserver(measure)
    observer.observe(el);measure()
    return ()=>observer.disconnect()
  },[])
  useLayoutEffect(()=>{apply(null)},[fit,fullscreen])
  function zoom(ratio:number){
    const scale=clamp(view.scale*ratio,.12,2.4)
    apply({scale,x:size.w/2-(size.w/2-view.x)*scale/view.scale,y:size.h/2-(size.h/2-view.y)*scale/view.scale})
  }
  function focus(id:string){
    const n=map.get(id)
    if(!n)return
    const scale=clamp(view.scale,.95,1.4)
    apply({scale,x:size.w/2-(n.x+width/2)*scale,y:size.h/2-(n.y+height/2)*scale})
  }
  useEffect(()=>{
    const match=map.get(cursor||'')
    if(!match||!size.w)return
    if(match.x*view.scale+view.x<0||match.y*view.scale+view.y<0||
       (match.x+width)*view.scale+view.x>size.w||(match.y+height)*view.scale+view.y>size.h-40)focus(match.id)
  },[cursor])
  function start(e:PointerEvent<HTMLDivElement>){
    const target=e.target as Element
    if(e.button!==0||!e.isPrimary||target.closest('.ep-zoom,.ep-plug,.ep-canvas-menu'))return
    const id=target.closest<HTMLElement>('[data-block]')?.dataset.block
    skip.current=false
    if(id&&(readOnly||port))return
    drag.current={at:at(e),offset:{x:0,y:0},view,node:id?map.get(id):undefined,pointer:e.pointerId,moved:false}
  }
  function update(e:PointerEvent<HTMLDivElement>){
    const current=drag.current
    if(!current||current.pointer!==e.pointerId)return
    const dx=e.clientX-current.at.x,dy=e.clientY-current.at.y
    if(!current.moved&&Math.hypot(dx,dy)<5)return
    if(!current.moved){e.currentTarget.setPointerCapture(e.pointerId);apply(current.view)}
    current.moved=true
    const {view:v,node}=current
    if(!node){apply({...v,x:v.x+dx,y:v.y+dy});return}
    const p={x:pos(node.x+dx/v.scale),y:pos(node.y+dy/v.scale)}
    current.offset=p
    lift({id:node.id,pos:p})
  }
  function finish(e:PointerEvent<HTMLDivElement>){
    const current=drag.current
    if(!current||e.pointerId!==current.pointer)return
    drag.current=null;lift(null)
    skip.current=current.moved
    if(e.type==='pointerup'&&current.moved&&current.node)move(current.node.id,current.offset)
    if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const right=locale==='he'
  const marker=(key:string,c:string)=><marker id={uid+key} viewBox="0 0 8 8" refX="7" refY="4" markerWidth={6} markerHeight={6} orient="auto-start-reverse"><path fill={c} d="M0,0 L8,4 L0,8 L2,4 Z"/></marker>
  const hasBranches=lines.some(l=>l.port==='otherwise'||l.port==='inherits')
  const org=body.cycle==='organization'
  return <div dir="ltr" ref={ref} className="ep-canvas" style={{'--grid':Math.max(10,22*view.scale)+'px','--gx':view.x+'px','--gy':view.y+'px'} as CSSProperties}
    onPointerDown={start} onPointerMove={update} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    onClick={e=>{if(e.target===e.currentTarget&&!skip.current)arm(null)}}
    onKeyDown={e=>{if(e.key==='Escape'){if(port)arm(null);else if(fullscreen)toggleFull()}}}>
    {size.w>0&&<div className="ep-world" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.scale})`}}>
      <svg width={1} height={1} aria-hidden="true" className="ep-lines">
        <defs>{marker('pass','var(--ep-wire)')}{marker('branch','var(--ep-amber)')}{marker('lit','var(--ep-teal)')}</defs>
        {lines.map(l=>{
          const a=map.get(l.from),b=map.get(l.to)
          if(!a||!b)return null
          const alt=l.port==='otherwise'||l.port==='inherits'
          const index=trace.findIndex(s=>s.step===l.from)
          const hit=index>=0&&trace[index+1]?.step===l.to
          return <path key={l.from+'/'+l.port+'/'+l.to} d={wire(bounds(a),bounds(b),l)} data-alt={alt} data-active={hit}
            markerEnd={`url(#${uid}${hit?'lit':alt?'branch':'pass'})`}/>
        })}
      </svg>
      {all.map((n,i)=>{
        const kind=rule(n),IconMark=icons[kind],linked=lines.some(l=>l.from===n.id||l.to===n.id)
        const actor=isRole(n)?t('Учасників','Участников','People','משתמשים')+' · '+n.members.length:
          home.roles.find(r=>r.id===n.role)?.title??actions[handles[n.op]]
        const result=trace.find(r=>r.step===n.id),isStart=!org&&body.start===n.id
        const ready=!!result&&result.path!=='conflict',bad=errors.includes(n.id)
        const {x,y}=bounds(n)
        const tip=t('З’єднати','Соединить','Connect','חיבור')
        return <div key={n.id} data-block={n.id} data-kind={kind} data-active={selected===n.id} data-bad={bad} data-lit={ready}
          data-loose={!linked&&all.length>1} data-here={n.id===cursor} data-drag={ghost?.id===n.id}
          className="ep-block" style={{left:x,top:y,width,height}}>
          <button type="button" className="ep-block-face" aria-pressed={selected===n.id} dir={right?'rtl':'ltr'}
            onClick={()=>{if(!skip.current)select(n.id)}} onDoubleClick={()=>focus(n.id)}
            onKeyDown={e=>{
              if(e.key==='Escape'){arm(null);return}
              if(e.key==='Enter'||e.key===' '){skip.current=false;return}
              if(readOnly||!e.key.startsWith('Arrow'))return
              const d=e.shiftKey?32:8
              e.preventDefault();e.stopPropagation()
              move(n.id,{x:pos(n.x+(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0)),y:pos(n.y+(e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0))})
            }}>
            <span className="ep-node-top"><i><IconMark size={17}/></i>
              <span>{actor}</span>{ready?<Check size={16}/>:<bdi>{isStart?'▶ ':''}{String(i+1).padStart(2,'0')}</bdi>}</span>
            <strong dir="auto">{n.title||'…'}</strong>
            <span className="ep-node-hint">{result&&!org?<><bdi>{numeric(result.before,locale)} → {numeric(result.after,locale)}</bdi>
              <bdi>{result.minutes} {t('хв','мин','min','דק׳')}</bdi></>:isRole(n)?
              <>{t('Прав','Прав','Grants','הרשאות')} {n.grants.length}{n.inherits&&<CornerDownRight size={13}/>}</>:
              <><span>{n.minutes} {t('хв','мин','min','דק׳')}</span><span>{n.op==='stage'?n.rate/100+'%':
                n.op==='branch'?t('Умова','Условие','Condition','תנאי'):n.note?'▤':''}</span></>}
            </span>
          </button>
          {!readOnly&&<>{(isRole(n)||n.op!=='stop')&&<button type="button" className="ep-plug" title={tip}
            aria-label={tip+' · '+n.title} aria-pressed={port?.id===n.id&&['next','parent'].includes(port.port)}
            onClick={()=>arm({id:n.id,port:isRole(n)?'parent':'next'})}><ChevronRight size={13}/></button>}
          {(isRole(n)||isChoice(n.op))&&<button type="button" className="ep-plug alt" title={tip+' · 2'}
            aria-label={tip+' · 2 · '+n.title} aria-pressed={port?.id===n.id&&['otherwise','inherits'].includes(port.port)}
            onClick={()=>arm({id:n.id,port:isRole(n)?'inherits':'otherwise'})}><ArrowDownRight size={13}/></button>}</>}
        </div>
      })}
    </div>}
    <div className="ep-canvas-menu" dir={right?'rtl':'ltr'}><span><i/>{org?t('Керівник','Руководитель','Reports to','כפיפות'):t('Далі','Далее','Next','הבא')}</span>
      {hasBranches&&<span><i/>{org?t('Успадковує права','Наследует права','Inherits','ירושה'):t('Інакше','Иначе','Otherwise','חלופה')}</span>}
      {port&&<button type="button" onClick={()=>arm(null)}><ArrowUpRight size={14}/>{t('Оберіть ціль','Выберите цель','Pick target','בחירת יעד')} · Esc</button>}</div>
    <div className="ep-zoom"><Icon title={t('Зменшити','Уменьшить','Zoom out','הקטנה')} quiet onClick={()=>zoom(.82)}><Minus size={16}/></Icon>
      <button type="button" title="100%" onClick={()=>zoom(1/view.scale)}>{Math.round(view.scale*100)}%</button>
      <Icon title={t('Збільшити','Увеличить','Zoom in','הגדלה')} quiet onClick={()=>zoom(1.22)}><Plus size={16}/></Icon>
      <Icon title={t('Умістити','Вместить','Fit diagram','התאמה')} quiet onClick={()=>apply(null)}><Scan size={16}/></Icon>
      <Icon title={t('Розгорнути','Развернуть','Expand','הרחבה')} quiet aria-pressed={fullscreen} onClick={toggleFull}><Maximize2 size={15}/></Icon></div>
    <span className="ep-hand"><Hand size={14}/>{t('Перетягуйте поле або блоки','Перетащите поле или блоки','Drag canvas or blocks','גרירת קנבס או בלוק')}</span>
  </div>
}
