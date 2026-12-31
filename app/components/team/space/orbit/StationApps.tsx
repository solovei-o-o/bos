import {useDraftField} from '../../../useDraftField'
import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {ArrowUpRight,Boxes,Cuboid,Grid2X2,LayoutList,LoaderCircle,Search,X} from 'lucide-react'
import {rankApp} from '../../catalog-names'
import {appQuery} from '../../../../lib/discovery'
import {useCatalog} from '../desk/directory'
import {AppPin,PinNotice} from '../desk/AppPins'
import type {Session} from '../../../leadgen/types'
import {ui} from '../../../i18n/interface'
import {useI18n} from '../../../i18n'
import {resolvePage} from '../../../../lib/team-navigation'
import type {ReturnFrame} from './Navigation'
import {words} from '../../../../lib/journey'
import {icon} from '../../commands'
import {zones} from '../work-log'
import type {Snapshot} from '../cloud'
import {colours} from '../layout'
import type {Area} from '../activity'
import {OrbitWindow} from './window'
import type {AppAim,Instrument} from './stations'
import {Gallery} from './Gallery'
import type {Renderer} from './Hologram'
import type {Sound} from './acoustics'
import './stations.css'

const wideEnough='(min-width: 632px) and (min-height: 514px)'

export default function StationApps({session,s,start,initial,launch,close,stage,here,travel,sound,resume,aim}:{
  aim?:AppAim
  resume?:ReturnFrame
  stage:Renderer;here?:Area;travel:(id:Area)=>void;sound:(key:Sound,pan?:number)=>void
  session:Session;s:Snapshot;start?:Area;initial?:string;launch:(view:Instrument,resuming?:boolean)=>void;close:()=>void
}){
  const {locale}=useI18n(),w=words(locale)
  const rooms=zones(s.user.role,w,s.user.rooms)
  const [picked,pick]=useState<Area|undefined>(start)
  const [spatial,enable]=useState(true)
  const [wide,allow]=useState(()=>matchMedia(wideEnough).matches)
  useEffect(()=>{
    const check=matchMedia(wideEnough)
    const update=()=>allow(check.matches)
    check.addEventListener('change',update);update()
    return ()=>check.removeEventListener('change',update)
  },[])
  useEffect(()=>{pick(start);type('')},[start])
  const [term,type]=useState('')
  const [pins,onlyPins]=useState(false)
  const tried=useRef(false)
  const input=useDraftField<HTMLInputElement>(term)
  const results=useRef<HTMLDivElement>(null)
  const ids=rooms.map(room=>room.id)
  const {apps:list,reload,quick}=useCatalog(session,ids,s.user.packageTag)
  const all=w('Усі','Все','All','הכול')
  const query=term.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const search=appQuery(term)
  const filtered=query.length?list?.map(app=>({app,rank:rankApp(search,app.page,
    rooms.find(r=>r.id===app.area)?.name,ui(app.page.name))})).filter(t=>t.rank)
    .sort((a,b)=>b.rank-a.rank).map(v=>v.app):pins?quick.shortcuts:list?.filter(({area})=>!picked||picked===area)
  useEffect(()=>{
    // Re-reading a preference must never open the original deep link twice.
    if(!list||tried.current||!initial&&!resume)return
    tried.current=true
    const restored=resume?resolvePage(list.map(o=>o.page),new URL(resume.path,location.origin)):undefined
    const app=list.find(x=>x.page.id===(restored?.id??initial))
    if(app)launch(app,!!resume)
  },[list,initial,resume,launch])
  const eligible=wide&&!!stage.current?.exhibit&&!!picked&&!query.length&&!!filtered?.length
  const scene=eligible&&spatial&&here===picked
  const toggle=scene?w('Список','Список','List','רשימה'):w('У 3D','В 3D','3D view','תלת ממד')
  useEffect(()=>{if(!start||!wide)input.current?.focus({preventScroll:true})},[])
  const target=picked===start&&!query.length&&!pins?aim:undefined
  useEffect(()=>{
    const rail=results.current
    if(!rail)return
    const button=rail.querySelector<HTMLElement>('[data-guide]')
    if(button)button.scrollIntoView({block:'center',inline:'nearest'})
    else rail.scrollTo(0,0)
  },[picked,term,pins,target,scene,list])
  return <OrbitWindow name="apps" icon={Boxes} tools={eligible?<button type="button" className="orb-display" data-bay-toggle aria-pressed={scene}
      onClick={()=>{enable(!scene);if(!scene&&picked)travel(picked);sound('engage')}}>
        {scene?<LayoutList/>:<Cuboid/>}{toggle}</button>:null} title={w('Застосунки','Приложения','Apps','יישומים')} close={close}>
    <div className="orb-station" data-gallery={scene||undefined}>
      <PinNotice quick={quick}/>
      <div className="orb-query">
        <Search aria-hidden/>
        <input ref={input} autoComplete="off" maxLength={96} data-app-search
          aria-label={w('Знайти застосунок','Найти приложение','Find an app','חיפוש יישום')}
          placeholder={w('Пошук у всіх кімнатах','Поиск во всех комнатах','Search all rooms','חיפוש בכל החדרים')}
          onChange={e=>type(e.target.value)}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return
            if(e.key==='Escape'&&term){e.preventDefault();type('')}
            if(e.key==='Enter'&&term===e.currentTarget.value&&query.length&&filtered?.length){e.preventDefault();launch(filtered[0])}
            if(e.key==='ArrowDown'){e.preventDefault();results.current?.querySelector('button')?.focus()}
          }}/>
        {query.length>0&&<button type="button" aria-label={w('Очистити','Очистить','Clear','ניקוי')} onClick={()=>{type('');input.current?.focus()}}><X/></button>}
      </div>
      {list?.length?<nav className="orb-lineup" aria-label={w('Кімнати','Комнаты','Rooms','חדרים')}>
        <button type="button" data-suite="all" aria-pressed={!picked&&!pins||!!query.length} onClick={()=>{type('');onlyPins(false);pick(undefined)}}><Grid2X2/>{all}</button>
        {!scene&&(quick.shortcuts.length>0||pins)&&<button type="button" data-suite="pinned" aria-pressed={pins&&!query.length}
          onClick={()=>{type('');pick(undefined);onlyPins(true)}}>{w('Закріплені','Закреплены','Pinned','נעוצים')} · {quick.shortcuts.length}</button>}
        {rooms.map(({id,name,Icon},i)=>list.some(app=>app.area===id)&&<button type="button" key={id}
          data-suite={id} aria-pressed={picked===id&&!query.length} onClick={()=>{type('');onlyPins(false);pick(id);if(wide&&spatial&&here!==id)travel(id)}}
          style={{'--neon':colours[i]} as CSSProperties}><Icon/>{name}</button>)}
      </nav>:null}
      {scene&&filtered?<Gallery key={picked} aim={target} seat={ids.indexOf(picked!)} apps={filtered} quick={quick} stage={stage} launch={launch} sound={sound}/>:
      <div ref={results} className="orb-shelf" aria-live="polite">
        {list===undefined?<LoaderCircle className="cw-spin"/>:!list?.length?<button className="orb-action" onClick={reload}>
          {w('Повторити перевірку доступу','Повторить проверку доступа','Check access again','בדיקת גישה חוזרת')}</button>:
        !filtered?.length?<p>{w('Нічого не знайдено','Ничего не найдено','No apps found','לא נמצאו יישומים')}</p>:
        rooms.map(({id,name,Icon},i)=>{
          const matches=filtered.filter(app=>app.area===id)
          if(!matches.length)return null
          return <section key={id} style={{'--neon':colours[i]} as CSSProperties}>
            {(!picked||!!query.length)&&<h3><Icon aria-hidden/>{name}</h3>}
            <div className="orb-keys">{matches.map(item=>{
              const {page}=item,Mark=icon(page.id)
              return <div className="orb-app-key" key={page.href}>
                <button type="button" data-work-app={page.id} data-guide={page.id===target?.id||undefined} onClick={()=>launch(item)}>
                <span><Mark aria-hidden/></span><bdi>{ui(page.name)}</bdi>{!quick.status(page.id)&&<ArrowUpRight aria-hidden/>}
                </button><AppPin app={item} quick={quick}/>
              </div>
            })}</div>
          </section>
        })}
      </div>}
    </div>
  </OrbitWindow>
}
