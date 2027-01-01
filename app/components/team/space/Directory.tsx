import {useDraftField} from '../../useDraftField'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,Search,X} from 'lucide-react'
import {groups,groupLabels,type Page} from '../../../lib/team-navigation'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {ui} from '../../i18n/interface'

export function Directory({pages,active,badges,onClose,onOpen}:{pages:Page[];active?:string;badges:Record<string,number>;onClose:()=>void;onOpen:(page:Page)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [term,setTerm]=useState('')
  const input=useDraftField<HTMLInputElement>(term)
  const w=words(useI18n().locale)
  const title=w('Усі розділи','Все разделы','All sections','כל המחלקות')
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    el.querySelector('input')?.focus({preventScroll:true})
    return ()=>el.close()
  },[])
  const terms=term.toLocaleLowerCase().trim().split(/\s+/)
  const shown=pages.filter(p=>p.id!=='space'&&terms.every(key=>[ui(p.name),p.tags,p.name,p.id,ui(groupLabels[p.group])].join(' ').toLocaleLowerCase().includes(key)))
  function choose(page:Page){dialog.current?.close();onClose();onOpen(page)}
  return <dialog className="b3-finder" ref={dialog} aria-label={title} onCancel={onClose} onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <div>
      <header><strong>{title}</strong><button type="button" onClick={onClose} aria-label={ui('Закрити')}><X/></button></header>
      <label><Search/><input type="search" autoComplete="off" ref={input} onChange={e=>setTerm(e.currentTarget.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&term===e.currentTarget.value&&shown.length)choose(shown[0])}}
        placeholder={w('Знайти, що відкрити','Найти раздел','Find a section','חיפוש מחלקה')}/></label>
      <div className="b3-results">{groups.map(g=>{
        const subset=shown.filter(p=>p.group===g)
        return subset.length?<section key={g}><h3>{ui(groupLabels[g])}</h3>
          {subset.map(p=><button key={p.id} data-room={p.id} aria-current={p.id===active?'page':undefined} onClick={()=>choose(p)} type="button">
            <span>{ui(p.name)}</span>{badges[p.id]>0&&<b>{badges[p.id]}</b>}<ArrowUpRight/>
          </button>)}</section>:null
      })}
      {!shown.length&&<p role="status">{ui('Нічого не знайдено')}</p>}</div>
    </div>
  </dialog>
}

// Work areas may differ between roles. Focus the actual destination, then
// its parent or group. Never synthesize a URL for a hidden page.
export function seatFor(p:Page,stops:{id:string;links:{page:string}[]}[]){
  const direct=stops.findIndex(s=>s.id===p.id)
  if(direct>=0)return direct
  const linked=stops.findIndex(s=>s.links.some(d=>d.page===p.id))
  if(linked>=0)return linked
  const names=({sales:['service','plan'],money:['finance','plan'],ads:['traffic','plan'],delivery:['plan','workspace'],
    people:['team','chat','profile'],tools:['connect','suite'],personal:['workspace','assistant']} as const)[p.group]
  for(const id of [p.parent,...names]){const i=stops.findIndex(s=>s.id===id);if(i>=0)return i}
  return 0
}
