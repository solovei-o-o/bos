import {useId,type CSSProperties} from 'react'
import {ChartNoAxesColumn,Grid2X2,MessagesSquare,RefreshCw} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Area} from '../activity'
import type {Link} from '../Relations'
import type {zones} from '../work-log'
import './map.css'

type Station=ReturnType<typeof zones>[number]
type Targets='thread'|'dashboards'|'apps'
type Props={
  rooms:Station[];edges:Link[];current?:Area;highlight?:Area;event?:string;split:boolean
  counts:Partial<Record<Area,number>>;queue:string;review:string;disabled:boolean
  label:(id:Area,name:string)=>string;select:(i:number)=>void;visit:(edge:Link)=>void
  open:(page:Targets)=>void;retry?:()=>void
}
type Point=[number,number]
const centers:Record<number,Point[]>={
  7:[[540,390],[329,122],[751,122],[910,390],[751,662],[329,662],[170,390]],
  6:[[540,390],[326,122],[754,122],[905,430],[540,662],[175,430]],
  5:[[540,390],[268,170],[812,170],[812,612],[268,612]]
}
const tones:Record<Area,string>={focus:'#76deeb',answers:'#d099fc',dot:'#bda6ff',plan:'#ffb980',team:'#75d9ff',traffic:'#5ff6c5',
  leads:'#91b5ff',finance:'#e8a4ff',expenses:'#e8a4ff',standards:'#ffda7c'}
function paths(rows:Link[],points:Point[]){
  return rows.map(edge=>{
    const a=points[edge.from],b=points[edge.to]
    if(a===b){
      const offset=edge.key==='blocks'?-138:138
      return {edge,d:'M'+a+'c'+[offset,-135,offset,135,0,0]}
    }
    const bend=edge.key==='submitted'?-176:0
    return {edge,d:'M'+a+'Q'+[(a[0]+b[0])/2+bend,(a[1]+b[1])/2]+' '+b}
  })
}

// No second renderer. All geometry is local SVG and the same authorized
// room list, relations, events and counters are shared with the WebGL scene.
function StationArt({item}:{item:Station}){
  const k=useId(),fill=(id:string)=>'url(#'+k+id+')'
  const core=item.id==='dot'
  return <svg className="om-art" viewBox="0 0 216 160" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={k+'plate'} x2="0.84" y2="1">
        <stop stopColor="currentColor"/><stop offset=".49" stopColor="#2b345c"/><stop offset="1" stopColor="#0d1434"/>
      </linearGradient>
      <linearGradient id={k+'tower'} x2=".95" y2=".75">
        <stop stopColor="#f4f8ff"/><stop offset=".34" stopColor="currentColor"/>
        <stop offset="1" stopColor="currentColor" stopOpacity=".4"/>
      </linearGradient>
      <linearGradient id={k+'base'}>
        <stop stopColor="#303d64"/><stop offset=".33" stopColor="#0b1333"/><stop offset=".69" stopColor="#37416a"/><stop offset="1" stopColor="#131838"/>
      </linearGradient>
      <radialGradient id={k+'bloom'}><stop stopColor="currentColor" stopOpacity=".9"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></radialGradient>
    </defs>
    <ellipse cx="108" cy="116" rx="107" ry="43" fill={fill('bloom')} opacity=".58"/>
    <path d="M22 94v12a86 31 0 0 0 172 0V94Z" fill={fill('base')}/>
    <path d="M22 102a86 31 0 0 0 172 0" fill="none" stroke="currentColor" strokeWidth="2" opacity=".8" strokeDasharray="9 3 35 4"/>
    <ellipse cx="108" cy="94" rx="86" ry="31" fill={fill('plate')} stroke="currentColor" strokeWidth="1.5"/>
    <ellipse cx="108" cy="94" rx="76" ry="26" fill="#141b39" stroke="#969fcf"/>
    <ellipse cx="108" cy="94" rx="65" ry="21" fill={fill('bloom')} stroke="currentColor" strokeDasharray="35 5 1 4"/>
    <ellipse cx="108" cy="94" rx="49" ry="15" fill="#080d22" stroke="currentColor" strokeWidth="2.5"/>
    <path d="M44 69Q18 48 46 36M172 69Q198 48 170 36" stroke="currentColor" strokeDasharray="22 3 3 4" opacity=".76" fill="none"/>
    <g className="om-light">
      {core?<g>
        <ellipse cx="108" cy="54" rx="76" ry="23" transform="rotate(-19 108 54)" stroke="currentColor" strokeWidth="2" fill="none"/>
        <path d="M89 28L79 13m48 15 10-15" stroke="#c3b9fc" strokeWidth="6" strokeLinecap="round"/>
        <rect x="61" y="23" width="94" height="66" rx="30" fill={fill('tower')} stroke="#e6dfff" strokeWidth="3"/>
        <rect x="70" y="33" width="76" height="45" rx="22" fill="#0b1130" stroke="#beb5ff"/>
        <path d="M90 50v8m36-8v8" stroke="#94f9ff" strokeLinecap="round" strokeWidth="6"/>
        <path d="M101 61q7 8 14 0" stroke="#bce3ff" strokeWidth="3" strokeLinecap="round" fill="none"/>
        <circle cx="49" cy="69" r="4" fill="white"/>
      </g>:<g>
        <path d="M75 41L85 28H137L146 36V84L134 95H85L75 86Z" fill={fill('tower')} stroke="currentColor" strokeWidth="1.5"/>
        <rect x="70" y="20" width="76" height="65" rx="16" stroke="#e3e5ff" fill={fill('tower')} strokeWidth="1.5"/>
        <rect x="76" y="26" width="64" height="53" rx="12" fill="#101932" stroke="currentColor"/>
        <item.Icon x={89} y={33} width={38} height={38} strokeWidth={1.8}/>
        <path d="M54 82V58m108 21V45" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity=".58"/>
        <circle cx="54" cy="58" r="3" fill="white"/><circle cx="162" cy="45" r="3" fill="white"/>
      </g>}
    </g>
  </svg>
}

export default function OrbitMap({rooms,edges,current,highlight,event,split,queue,review,counts,disabled,label,select,visit,open,retry}:Props){
  const w=words(useI18n().locale)
  const points=centers[rooms.length]??rooms.map((_,i):Point=>i===0?[540,390]:
    [540+360*Math.sin(2*Math.PI*i/(rooms.length-1)),390+255*Math.cos(2*Math.PI*i/(rooms.length-1))])
  const routes=paths(edges,points)
  const choices=[
    ['thread',MessagesSquare,w('Тред','Тред','Thread','שיחה')],
    ['dashboards',ChartNoAxesColumn,w('Дашборди','Дашборды','Dashboards','לוחות בקרה')],
    ['apps',Grid2X2,w('Застосунки','Приложения','Apps','יישומים')]
  ] as const
  return <section className="orbit-map" aria-label={w('Карта кімнат','Карта комнат','Room map','מפת חדרים')}>
    <div className="om-orbit">
      <svg className="om-sky" viewBox="0 0 1080 780" aria-hidden="true" focusable="false">
        <g fill="none" stroke="#9bb9fc">
          <circle cx="540" cy="390" r="325" strokeOpacity=".12"/>
          <circle cx="540" cy="390" r="336" strokeOpacity=".19" strokeDasharray="1 9" strokeWidth="4"/>
          <circle cx="540" cy="390" r="211" strokeOpacity=".16" strokeDasharray="85 70"/>
          <circle cx="540" cy="390" r="132" strokeOpacity=".16" strokeDasharray="2 7"/>
        </g>
        {routes.map(({edge,d})=><g key={edge.key} fill="none" stroke={tones[rooms[edge.to].id]} data-map-link={edge.key}>
          <path d={d} strokeWidth="10" opacity=".11"/><path d={d} strokeWidth="2.4" opacity=".85"/>
          <path d={d} strokeWidth="4" strokeDasharray="4 28" strokeLinecap="round" stroke="#fff"/>
        </g>)}
      </svg>
      {rooms.map((item,i)=>{
        const id=item.id,count=counts[id],name=item.name
        const caption=label(id,name)
        const [x,y]=points[i],style={'--tone':tones[id],left:x/10.8+'%',top:y/7.8+'%'} as CSSProperties
        return <button type="button" className="om-room" key={id} style={style} title={caption}
          data-map-room={id} data-map-index={i} data-event={id===highlight&&!!event||undefined} aria-pressed={id===current}
          disabled={disabled} onClick={()=>select(i)}>
          <StationArt item={item}/>
          <span>{name}{count!==undefined&&<bdi>{count}</bdi>}</span>
          {id==='dot'&&<small>{queue}{review&&' · '+review}</small>}
        </button>
      })}
    </div>
    <div className="om-actions">
      {event&&<p role="status">{event}</p>}
      {edges.length>0&&<div className="om-edges">{edges.map(row=>
        <button type="button" key={row.key} data-map-edge={row.key} disabled={disabled} onClick={()=>visit(row)}>
          {row.title} <bdi>{row.count}</bdi>
        </button>)}</div>}
      <div>
        {choices.filter(([id])=>!split||id!=='thread').map(([id,Icon,text])=>
          <button type="button" key={id} data-map-open={id} onClick={()=>open(id)} disabled={disabled}><Icon/>{text}</button>)}
        {retry&&<button type="button" data-map-retry onClick={retry} disabled={disabled}><RefreshCw/>
          {w('Повторити 3D','Повторить 3D','Retry 3D','נסה שוב 3D')}</button>}
      </div>
    </div>
  </section>
}
