import {useState} from 'react'
import {Bot,ChevronLeft,ChevronRight,Medal} from 'lucide-react'
import type {Journey} from '../../../../server/team/journey'
import {words} from '../../../../lib/journey'
import {useI18n} from '../../../i18n'
import type {Sound} from './acoustics'
import {Hologram,type Renderer} from './Hologram'
import type {Lens} from './projector'
import {emblems} from './emblems'

type Award=Journey['quest']['collection'][number]
export function earned(quest?:Journey['quest']){
  return quest?.collection.filter(b=>b.owned&&Number.isInteger(b.id)&&!!emblems[b.id])??[]
}

// This is an optical preview only. Equipping an award continues to use the
// existing authenticated controls and version check in the collection.
export function AwardCase({stage,lens,owned,equipped,show,level,pilot,sound}:{
  stage:Renderer;lens:Lens;owned:Award[];equipped:number|null;show?:number;level:number
  pilot:Journey['pet']['pilot'];sound:(effect:Sound)=>void
}){
  const {locale,dir}=useI18n(),w=words(locale)
  const [picked,select]=useState(show)
  const [wear,tryOn]=useState(false)
  const badge=owned.find(b=>b.id===picked)??owned[0]
  if(!badge)return null
  const i=owned.indexOf(badge)
  const move=(step:number)=>{sound('snap');select(owned[(i+step+owned.length)%owned.length].id)}
  const preview=wear?w('Відзнака','Награда','Medal','אות'):w('Приміряти','Примерить','Try on','מדידה')
  const label=wear?w('Примірка','Примерка','Preview','תצוגה מקדימה'):badge.id===equipped?
    w('На Dot','На Dot','Equipped','על Dot'):badge.rare?w('Рідкісна','Редкая','Rare','נדיר'):w('Колекція','Коллекция','Collection','אוסף')
  return <Hologram stage={stage} model={{kind:wear?'portrait':'award',ratios:[],colors:[],focus:wear?-1:badge.id,lens,
    look:{skin:pilot.skin,color:pilot.color,level,badge:badge.id,wave:1}}}>
    <div className="orb-medal-name" dir={dir} aria-live="polite">
      <small>{label}</small>
      <bdi>{badge.title}</bdi>
    </div>
    {owned.length>1&&<>
      <button className="orb-medal-prev" type="button" aria-label={w('Попередня відзнака','Предыдущая награда','Previous medal','האות הקודם')}
        onClick={()=>move(-1)}><ChevronLeft/></button>
      <button className="orb-medal-next" type="button" aria-label={w('Наступна відзнака','Следующая награда','Next medal','האות הבא')}
        onClick={()=>move(1)}><ChevronRight/></button>
    </>}
    <button className="orb-greet" type="button" data-orb-point data-try-award={badge.id}
      onClick={()=>{tryOn(x=>!x);sound('glass')}}>{wear?<Medal/>:<Bot/>}{preview}</button>
  </Hologram>
}
