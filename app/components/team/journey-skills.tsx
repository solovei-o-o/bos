'use client'
import {useRef,useState} from 'react'
import {ArrowRight,CalendarClock,Check,ChevronRight,ClipboardCheck,FileCheck2,Focus,
  Gift,Lock,ShieldCheck,CalendarCheck2,Send,Orbit,Route,Sparkles,Star,Timer,Unlock,Zap} from 'lucide-react'
import {BadgeIcon} from './pilot'
import {type TalentCard,type Talent} from '../../lib/journey'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {Portrait,type PilotUI} from './journey'
import {OrbitField} from './companion'
import {Modal,dateText} from './tools'

const icons={relay:ArrowRight,pace:CalendarClock,focus:Focus,adaptive:Timer,guide:ClipboardCheck,brief:FileCheck2,shield:ShieldCheck,buffer:CalendarCheck2,handoff:Send}
function Gauge({value,threshold}:{value:number;threshold:number}){
  return <div className="aj-gauge" aria-hidden><i style={{width:Math.min(100,value*100/threshold)+'%'}}/></div>
}
function Skill({card,selected,onClick}:{card:TalentCard;selected:boolean;onClick:()=>void}){
  const Icon=icons[card.id]
  return <button data-aj-skill={card.id} className="aj-node" aria-pressed={selected} onClick={onClick}
    data-state={card.active?'on':card.eligible?'ready':'locked'}>
    <span><Icon size={23}/>{card.active?<Check size={15}/>:card.eligible?<Unlock size={14}/>:<Lock size={14}/>}</span>
    <b>{card.title}</b>
    <Gauge {...card}/>
    <small>{card.active?t('enabled'):Math.min(card.value,card.threshold)+' / '+card.threshold}</small>
  </button>
}
function Details({ctx,power}:{ctx:PilotUI;power:TalentCard}){
  const {s,busy,run}=ctx
  const prev=s.skills.find(sk=>sk.id===power.requires)
  const linked=s.skills.filter(sk=>sk.selected&&sk.root===power.root&&sk.tier>power.tier)
  const Icon=icons[power.id]
  return <section className="ym-card ym-stack aj-detail">
    <div className="ym-between"><small>{power.branch}</small><small>{t(power.active?'enabled':power.eligible?'availableNow':'locked')}</small></div>
    <h2 className="ym-row"><Icon size={22}/>{power.title}</h2>
    <p>{power.details}</p>
    <div className="ym-between"><span>{power.metric}</span><bdi>{power.value} / {power.threshold}</bdi></div>
    <Gauge {...power}/>
    {prev&&<small>{t('requires')} · {prev.title} · {t(prev.active?'enabled':'disabled')}</small>}
    {!!linked.length&&<small>{t('alsoOff')} · {linked.map(a=>a.title).join(', ')}</small>}
    {(power.selected||power.eligible&&(!prev||prev.active))&&<button className={'ym-btn '+(power.selected?'':'ym-primary')} disabled={busy}
      data-aj-toggle={power.id} onClick={()=>void run({action:'toggle',talent:power.id,enabled:!power.selected})}>
      {power.selected?<Check size={16}/>:<Zap size={16}/>}{t(power.selected?'disable':'enable')}</button>}
    <small>{t('talentHint')}</small>
  </section>
}
export function Tree(ctx:PilotUI){
  const {s,visit}=ctx
  const [key,select]=useState<Talent>('relay')
  const details=useRef<HTMLDivElement>(null)
  const pick=(key:Talent)=>{
    select(key)
    requestAnimationFrame(()=>{
      const panel=details.current
      if(!panel)return
      const box=panel.getBoundingClientRect()
      const top=panel.closest('.ym-inner')?.getBoundingClientRect().top??0
      if(box.top<Math.max(top,60)||box.bottom>innerHeight-75)panel.scrollIntoView({block:'center'})
    })
  }
  const card=s.skills.find(c=>c.id===key)!
  const branches=s.skills.filter(c=>!c.requires)
  return <div className="aj-layout">
    <section className="ax-space aj-tree">
      <OrbitField/>
      <header className="ym-between"><h2 className="ym-row"><Route size={19}/>{t('tree')}</h2>
        <bdi>{s.skills.filter(k=>k.eligible).length} / {s.skills.length}</bdi></header>
      <Portrait s={s}/>
      <svg aria-hidden="true" viewBox="0 0 300 38" preserveAspectRatio="none" className="aj-branch">
        <path d="M150 0C150 22 50 10 50 38 M150 0V38 M150 0C150 22 250 10 250 38" vectorEffect="non-scaling-stroke"/>
      </svg>
      <div className="aj-branches">
        {branches.map((root,i)=><div key={root.id} data-branch={i}>
          <strong>{root.branch}</strong>
          {s.skills.filter(skill=>skill.root===root.id).map(skill=>
            <Skill key={skill.id} card={skill} selected={skill.id===key} onClick={()=>pick(skill.id)}/>)}
        </div>)}
      </div>
    </section>
    <aside className="ym-stack">
      <div ref={details} aria-live="polite"><Details power={card} ctx={ctx}/></div>
      <button className="ym-btn ym-primary" onClick={()=>visit('talk')}><Sparkles size={16}/>{t('discuss')}</button>
      <section className="ym-card ym-stack">
        <h2 className="ym-row"><Star size={17}/>{t('powerRules')}</h2>
        <p>{t('experience')}</p>
        <button className="ym-link" onClick={()=>visit('missions')}><Gift size={16}/>{t('missions')}<ChevronRight size={16}/></button>
      </section>
    </aside>
  </div>
}
export function Badges({s,busy,run}:PilotUI){
  const {quest}=s
  return <section className="ym-card ym-stack aj-album">
    <div className="ym-between"><h2 className="ym-row"><Orbit size={18}/>{t('collection')}</h2>
      <bdi>{quest.round>1?'★'+quest.round+' · ':''}{quest.drawn} / {quest.collection.length}</bdi></div>
    <p>{t('cosmetic')}</p>
    {quest.drops>=quest.collection.length&&<p>{t('stars')}</p>}
    <div className="aj-gallery">
      {quest.collection.map(badge=><button data-aj-badge={badge.id} key={badge.id} aria-pressed={quest.badge===badge.id}
        title={t(!badge.owned?'locked':quest.badge===badge.id?'unequip':'wear')}
        disabled={busy||!badge.owned} onClick={()=>void run({action:'equip',badge:quest.badge===badge.id?null:badge.id})}>
        {badge.owned?<BadgeIcon id={badge.id}/>:<span className="aj-badge" data-rare={badge.rare}><Lock size={18}/></span>}
        <b>{badge.title}</b>
        <small>{t(quest.badge===badge.id?'worn':badge.rare?'rare':badge.owned?'wear':'locked')}</small>
      </button>)}
    </div>
  </section>
}
export function Discoveries(ctx:PilotUI){
  const {s,run,busy,problem}=ctx
  const q=s.quest
  const [opened,reveal]=useState<number>()
  const badge=q.collection.find(b=>b.id===opened&&b.owned)
  const full=q.claimed&&q.drawn===q.collection.length
  return <div className="aj-layout aj-discover">
    <section className="ym-card ym-stack aj-missions">
      <div className="ym-between"><h2 className="ym-row"><Gift size={18}/>{t('missions')}</h2>
        <small>{dateText(q.day,true)}</small></div>
      <p>{t(full?'fullSet':q.claimed?'collected':'missionLimit')}</p>
      {q.choices.map(m=><div key={m.id} className="aj-mission" data-aj-mission={m.id}>
        <div className="ym-between"><b>{m.title}</b><bdi>{Math.min(m.value,m.threshold)} / {m.threshold}</bdi></div>
        <Gauge {...m}/>
        {q.mission===m.id&&<small className="ym-row"><Check size={16}/>{t('collected')}</small>}
        {!full&&!q.claimed&&m.value>=m.threshold&&<button className="ym-btn ym-primary" disabled={busy} onClick={()=>{
          void run({action:'claim',mission:m.id,day:q.day}).then(next=>{if(next&&next.quest.last!==null)reveal(next.quest.last)})
        }}><Gift size={15}/>{t('draw')}</button>}
      </div>)}
    </section>
    <Badges {...ctx}/>
    {badge&&<Modal title={t('reward')} busy={busy} onClose={()=>reveal(undefined)}>
      <div className="ym-stack aj-won">
        <div className="ax-space"><OrbitField/><Portrait s={s} joy/></div>
        <h3 className="ym-row"><BadgeIcon id={badge.id}/>{badge.title} {badge.rare&&<small>{t('rare')}</small>}</h3>
        <p>{t('cosmetic')}</p>
        {problem&&<p role="alert" className="ym-warning">{ui(problem)}</p>}
        <button className="ym-btn ym-primary" onClick={()=>reveal(undefined)}>{t('close')}</button>
      </div>
    </Modal>}
  </div>
}
