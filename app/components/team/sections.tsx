'use client'
import {useEffect,useRef} from 'react'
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
  const rail=useRef<HTMLElement>(null)
  useEffect(()=>{
    const node=rail.current?.querySelector('button[aria-current]')
    if(!node||!rail.current)return
    const bounds=node.getBoundingClientRect(),box=rail.current.getBoundingClientRect()
    if(bounds.left<box.left||bounds.right>box.right)rail.current.scrollLeft+=bounds.left-box.left-(box.width-bounds.width)/2
  },[selected])
  if(tabs.length<2)return null
  return <nav className="ym-sections" ref={rail} aria-label={ui(home.name)}>
    {tabs.map(tab=><button key={tab.id} type="button" aria-current={tab.id===selected?'page':undefined}
      data-atr={tab.id==='reports'?'reports':tab.id==='finance'?'requests':undefined}
      data-section={tab.id} data-work-jump={tab.id} onClick={()=>openLink(tab.href)}>{tab.label}{tab.id==='consultations'&&consultations?' · '+consultations:''}</button>)}
  </nav>
}
