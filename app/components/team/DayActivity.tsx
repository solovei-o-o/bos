import {useEffect} from 'react'
import {Activity,ArrowUpRight,Boxes,Settings2,Sparkles,RefreshCw} from 'lucide-react'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {useWorkPulse,placeOf} from '../../lib/work-pulse'
import {followWorkspace} from '../../lib/workspace-sync'
import {officeRoutes,showSidecar} from '../../lib/server-seat'
import {canNavigate} from './tools'
import {script} from './space/script'
import {t} from './astra-text'

// The card is a smaller view of the same ledger as Dot and Cloud 3D.
// A held count is never displayed as an online indicator.
export function DayActivity({team,member,customize}:{team:boolean;member:string;customize:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  const {data,unavailable,retry}=useWorkPulse(true,member,team)
  useEffect(followWorkspace,[])
  const label=team?w('Дії команди','Действия команды','Team activity','פעילות הצוות'):
    w('Мої дії','Мои действия','My activity','הפעילות שלי')
  const launch=w('Відкрити журнал у 3D','Открыть журнал в 3D','View activity in 3D','הצגת פעילות בתלת ממד')
  const together=w('Чат із Dot та 3D','Чат с Dot и 3D','Dot chat and 3D','שיחה עם Dot ותלת ממד')
  const {line}=script(w)
  const fmt=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  return <section className="bos-day-now" aria-label={label} data-seat-activity={data?.totals.scope??(unavailable?'retry':'loading')}>
    <header>
      <Activity size={16} aria-hidden/><strong>{label}</strong>
      <span>{w('За годину','За час','Past hour','בשעה האחרונה')}</span>
      {data&&<b data-seat-total={data.totals.total}>{data.totals.total}</b>}
      <button type="button" className="ym-icon" onClick={customize} title={t('homeDashboard')} aria-label={t('homeDashboard')}><Settings2 size={16}/></button>
    </header>
    {unavailable?<button type="button" className="ym-link" onClick={retry}><RefreshCw size={15}/>{t('gdAgain')}</button>
      :!data?<div className="bos-day-skeleton" aria-busy="true"><i/><i/></div>
      :data.recent.length?<ol>{data.recent.slice(0,3).map(item=>{
        const {name,Icon,message,origin}=line(item)
        const dot=placeOf(item)==='dot'
        const Mark=dot?Sparkles:Icon
        return <li key={item.seq} title={origin} data-agent={dot}>
          <Mark size={16} aria-hidden/><bdi>{name}</bdi><span>{message}</span>
          <time dateTime={new Date(item.at).toISOString()} dir="ltr">{fmt.format(item.at)}</time>
        </li>
      })}</ol>:<p>{w('За останню годину дій ще не було.','За последний час действий ещё не было.','No activity in the past hour.','אין עדיין פעילות בשעה האחרונה.')}</p>}
    <footer>
      <button type="button" className="ym-btn" data-bos="day-chat"
        onClick={()=>showSidecar('dot',undefined,true)}><Sparkles size={16}/>{together}</button>
      <button type="button" className="ym-link" data-bos="day-log" aria-label={launch} title={launch}
        onClick={()=>{if(canNavigate())location.assign(officeRoutes.activity)}}><Boxes size={16}/>
        {w('Повтор у 3D','Повтор в 3D','3D replay','הילוך חוזר בתלת ממד')}<ArrowUpRight size={14}/></button>
    </footer>
  </section>
}
