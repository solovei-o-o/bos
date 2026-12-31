'use client'
import {useLayoutEffect,useRef,useState} from 'react'
import {ChevronDown} from 'lucide-react'
import {serverSeat} from '../../lib/server-seat'
import type {Page} from '../../lib/team-navigation'
import {standingsPath,taskControl} from '../../lib/assistant'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {queueName} from './payables/copy'
import {openLink} from './tools'

const short:Record<string,string>={plan:'Завдання',finance:'Запити',wallets:'Обіг TRC20',staff:'Команда',
  'core-planning':'Плани й звіти','core-finance':'Фінансовий облік',insights:'Аналіз трафіку'}
export function Sections({pages,page,monitor,pane,reports,ledger,consultations}:{pages:Page[];page:Page;monitor:boolean;pane:string;reports:boolean;ledger?:boolean;consultations?:number}){
  const parent=page.parent??page.id
  const children=pages.filter(p=>p.parent===parent&&!p.contextual)
  const home=pages.find(p=>p.id===parent)!
  const tabs=[home,...children].map(p=>({id:p.id,label:ui(short[p.id]??p.name),href:p.href}))
  if(parent==='finance'&&reports)tabs.splice(1,0,{id:'payables',label:queueName(),href:'/crm?view=finance&show=payables'},
    {id:'reports',label:t('trBook'),href:'/crm?view=finance&show=reports'})
  if(parent==='finance'&&ledger)tabs.unshift({id:'ledger',label:'bOS Finance',href:'/crm?view=finance&show=ledger'})
  if(parent==='plan'){
    tabs.splice(1,0,...(monitor?[{id:'control',label:t('progressWatch'),href:taskControl}]:[]),
      {id:'standings',label:t('sprintRank'),href:standingsPath})
  }
  const selected=pane==='payables'&&!reports?'finance':pane||page.id
  const [expanded,expand]=useState(false)
  const rail=useRef<HTMLElement>(null),toggle=useRef<HTMLButtonElement>(null)
  const [visible,show]=useState<string[]>()
  const label=(tab:typeof tabs[number])=>tab.label+(tab.id==='consultations'&&consultations?' · '+consultations:'')
  const compact=serverSeat&&parent==='finance'&&tabs.length>5
  const preferred=compact?['ledger','finance','payables','reports','flexcard']:tabs.map(t=>t.id)
  const primary=(id:string)=>!serverSeat||id===selected||(visible||preferred).includes(id)
  const additional=tabs.filter(tab=>!primary(tab.id))
  const signature=JSON.stringify(tabs.map(t=>[t.id,label(t)]))
  const more=ui('Ще'),less=ui('Згорнути')
  // An active section must stay on the first row in a split Codex window.
  // Read rendered widths with the user's font, language and zoom. Measure
  // only on resize, navigation or font changes, never on a new work event.
  useLayoutEffect(()=>{
    expand(false)
    const nav=rail.current
    if(!nav)return
    if(!serverSeat){
      const node=nav.querySelector('button[aria-current]')
      if(!node)return
      const rect=node.getBoundingClientRect(),box=nav.getBoundingClientRect()
      if(rect.left<box.left||rect.right>box.right)nav.scrollLeft+=rect.left-box.left-(box.width-rect.width)/2
      return
    }
    let disposed=false,lastWidth=0,widths=new Map<string,number>(),moreWidth=0
    const measure=()=>{
      if(disposed||!nav.isConnected)return
      const size=document.createElement('span')
      size.className='section-ruler'
      size.ariaHidden='true'
      size.inert=true
      const sample=(text:string)=>{
        const node=document.createElement('button')
        node.type='button'
        node.textContent=text
        size.appendChild(node)
        return node
      }
      const samples=tabs.map(t=>[t.id,sample(label(t))] as const)
      const choices=[sample(more+' '+tabs.length),sample(less+' '+tabs.length)]
      nav.appendChild(size)
      widths=new Map(samples.map(([id,n])=>[id,Math.ceil(n.getBoundingClientRect().width)]))
      moreWidth=Math.max(...choices.map(n=>Math.ceil(n.getBoundingClientRect().width)))+21
      size.remove()
      lastWidth=0
      fit()
    }
    const fit=()=>{
      const width=nav.clientWidth
      if(!width||lastWidth===width||disposed)return
      lastWidth=width
      const gap=parseFloat(getComputedStyle(nav).columnGap)||0
      const cost=(id:string)=>(widths.get(id)||0)+gap
      const active=widths.has(selected)?selected:home.id
      const all=[...new Set([active,home.id,...preferred])]
      let shown:string[]=[]
      if(all.length===tabs.length&&all.reduce((total,id)=>total+cost(id),-gap)<=width)shown=all
      else{
        let left=width-moreWidth
        for(const id of all){
          if(shown.length&&cost(id)>left)continue
          shown.push(id)
          left-=cost(id)
        }
      }
      show(last=>last?.join(' ')===(shown.join(' '))?last:shown)
    }
    measure()
    const observer=new ResizeObserver(fit)
    observer.observe(nav)
    void document.fonts?.ready.then(measure)
    return ()=>{disposed=true;observer.disconnect()}
  },[selected,signature,parent,compact,less,more,home.id])
  if(tabs.length<2)return null
  const item=(tab:typeof tabs[number])=><button key={tab.id} type="button" aria-current={tab.id===selected?'page':undefined}
      data-atr={tab.id==='reports'?'reports':tab.id==='finance'?'requests':undefined} title={label(tab)}
      data-section={tab.id} data-work-jump={tab.id} onClick={()=>openLink(tab.href)}>{label(tab)}</button>
  const revealing=expanded&&additional.length>0
  return <nav className="ym-sections" ref={rail} aria-label={ui(home.name)} data-expanded={revealing||undefined}
    onKeyDown={e=>{
      if(revealing&&e.key==='Escape'){
        e.preventDefault();e.stopPropagation();expand(false);toggle.current?.focus({preventScroll:true})
      }
    }}>
    {tabs.filter(tab=>primary(tab.id)).map(item)}
    {additional.length>0&&<button ref={toggle} type="button" data-bos={compact?'more-finance':'more-sections'} aria-expanded={revealing}
      className="show-sections" onClick={()=>expand(!expanded)}>{revealing?less:more}<span>{additional.length}</span><ChevronDown size={15} aria-hidden/></button>}
    {revealing&&<div className="extra-sections">{additional.map(item)}</div>}
  </nav>
}
