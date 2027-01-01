import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {ArrowRight,CalendarCheck2,CalendarClock,Check,ClipboardCheck,FileCheck2,Focus,Gift,
  Bot,Hand,Lock,RefreshCw,Send,ShieldCheck,Sparkles,Stars,Timer,Unlock,Zap} from 'lucide-react'
import type {MasteryView as State,JourneyAction} from '../../../../server/team/journey'
import {hulls,paint,spectra,levelFor,type Companion} from '../../../../lib/astra'
import {verifySender,type Snapshot} from '../cloud'
import {talents,words} from '../../../../lib/journey'
import {invalidate} from '../../../../lib/workspace-sync'
import {useI18n} from '../../../i18n'
import {Angles,Hologram,type Renderer} from './Hologram'
import type {Lens} from './projector'
import type {Sound} from './acoustics'
import {OrbitWindow,office,WorkError} from './window'
import {AwardCase,earned} from './AwardCase'
import {emblems,tone} from './emblems'
import './mastery.css'

function Medal({id}:{id:number}){
  const pts=emblems[id]
  if(!pts)return null
  return <svg aria-hidden className="orb-starmap" viewBox="-4 -4 40 40" style={{color:tone(id)}}>
    <circle cx="16" cy="16" r="18" stroke="currentColor" strokeOpacity=".47" fill="#121732"/>
    <polyline stroke="currentColor" strokeWidth="1.25" fill="none" points={pts.map(p=>p.join(',')).join(' ')}/>
    {pts.map(([x,y],i)=><circle cx={x} cy={y} r={i?1.38:2} key={i} fill="#ffffff"/>)}
  </svg>
}

const glyph={relay:ArrowRight,pace:CalendarClock,buffer:CalendarCheck2,focus:Focus,adaptive:Timer,
  shield:ShieldCheck,guide:ClipboardCheck,brief:FileCheck2,handoff:Send}
const tones=['#83f0cf','#87caff','#d6aeff']
const source='/api/team/assistant?operation=mastery'
// No broad read of other user accounts, no automatic activation and no
// locally calculated unlock. The same journey owns XP, gifts and automation.
function check(result:State):State{
  const {revision,member,pet,skills,quest}=result
  if(!member||!Number.isSafeInteger(revision)||!Number.isSafeInteger(pet?.progress?.xp)||
    !Array.isArray(skills)||skills.length!==talents.length||!Array.isArray(quest?.collection)||
    !talents.every((id,i)=>skills[i].id===id))throw Error('profile')
  return {revision,member,pet,skills,quest}
}

export function Mastery({stage,xp,sound,close,viewer,albumFirst}:{albumFirst?:boolean;viewer:Snapshot;stage:Renderer;xp:number;sound:(effect:Sound)=>void;close:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  const [lens,angle]=useState<Lens>('orbit')
  const [result,store]=useState<State>()
  const [selected,select]=useState(0)
  const [tab,view]=useState(albumFirst?1:0)
  const [preview,tryLook]=useState<Pick<Companion,'skin'|'color'>&{revision:number}>()
  const [wave,greet]=useState(0)
  const album=tab===1,appearance=tab===2,treeOpen=tab===0
  const look=preview??result?.pet?.pilot
  const [error,setError]=useState<'load'|'changed'|'uncertain'>()
  const [busy,working]=useState(false)
  const [tryAgain,refresh]=useState(0)
  const [newBadge,showBadge]=useState<number>()
  const [message,tell]=useState('')
  const lock=useRef<AbortController|null>(null)
  const first=useRef(true)
  useEffect(()=>{
    if(lock.current)return
    const ac=new AbortController()
    office<State>(`${source}&lang=${locale}`,ac.signal).then(result=>{
      if(ac.signal.aborted)return
      const updated=check(result)
      store(updated);setError(undefined)
      if(first.current){
        first.current=false
        select(Math.max(0,updated.skills.findIndex(sk=>sk.eligible&&!sk.selected)))
      }
    }).catch(()=>{if(!ac.signal.aborted)setError('load')})
    return ()=>ac.abort()
  },[locale,tryAgain,xp])
  useEffect(()=>()=>{lock.current?.abort()},[])
  async function apply(input:Extract<JourneyAction,{action:'claim'|'equip'|'toggle'}>){
    if(!result||busy||lock.current||error)return
    const ac=new AbortController()
    lock.current=ac;working(true);tell('')
    try{
      await verifySender(viewer,ac.signal)
      const changed=check(await office<State>(source,ac.signal,
        {...input,revision:result.revision,nonce:crypto.randomUUID(),lang:locale}))
      if(ac.signal.aborted)return
      if(changed.member!==result.member)throw Error('account')
      store(changed)
      if(input.action==='claim'&&changed.quest.last!==null)showBadge(changed.quest.last)
      else if(input.action==='equip')showBadge(undefined)
      const unlocked=input.action==='claim'||input.action==='toggle'&&input.enabled
      sound(unlocked?'unlock':'stamp')
      tell(w('Збережено','Сохранено','Saved','נשמר'))
      invalidate(false,true)
    }catch(cause){
      if(ac.signal.aborted)return
      sound('warn')
      setError(cause instanceof WorkError&&[403,409].includes(cause.status)?'changed':'uncertain')
    }finally{
      if(!ac.signal.aborted){working(false);lock.current=null}
    }
  }
  const skills=w('Здібності','Способности','Abilities','יכולות')
  async function saveStyle(){
    if(!result||!preview||busy||lock.current||error)return
    const ac=lock.current=new AbortController()
    working(true);tell('')
    try{
      await verifySender(viewer,ac.signal)
      const current=result.pet
      if(current.revision!==preview.revision){
        tryLook(undefined);sound('warn');setError('changed');return
      }
      const value=await office<State['pet']>('/api/team/companion',ac.signal,{action:'style',
        revision:current.revision,name:current.pilot.name,skin:preview.skin,color:preview.color})
      if(ac.signal.aborted)return
      if(value.revision!==current.revision+1||value.pilot?.skin!==preview.skin||value.pilot?.color!==preview.color)throw Error('style')
      store({...result,pet:value});tryLook(undefined);sound('stamp')
      tell(w('Вигляд збережено','Внешность сохранена','Look saved','המראה נשמר'))
      invalidate(false,true)
    }catch(cause){
      if(ac.signal.aborted)return
      sound('warn');tryLook(undefined)
      setError(cause instanceof WorkError&&cause.status===409?'changed':'uncertain')
    }finally{if(!ac.signal.aborted){working(false);lock.current=null}}
  }
  const styles=w('Вигляд','Облик','Look','מראה')
  const colors=[w('Фіолетовий','Фиолетовый','Violet','סגול'),w('Лід','Лёд','Ice','קרח'),
    w('М’ята','Мята','Mint','מנטה'),w('Рожевий','Розовый','Rose','ורוד'),w('Сонце','Солнце','Sun','שמש')]
  const gifts=w('Нагороди','Награды','Rewards','פרסים')
  const title=w('Розвиток Dot','Развитие Dot','Dot progression','התקדמות Dot')
  const live=levelFor(result?.pet.progress.xp??xp)
  const skill=result?.skills[selected]
  const prev=result?.skills.find(s=>s.id===skill?.requires)
  const linked=result?.skills.filter(s=>s.selected&&s.root===skill?.root&&s.tier>skill!.tier)??[]
  const tree=result?.skills??[]
  const quest=result?.quest
  const canAct=!!skill&&(skill.selected||skill.eligible&&(!prev||prev.active))
  const owned=earned(quest)
  const badge=owned.find(b=>b.id===newBadge)
  const ready=quest&&!quest.claimed&&quest.choices.some(m=>m.value>=m.threshold)
  return <OrbitWindow name="mastery" title={title} icon={Stars} close={close} locked={busy}
    tools={(!album||!!owned.length)&&<Angles lens={lens} onChange={v=>{angle(v);sound('glass')}}/>}>
    <div className="orb-progress">
      <div className="orb-rank">
        <b>{w('Рівень','Уровень','Level','רמה')} {live.level}</b>
        <progress value={live.xp} max={live.goal}/><bdi dir="ltr">{live.xp} / {live.goal} XP</bdi>
      </div>
      <div className="orb-choice">{[skills,gifts,styles].map((label,i)=><button type="button" key={i} data-growth={['skills','album','look'][i]} disabled={busy}
        data-reward-ready={i===1&&ready||undefined}
        aria-label={i===1&&ready?label+' · '+w('Доступна відзнака','Доступна награда','Medal available','פרס זמין'):label} aria-pressed={tab===i} onClick={()=>{view(i);tell('');sound('snap')}}>
        {i===1?<Gift/>:i===2?<Bot/>:<Zap/>}<span>{label}</span></button>)}</div>
    </div>
    {album&&quest&&owned.length>0&&result&&<AwardCase key={(newBadge??'collection')+'-'+quest.badge} stage={stage} lens={lens} owned={owned}
      equipped={quest.badge} show={badge?.id??quest.badge??quest.last??undefined} level={live.level} pilot={result.pet.pilot} sound={sound}/>}
    {appearance&&look&&result&&<Hologram stage={stage} model={{kind:'portrait',ratios:[],colors:[],focus:-1,lens,
      look:{skin:look.skin,color:look.color,level:live.level,badge:result.quest.badge,wave}}}>
      <div className="orb-pilot-tag"><bdi>{result.pet.pilot.name}</bdi>
        {result.quest.badge!==null&&<Medal id={result.quest.badge}/>}</div>
      <button type="button" className="orb-greet" data-orb-point data-greet
        onClick={()=>{greet(n=>n+1);sound('link')}}><Hand/>{w('Привіт','Привет','Wave','שלום')}</button>
    </Hologram>}
    {treeOpen&&skill&&<Hologram stage={stage} model={{kind:'talents',ratios:tree.map(s=>s.value/s.threshold),
      colors:tree.map((_,i)=>tones[Math.floor(i/3)]),enabled:tree.map(s=>s.active),eligible:tree.map(s=>s.eligible),focus:selected,lens}}>
      {tree.map((s,i)=>{
        const Icon=glyph[s.id]
        const branch=Math.floor(i/3)
        const state=s.active?'on':s.eligible?'ready':'locked'
        return <button key={s.id} data-orb-point data-skill={s.id} data-state={state} className="orb-skill"
          aria-pressed={i===selected} title={s.title} aria-label={s.branch+' · '+s.title}
          style={{'--tone':tones[branch]} as CSSProperties}
          onClick={()=>{select(i);tell('');sound('snap')}}>
          <Icon aria-hidden/><span>{s.title}</span>
          {s.active?<Check/>:s.eligible?<Unlock/>:<Lock/>}
        </button>
      })}
    </Hologram>}
    <div className="orb-foot">
      {!result&&!error&&<p role="status">{w('Завантажую профіль…','Загружаю профиль…','Loading your profile…','הפרופיל בטעינה…')}</p>}
      {appearance&&result&&look&&<div className="orb-fitting" dir="ltr">
        <div className="orb-choice" role="group" aria-label={w('Корпус','Корпус','Shell','מעטפת')}>
          {hulls.map(skin=><button type="button" key={skin} disabled={busy} aria-pressed={look.skin===skin} data-fit={skin}
            onClick={()=>{tryLook({skin,color:look.color,revision:preview?.revision??result.pet.revision});tell('');sound('snap')}}>{skin[0].toUpperCase()+skin.slice(1)}</button>)}
        </div>
        <div className="orb-paint" role="group" aria-label={w('Колір','Цвет','Color','צבע')}>
          {spectra.map((color,i)=><button type="button" key={color} data-ink={color} aria-pressed={look.color===color}
            aria-label={colors[i]} title={colors[i]} disabled={busy}
            onClick={()=>{tryLook({color,skin:look.skin,revision:preview?.revision??result.pet.revision});tell('');sound('glass')}}
            style={{'--first':paint[color][0],'--second':paint[color][1],'--third':paint[color][2]} as CSSProperties}>
            {look.color===color&&<Check/>}
          </button>)}
        </div>
        <button type="button" className="orb-action primary" data-save-look onClick={()=>void saveStyle()}
          disabled={busy||!!error||!preview||look.skin===result.pet.pilot.skin&&look.color===result.pet.pilot.color}>
          {w('Зберегти','Сохранить','Save','שמירה')}
        </button>
      </div>}
      {skill&&treeOpen&&<>
        <div className="orb-line">
          <h2>{skill.title}</h2><span style={{color:tones[Math.floor(selected/3)]}}>{skill.branch} · {skill.tier+1}/3</span>
        </div>
        <p>{skill.details}</p>
        <div className="orb-line orb-require"><span>{skill.metric}</span><bdi dir="ltr">{skill.value} / {skill.threshold}</bdi>
          {canAct&&<button type="button" className="orb-action" disabled={busy||!!error} data-primary={!skill.selected||undefined}
            data-upgrade={skill.id} onClick={()=>void apply({action:'toggle',talent:skill.id,enabled:!skill.selected})}>
            {skill.selected?<Check/>:<Zap/>}
            {skill.selected?w('Вимкнути','Отключить','Disable','כיבוי'):w('Увімкнути','Включить','Enable','הפעלה')}
          </button>}
        </div>
        {prev&&!prev.active&&<p>{w('Спочатку активуй','Сначала активируй','Enable first','יש להפעיל תחילה')} · {prev.title}</p>}
        {!!linked.length&&<p>{w('Також вимкнуться','Также отключатся','Also disabled','יכובו גם')} · {linked.map(v=>v.title).join(', ')}</p>}
      </>}
      {album&&quest&&<>
        <div className="orb-line"><h2>{w('Місії дня','Миссии дня','Daily missions','משימות יומיות')}</h2><bdi>{quest.day}</bdi></div>
        <p>{w('Одна відзнака на день. Обери виконану місію.','Одна награда в день. Выбери выполненную миссию.','Choose one completed mission for a daily badge.','אפשר לבחור משימה אחת שהושלמה לקבלת תג יומי.')}</p>
        {quest.choices.map(m=><div key={m.id} className="orb-line orb-require">
          <span>{m.title}</span><bdi dir="ltr">{m.value} / {m.threshold}</bdi>
          {quest.claimed?quest.mission===m.id&&<Check/>:m.value>=m.threshold&&<button className="orb-action" type="button" disabled={busy||!!error}
            data-claim={m.id} data-primary onClick={()=>void apply({action:'claim',mission:m.id,day:quest.day})}><Gift/>
            {w('Отримати','Получить','Claim','קבלה')}</button>}
        </div>)}
        {badge&&<p className="orb-bounty" role="status"><Sparkles/> {badge.title}</p>}
        <div className="orb-line"><h3>{w('Колекція','Коллекция','Collection','אוסף')}</h3>
          <bdi dir="ltr">{owned.length} / {quest.collection.length}</bdi></div>
        <div className="orb-medals">
          {quest.collection.map(b=>{
            const on=quest.badge===b.id
            return <button key={b.id} type="button" data-badge={b.id} data-rare={b.rare||undefined} aria-pressed={on}
              disabled={!b.owned||busy||!!error}
              title={b.owned?on?w('Зняти','Снять','Unequip','הסרה'):w('Одягнути','Надеть','Equip','הצמדה'):b.title}
              onClick={()=>void apply({action:'equip',badge:on?null:b.id})}>
              <Medal id={b.id}/><span>{b.title}</span>{on?<Check/>:!b.owned?<Lock/>:null}
            </button>
          })}
        </div>
      </>}
      {message&&<span className="orb-saved" role="status">{message}</span>}
      {error&&<div className="orb-line"><p role="alert">{error==='load'?
        w('Не вдалося завантажити профіль.','Не удалось загрузить профиль.','Could not load profile.','טעינת הפרופיל נכשלה.'):
        error==='changed'?w('Профіль змінився.','Профиль изменился.','Profile changed.','הפרופיל השתנה.'):
        w('Немає підтвердження.','Нет подтверждения.','No confirmation.','לא התקבל אישור.')}</p>
        <button type="button" className="orb-action" onClick={()=>{setError(undefined);refresh(n=>n+1)}}><RefreshCw/>
          {w('Перевірити','Проверить','Check status','בדיקת מצב')}</button></div>}
    </div>
  </OrbitWindow>
}
