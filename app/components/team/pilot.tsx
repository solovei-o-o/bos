'use client'
import {useId} from 'react'
import {Compass,Crown,Feather,Fish,Flame,Gem,Music2,Plane,Sailboat,Sparkles,Star,Wind,Zap} from 'lucide-react'
import {paint,type Companion} from '../../lib/astra'

const constellations=[Music2,Sailboat,Feather,Sparkles,Wind,Compass,Star,Fish,Plane,Flame,Zap,Crown]
export function BadgeIcon({id}:{id:number}){
  const Icon=constellations[id]??Gem
  return <span className="aj-badge" data-rare={id>=9}><Icon size={22} aria-hidden/></span>
}

/** Original Astra automata. The shell and features are individual vector
 * parts so every instance can move and recolor at any display density. */
export function Pilot({pilot,level=1,alive=false,joy=false,sad=false,badge}:{pilot:Companion;badge?:number|null;level?:number;alive?:boolean;joy?:boolean;sad?:boolean}){
  const id='pilot'+useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const Insignia=badge==null?null:constellations[badge]
  const rare=badge!=null&&badge>=9
  const [shine,glow,hue]=paint[pilot.color]
  const fill=(key:string)=>'url(#'+id+key+')'
  const cat=pilot.skin==='lynx',wing=pilot.skin==='nova'
  return <svg aria-hidden="true" focusable="false" className="ax-pilot" data-alive={alive} data-joy={joy} data-sad={sad&&!joy} viewBox="0 0 180 180" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id={id+'metal'} x1=".24" x2=".72" y2="1">
        <stop stopColor="#ffffff"/><stop offset=".27" stopColor={shine}/><stop offset=".54" stopColor="#f8fbff"/>
        <stop offset=".78" stopColor={glow}/><stop offset=".94" stopColor={hue}/><stop offset="1" stopColor={glow}/>
      </linearGradient>
      <linearGradient id={id+'paint'} x2=".38" y2=".98">
        <stop stopColor={shine}/><stop offset=".24" stopColor={glow}/><stop offset=".74" stopColor={hue}/><stop offset="1" stopColor="#302967"/>
      </linearGradient>
      <radialGradient id={id+'glass'} cx=".37" cy=".18" r=".86">
        <stop stopColor="#384476"/><stop offset=".33" stopColor="#1e2451"/><stop offset=".78" stopColor="#090d23"/><stop offset=".96" stopColor="#171b37"/><stop offset="1" stopColor={hue}/>
      </radialGradient>
      <radialGradient id={id+'beam'}><stop stopColor={glow}/><stop offset="1" stopColor={hue} stopOpacity="0"/></radialGradient>
      <linearGradient id={id+'trail'} x1="0" x2="0" y2="1"><stop stopColor="#fff"/><stop offset=".25" stopColor={glow}/><stop offset="1" stopColor={glow} stopOpacity="0"/></linearGradient>
    </defs>
    <g className="ax-float">
      <ellipse cx="90" cy="154" rx="45" ry="19" fill={fill('beam')} opacity=".44"/>
      <path className="ax-thrust" d="M78 137 Q73 154 90 174 Q107 153 102 137Z" fill={fill('trail')}/>
      <path d="M73 137 Q90 145 107 137 L104 145 Q90 152 76 145Z" fill="#182348" stroke={glow} strokeWidth="2"/>
      {[-1,1].map(sign=><g key={sign} transform={sign===1?'translate(180 0) scale(-1 1)':undefined}>
        {level>=3&&<g fill={fill('paint')} stroke={shine} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M61 117 Q34 116 10 102 Q15 128 53 135Z"/><path d="M44 136 L23 128 Q29 144 50 142Z"/>
        </g>}
        <g className="ax-flipper">
          <path d="M63 113 Q52 108 42 121 Q31 136 38 142 Q49 149 62 134 Q70 124 63 113Z" stroke={shine} strokeWidth="2" fill={fill('metal')}/>
          <path d="M42 126 Q51 131 57 132" stroke={hue} strokeWidth="2" fill="none" strokeLinecap="round"/>
        </g>
      </g>)}
      <path d="M61 104 Q90 96 119 104 Q122 119 113 135 Q107 143 90 143 Q70 143 66 133 Q59 118 61 104Z" fill={fill('metal')} stroke={shine} strokeWidth="1.5"/>
      <path d="M72 111 Q90 117 108 111 L102 132 Q90 141 78 132Z" fill="#1a1d45"/>
      <path d="M90 117 C91 124 94 124 98 126 C93 127 91 128 90 134 C88 128 87 127 82 126 Q89 124 90 117Z" fill={glow}/>
      <g className="ax-head">
        {cat?null:wing?<path d="M90 53 Q79 18 108 12 Q99 23 104 49" fill={fill('paint')} stroke={shine} strokeWidth="2"/>:
          <g><path d="M90 44V25" stroke={glow} strokeWidth="5"/><circle cx="90" cy="21" r="8" fill={fill('metal')} stroke={glow} strokeWidth="2"/><circle cx="88" cy="18" r="3" fill="white"/></g>}
        {[-1,1].map(sign=><g key={sign} transform={sign===1?'translate(180 0) scale(-1 1)':undefined}>
          {cat&&<><path d="M39 63 Q32 45 40 21 Q42 13 49 17 Q65 23 74 40Z" fill={fill('metal')} stroke={shine} strokeWidth="2"/>
            <path d="M45 48 Q43 40 46 25 Q57 29 65 40Z" fill={hue}/></>}
          {wing&&<path d="M47 89 Q19 66 15 38 Q18 33 44 53 L57 67" fill={fill('paint')} stroke={shine} strokeWidth="2"/>}
          <rect x="20" y="61" width="24" height="34" rx="11" fill={fill('paint')} stroke={shine} strokeWidth="1.5"/>
          <path d="M25 72V82" stroke={shine} strokeWidth="3" strokeLinecap="round"/>
        </g>)}
        <path d="M90 32 Q147 32 149 72 Q155 115 90 115 Q26 115 31 72 Q34 32 90 32Z" fill={fill('metal')} stroke={shine} strokeWidth="2.1"/>
        <path d="M90 43 Q137 43 139 78 Q142 108 90 108 Q38 108 41 78 Q43 43 90 43Z" fill={fill('glass')} stroke={hue} strokeWidth="2"/>
        <path d="M52 64 Q59 50 90 50 Q65 54 61 65 Q52 72 52 64" fill="#fff" opacity=".23"/>
        <g className="ax-eyes">
          {[70,110].map(x=><g key={x}>
            <ellipse cx={x} cy="77" rx="19" ry="22" fill={fill('beam')} opacity=".5"/>
            {joy?<path d={`M${x-8} 79 q8 -14 16 0`} fill="none" stroke={shine} strokeLinecap="round" strokeWidth="6"/>:
              sad?<><path d={`M${x-9} ${x===70?71:65} l18 ${x===70?-6:6}`} fill="none" stroke={shine} strokeLinecap="round" strokeWidth="3.4"/>
                <ellipse cx={x} cy="79" rx="6.4" ry="7.8" fill={glow}/><circle cx={x-1.5} cy="76" r="3" fill="white"/>
                <path d={`M${x-4} 85h8`} stroke={shine} opacity=".7" strokeWidth="2" strokeLinecap="round"/></>:
              <><rect x={x-5.5} y="66" width="11" height="21" rx="5.5" fill={glow}/>
                <rect x={x-4.5} y="67" width="9" height="16" rx="4.5" fill={shine}/><circle cx={x-1.5} cy="71" r="3" fill="white"/></>}
          </g>)}
        </g>
        <path d={joy?'M82 85 Q90 98 98 85':sad?'M85 93 Q90 87 95 93':'M85 86 Q90 92 95 86'} fill="none" stroke={shine} strokeLinecap="round" strokeWidth="2.8"/>
        <path d="M56 89h6m56 0h6" stroke={glow} strokeWidth="3.4" strokeLinecap="round" opacity=".82"/>
        {level>=4&&<path d="M73 32 67 11 81 18 90 5 99 18 113 11 107 32 Q90 30 73 32Z" fill="#ffce66" stroke="#fff2bb" strokeWidth="2" strokeLinejoin="round"/>}
      </g>
    </g>
    {level>=2&&[[17,42],[156,111],[146,22]].map(([x,y],i)=>
      <path key={x} className="ax-glint" style={{animationDelay:(i*.54)+'s'}} transform={`translate(${x} ${y})`} fill={i===1?glow:'#ffedb4'} d="M0-9Q1-1 7 0Q1 1 0 9Q-1 1-7 0Q-1-1 0-9"/>)}
    {Insignia&&<g data-emblem={badge} transform="translate(141 140)">
      <circle r="26" fill={rare?'#623403':'#26204d'} stroke={rare?'#ffe2a6':'#d7ceff'} strokeWidth="3"/>
      <Insignia x="-16" y="-16" width={32} height={32} strokeWidth={2.1} color={rare?'#ffca60':'#dad5ff'}/>
    </g>}
  </svg>
}
