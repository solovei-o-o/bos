import {useCallback,useContext,useEffect,useMemo} from 'react'
import {CalendarDays,ChevronRight,MessageCircle} from 'lucide-react'
import {dayOffset,kyivDay} from '../../lib/team'
import {zonedTime} from '../../lib/team-calendar'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {clockText} from '../team/tools'
import {ServiceFeed} from './Signal'
import {transport,usePolling} from './common'
import './agenda.css'

type Contact={starts:string;desk:string;id:string;name:string;mine:boolean;booking?:boolean}
type Range={items:Contact[];more:boolean}
const send=transport('clients')

export function useFollowUps(from:string,to:string){
  const feed=useContext(ServiceFeed)
  const read=useCallback((signal:AbortSignal)=>send<Range>('agenda',{
    from:zonedTime(from+'T00:00:00'),end:zonedTime(dayOffset(to,1)+'T00:00:00')
  },signal),[from,to])
  const enabled=!!feed
  const {data,refresh,error}=usePolling(read,15000,enabled)
  useEffect(()=>{
    if(!enabled)return
    const change=()=>refresh()
    window.addEventListener('bos:service-updated',change)
    return ()=>window.removeEventListener('bos:service-updated',change)
  },[enabled,refresh])
  const available=enabled&&!error&&data
  const groups=useMemo(()=>{
    const map=new Map<string,Contact[]>()
    if(available)for(const item of available.items){
      const date=kyivDay(new Date(item.starts)),rows=map.get(date)
      if(rows)rows.push(item)
      else map.set(date,[item])
    }
    return map
  },[available])
  return {count:(day:string)=>groups.get(day)?.length??0,
    day:(day:string)=>groups.get(day)??[],
    refresh,error:enabled&&!!error,loading:enabled&&!error&&!data,more:available&&available.more,feed}
}
type Schedule=ReturnType<typeof useFollowUps>
const href=(o:Contact)=>'/crm?view=service&case='+o.id
export function TodayContacts({today}:{today:string}){
  const w=words(useI18n().locale)
  const a=useFollowUps(today,today),rows=a.day(today)
  if(!a.feed||!rows.length)return null
  const next=rows.find(m=>m.starts>=new Date().toISOString())??rows[0]
  return <div className="bc-today" data-bs="day-contacts">
    <button type="button" className="bc-day-next" onClick={()=>a.feed?.open(href(next))} data-bs="day-conversation">
      <span><MessageCircle size={16}/></span>
      <span><b>{w('Контакти на сьогодні','Контакты на сегодня','Customer follow-ups today','מעקב לקוחות היום')} · {rows.length}{a.more?'+' : ''}</b>
        <small>{clockText(next.starts)} · {next.desk} · {w('За Києвом','По Киеву','Kyiv time','שעון קייב')}</small></span>
      <ChevronRight size={15}/>
    </button>
    <button type="button" className="ym-btn" data-bs="day-schedule" onClick={()=>a.feed?.open('/crm?view=calendar&day='+today)}>
      <CalendarDays size={15}/>{w('Календар','Календарь','Calendar','יומן')}
    </button>
  </div>
}
export function ContactAgenda({schedule:a,day}:{schedule:Schedule;day:string}){
  const w=words(useI18n().locale)
  const rows=a.day(day)
  if(!a.feed)return null
  if(a.error)return <button onClick={a.refresh} className="ym-btn" type="button">
    {w('Перевірити контакти ще раз','Проверить контакты ещё раз','Retry follow-ups','טעינת מעקב מחדש')}</button>
  return <>
    {rows.map(x=><button type="button" className="ym-between ym-agenda bc-agenda" key={x.id+(x.booking?'/booked':'')}
        data-bs="scheduled-contact" data-booked={!!x.booking} onClick={()=>a.feed?.open(href(x))}>
      <span><b>{clockText(x.starts)}</b><bdi>{x.name}</bdi>
        <small>{x.booking?w('Зустріч підтверджено','Встреча подтверждена','Confirmed meeting','פגישה מאושרת'):w('Наступний контакт','Следующий контакт','Customer follow-up','מעקב לקוח')} · {x.desk} · bOS</small></span>
      <MessageCircle size={17}/>
    </button>)}
    {a.more&&<small role="status">{w('Показано перші 500 контактів за період.','Показаны первые 500 контактов за период.',
      'Showing the first 500 follow-ups in this range.','מוצגים 500 המעקבים הראשונים בתקופה.')}</small>}
  </>
}
