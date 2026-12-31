'use client'
import {useState} from 'react'
import {ArrowUpRight} from 'lucide-react'
import {localizedNumber,ui} from '../i18n/interface'
import {State,useLoad,type Desk} from './tools'

const count=localizedNumber({maximumFractionDigits:0})
type Figures=Array<[string,number|undefined,string]>
function Figures({values}:{values:Figures}){
  return <div className="ya-figures">{values.map(([name,value,href])=>
    <a key={name} href={href}><small>{ui(name)}</small><strong>{value!=null?count.format(value):'—'}</strong></a>
  )}</div>
}

type Report={startDate:string;endDate:string;coverageStartedAt:string
  daily:{date:string;visits:number;submitted:number}[]
  campaigns:{visits:number;submitted:number;confirmedFromSubmitted:number}[]}
const names:Record<string,string>={meta:'Meta Ads',chatgpt:'ChatGPT Ads',google:'Google Ads'}
function Advertising({channels,personal}:{channels:string[];personal:boolean}){
  const [chosen,choose]=useState<string>()
  const channel=chosen===undefined||chosen&&!channels.includes(chosen)?channels[0]??'':chosen
  const scope=channel?'&channel='+encodeURIComponent(channel):''
  const href='/buyer?view=insights'+(scope||'&personal=1')
  const query=useLoad<Report>('/api/leadgen/buying/campaign-performance?days=7'+scope,60000)
  const d=query.data
  const peak=Math.max(1,...(d?.daily??[]).map(day=>day.visits))
  const total=d?.campaigns.reduce((sum,c)=>({
    visits:sum.visits+c.visits,submitted:sum.submitted+c.submitted,qualified:sum.qualified+c.confirmedFromSubmitted,
  }),{visits:0,submitted:0,qualified:0})
  return <section className="ym-card ym-stack ya-highlight">
    <div className="ym-between ym-wrap"><h2>{ui('Трафік за 7 днів')}</h2>
      {channels.length+Number(personal)>1&&<select aria-label={ui('Traffic source')} value={channel} onChange={e=>choose(e.target.value)}>
        {channels.map(c=><option key={c} value={c}>{names[c]||c}</option>)}
        {personal&&<option value="">{ui('My sources')}</option>}
      </select>}
    </div>
    <State query={query}/>
    {total&&d&&<>
      <Figures values={[[ui('Visits'),total.visits,href],[ui('Leads'),total.submitted,href],[ui('Qualified'),total.qualified,href]]}/>
      <a className="ya-day-chart" dir="ltr" href={href} aria-label={ui('Аналіз трафіку')}>
        {d.daily.map(day=><span key={day.date} title={day.date+' · '+count.format(day.visits)}>
          <i style={{height:Math.max(3,day.visits/peak*100)+'%'}}/><small>{day.date.slice(-2)}</small></span>)}
      </a>
      <div className="ym-between ym-wrap">
        <small>{ui('Visits')} · UTC</small>
        <a className="ym-link" href={href}>{ui('Аналіз трафіку')}<ArrowUpRight size={15}/></a>
      </div>
      {d.coverageStartedAt.slice(0,10)>d.startDate&&<small>{ui('Дані за частину періоду.')}</small>}
    </>}
  </section>
}

function CallQueue(){
  const query=useLoad<{stats:{work:number;callbacksToday:number;overdueCallbacks:number}}>('/api/leadgen/manager-desk?tab=work&scope=all',60000)
  const s=query.data?.stats
  return <section className="ym-card ym-stack">
    <div className="ym-between ym-wrap"><h2>{ui('Черга дзвінків')}</h2><small>{ui('Los Angeles')}</small></div>
    <State query={query}/>
    {s&&<Figures values={[
      ['Потрібна дія',s.work,'/manager?tab=work&scope=all'],['Передзвони сьогодні',s.callbacksToday,'/manager?tab=callbacks&period=today&scope=all'],
      ['Прострочені',s.overdueCallbacks,'/manager?tab=callbacks&period=overdue&scope=all'],
    ]}/>}
  </section>
}

function Operations({worker}:{worker:boolean}){
  const view=worker?'jobs&jobView=open':'partners'
  const query=useLoad<{totals:{openJobs:number;leads:number;activePartners:number};projects:{active:boolean}[]}>('/api/leadgen/ops?view='+view,60000)
  const data=query.data,href='/operations?tab='+(worker?'jobs':'partners')
  return <section className="ym-card ym-stack">
    <h2>{ui(worker?'Виїзні роботи':'Партнери')}</h2>
    <State query={query}/>
    {data&&<Figures values={[
      ['Активні проєкти',data.projects.filter(p=>p.active).length,href],
      ...worker?[['Відкриті роботи',data.totals.openJobs,href] as Figures[number]]:
        [['Активні джерела',data.totals.activePartners,href],['Заявки',data.totals.leads,'/operations?tab=leads']] as Figures,
    ]}/>}
  </section>
}

function Services(){
  const query=useLoad<{tools:{active:boolean;category:string}[]}>('/api/leadgen/technical/tools',120000)
  const tools=query.data?.tools,href='/tech?tab=tools'
  return <section className="ym-card ym-stack">
    <h2>{ui('Технічні сервіси')}</h2><State query={query}/>
    {tools&&<Figures values={[
      ['Active',tools.filter(t=>t.active).length,href],['Призупинено',tools.filter(t=>!t.active).length,href],
      ['Категорії',new Set(tools.map(t=>t.category)).size,href],
    ]}/>}
  </section>
}

// Reuse each role's scoped, unpaginated totals. Never infer counts from one page of leads.
export function DaySummary({desk}:{desk:Desk}){
  if(desk.monitor)return null
  if(desk.role==='manager')return <CallQueue/>
  if(desk.role==='worker'||desk.role==='affiliate_manager')return <Operations worker={desk.role==='worker'}/>
  if(desk.role==='tech')return <Services/>
  if(desk.role==='finance')return <section className="ym-card ym-stack">
    <h2>{ui('Фінансові запити')}</h2>
    <Figures values={[
      ['На погодженні',desk.finance?.pending,'/crm?view=finance&filter=pending'],
      ['Без звірки',desk.finance?.unmatched,'/crm?view=finance&filter=unpaid'],
      ['Звірено',desk.finance?.matched,'/crm?view=finance&filter=matched'],
    ]}/>
    <a className="ym-link" href="/crm?view=wallets">{ui('Обіг TRC20')}<ArrowUpRight size={15}/></a>
  </section>
  return desk.buyer&&!desk.full?<Advertising channels={desk.buying} personal={desk.personal}/>:null
}
