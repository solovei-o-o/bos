'use client'
import {ukText} from '../i18n/uk.ts'

import { History,Pause,Play,RefreshCw,Search,X } from 'lucide-react'
import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react'
import { phoneSearchDigits } from '../../lib/phone-search'
import { telnyxPoolPath } from '../../lib/telnyx'
import { normalCeiling,holdDurations,holdReasons,type HoldReason,type NumberPool,type PoolEntry,type LineBudget } from '../../lib/telnyx-holds'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { errorText } from './api'
import { CallTimes } from './call-times'
import type { Api } from './types'
import { Alert,Busy } from './ui'

function useNumbers(){
  const {locale}=useI18n()
  const t=(en:string,ru:string,he:string)=>({uk:ukText(ru),en,ru,he})[locale]
  return {
    t,
    reason:(name:string)=>name==='service'||name==='Maintenance'?t('Maintenance','Обслуживание','תחזוקה')
      :name==='sound'||name==='Audio quality'?t('Audio quality','Качество звука','איכות שמע')
      :name==='resume'?t('Pause lifted','Пауза снята','ההשהיה הוסרה'):'Spam Likely',
    pause:t('Pause outbound','Приостановить исходящие','השהיית שיחות יוצאות'),
    resume:t('Lift pause','Снять паузу','הסרת ההשהיה'),
    log:t('Recent changes','Последние изменения','שינויים אחרונים'),
    refresh:t('Refresh numbers','Обновить номера','רענון מספרים'),
    until:t('Paused until','На паузе до','מושהה עד'),
    days:t('Days','Дней','ימים'),
    span:(n:number)=>t(n===1?'1 day':n+' days',n===1?'1 день':n===3?'3 дня':n+' дней',n===1?'יום אחד':n+' ימים'),
  }
}

function NumberEditor({line,apiClient,onClose,onSaved}:{
  line:PoolEntry;apiClient:Api;onClose:()=>void;onSaved:(result:'changed'|'outdated')=>void
}){
  const {t,reason,pause,resume,until,days:duration,span}=useNumbers()
  const dialog=useRef<HTMLDialogElement>(null)
  const [why,setWhy]=useState<HoldReason>('spam')
  const [days,setDays]=useState<number>(14)
  const [agreed,agree]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const key=useRef('')
  const control=line.control
  const paused=control?.paused
  useLayoutEffect(()=>{
    const modal=dialog.current!
    modal.showModal()
    return ()=>modal.close()
  },[])
  if(!control)return null
  function reset(){
    agree(false)
    setError('')
    key.current=''
  }
  async function change(){
    if(busy||!agreed||!control)return
    setBusy(true);setError('')
    key.current ||= crypto.randomUUID()
    try{
      await apiClient(telnyxPoolPath,{method:'POST',...jsonBody({
        extension:line.extension,number:line.number,agentId:control.agentId,projectId:control.projectId,revision:control.revision,
        days:paused?0:days,reason:paused?'resume':why,requestId:key.current,confirmed:true,
      })})
      onSaved('changed')
    }catch(cause){
      if((cause as {code?:string})?.code==='telnyx_hold_conflict')onSaved('outdated')
      else {setError(errorText(cause));setBusy(false);agree(false)}
    }
  }
  const cancel=t('Cancel','Отмена','ביטול')
  return <dialog className="admin-account-editor np-editor" ref={dialog} aria-labelledby="np-title"
    onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
    <header><h2 id="np-title">{paused?resume:pause}</h2>
      <button type="button" className="lr-secondary admin-icon-action" disabled={busy} onClick={onClose}
        aria-label={t('Close','Закрыть','סגירה')}><X size={16}/></button></header>
    <section>
      <div><strong><bdi dir="ltr">{line.number}</bdi></strong>
        <p><bdi>{line.manager}</bdi> · <bdi>{line.desk}</bdi></p></div>
      {paused&&line.outboundPause?<div>{reason(line.outboundPause.reason)} · {until}<CallTimes at={line.outboundPause.until}/></div>:
        <div className="np-selection">
          <label>{t('Reason','Причина','סיבה')}
            <select value={why} disabled={busy} onChange={e=>{reset();setWhy(e.target.value as HoldReason)}}>
              {holdReasons.map(r=><option key={r} value={r}>{reason(r)}</option>)}
            </select>
          </label>
          <label>{duration}
            <select value={days} disabled={busy} onChange={e=>{reset();setDays(Number(e.target.value))}}>
              {holdDurations.map(n=><option value={n} key={n}>{n}</option>)}
            </select>
          </label>
        </div>}
      <p>{paused?t('The number returns to the usual routing rules. Existing limits still apply.',
        'Номер вернётся в обычную ротацию. Действующие лимиты сохранятся.',
        'המספר יחזור לכללי הניתוב הרגילים. המגבלות הקיימות יישמרו.'):
        t('Incoming calls and ongoing conversations stay unchanged. Pinned contacts wait for this number. The pause expires automatically.',
          'Входящие и текущие разговоры сохранятся. Закреплённые лиды будут ждать этот номер. Пауза закончится автоматически.',
          'שיחות נכנסות ושיחות פעילות יימשכו כרגיל. לידים המשויכים למספר ימתינו לו. ההשהיה תסתיים אוטומטית.')}</p>
      <label className="np-ack"><input type="checkbox" checked={agreed} onChange={e=>agree(e.target.checked)} disabled={busy}/>
        <span>{paused?resume:pause} · <bdi dir="ltr">{line.number}</bdi>{!paused&&<> · {span(days)}</>}</span>
      </label>
      {error&&<Alert error>{error}</Alert>}
      <footer>
        <button type="button" className="lr-secondary" disabled={busy} onClick={onClose}>{cancel}</button>
        <button type="button" className="lr-primary" disabled={busy||!agreed} onClick={()=>void change()}>{paused?resume:pause}</button>
      </footer>
    </section>
  </dialog>
}

function needsAttention({budget}:PoolEntry){
  return !!budget?.recentFault || budget?.reason==='errors'||budget?.reason==='quality'&&budget.attempts>=15
}

function RecentActivity({budget}:{budget:LineBudget}){
  const {t}=useNumbers(),{locale}=useI18n()
  const [visible,show]=useState(false)
  if(!budget.recent?.length)return null
  const title=t('Daily activity · 14 full days in LA','По дням · 14 полных дней в ЛА','פעילות יומית · 14 ימים מלאים בלוס אנג׳לס')
  const day=visible?new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',timeZone:'UTC'}):null
  return <details className="np-activity" onToggle={event=>show(event.currentTarget.open)}>
    <summary>{title}</summary>
    {day&&<>
      <table aria-label={title}>
        <thead><tr>
          <th scope="col">{t('Day','День','יום')}</th>
          <th scope="col">{t('Calls','Звонки','שיחות')}</th>
          <th scope="col">{t('Unique','Номера','יעדים')}</th>
          <th scope="col">{t('Replies','Ответы','מענה')}</th>
          <th scope="col">{t('Errors','Сбои','תקלות')}</th>
        </tr></thead>
        <tbody>{[...budget.recent].reverse().map(row=><tr key={row.date}>
          <th scope="row"><time dateTime={row.date}>{day.format(new Date(row.date+'T00:00:00Z'))}</time></th>
          <td><span className="np-volume" aria-hidden="true"><i style={{width:Math.min(row.attempts/normalCeiling*100,100)+'%'}}/></span>{row.attempts}</td>
          <td>{row.recipients}</td>
          <td>{row.connections}</td>
          <td data-warn={row.attempts>=10&&row.errors*5>=row.attempts}>{row.errors}</td>
        </tr>)}</tbody>
      </table>
      <small>{t(
        'Only days with outbound calls are shown. Unique counts distinct recipients per day, excluding technical failures. Replies include confirmed conversations or connections of at least 30 seconds, excluding known voicemail.',
        'Показаны дни с исходящими. В «Номерах» каждый получатель учитывается один раз за день, технические ошибки исключены. В ответах считаем подтверждённые разговоры или соединения от 30 секунд без отметки автоответчика.',
        'מוצגים רק ימים עם שיחות יוצאות. כל מספר יעד נספר פעם ביום. מענה כולל שיחה מאושרת או חיבור של 30 שניות לפחות, ללא תא קולי מסומן.'
      )}</small>
    </>}
  </details>
}

function NumberLimit({line,apiClient,refresh,onCalls}:{line:PoolEntry;apiClient:Api;refresh:(message:string)=>void;onCalls:(number:string)=>void}){
  const {t}=useNumbers(),{budget,control}=line
  const [limit,choose]=useState(budget?.ceiling??normalCeiling)
  const [busy,saving]=useState(false),[error,warn]=useState('')
  const key=useRef('')
  if(!budget||!control)return null
  if(line.rotationOnly)return <details className="np-budget">
    <summary>
      <strong>{t('No CRM limit','Без лимита CRM','ללא הגבלת CRM')}</strong>
      <span>{t('Today','Сегодня','היום')} LA · <bdi>{budget.used}</bdi></span>
      <span>{t('Last 60 min','За 60 мин','60 דקות אחרונות')} · <bdi>{budget.hourlyUsed}</bdi></span>
      {needsAttention(line)&&<span className="admin-pill" data-tone="warn">{t('Review calls','Проверить звонки','בדיקת שיחות')}</span>}
    </summary>
    <div className="np-review">
      <button type="button" onClick={()=>onCalls(line.number)}
        aria-label={t('View calls','Смотреть звонки','הצגת שיחות')+' · '+line.number}>
        <History size={15} aria-hidden="true"/>{t('View calls','Смотреть звонки','הצגת שיחות')}
      </button>
    </div>
    <RecentActivity budget={budget}/>
  </details>
  const field=t('Daily limit','Лимит на день','מגבלה יומית')
  const cap=t('Daily ceiling','Потолок в день','תקרה יומית')
  const actual=budget.ceiling===20&&limit>20?30:Math.min(limit,budget.step)
  const capacity=Math.max(0,Math.min(budget.limit-budget.used,budget.hourlyLimit-budget.hourlyUsed))
  const outbound=!control.paused&&!line.outboundPause&&!line.inboundOnly
  const next=budget.next
  const updated=limit!==budget.ceiling
  const hint={
    new:t('Starting limit. No complete days with calls yet.','Стартовый лимит. Ещё нет полных дней со звонками.','מגבלה התחלתית. אין עדיין ימים מלאים עם שיחות.'),
    inactive:t('Limit adjusted after low activity or a break.','Лимит пересчитан после низкой активности или перерыва.','המגבלה עודכנה לאחר פעילות מועטה או הפסקה.'),
    errors:t('Check the line for failed calls. Increases are on hold.','Много ошибок связи. Повышение остановлено, проверьте линию.','יש לבדוק תקלות בקו. העלאת המגבלה הושהתה.'),
    quality:t('Too few calls connected. Check call results.','Мало ответов. Проверьте результаты звонков.','מעט שיחות נענו. בדקו את תוצאות השיחות.'),
    volume:t('Not enough activity to increase yet.','Пока недостаточно звонков для повышения.','עדיין אין מספיק פעילות להעלאה.'),
    pace:t('Limit grows gradually with regular calls and answers.','Лимит растёт постепенно при регулярных звонках и ответах.','המגבלה גדלה בהדרגה עם שיחות ומענה סדירים.'),
    steady:t('Regular limit reached.','Достигнут рабочий максимум.','הושגה המגבלה הרגילה.'),
  }[budget.reason]
  async function save(){
    if(busy||!control||!budget||limit===budget.ceiling)return
    saving(true);warn('');key.current ||= crypto.randomUUID()
    try{
      await apiClient(telnyxPoolPath,{method:'POST',...jsonBody({action:'limit',number:line.number,extension:line.extension,
        projectId:control.projectId,agentId:control.agentId,revision:budget.revision,requestId:key.current,limit,confirmed:true})})
      refresh(cap+' · '+line.number+' · '+limit)
    }catch(cause){
      if((cause as {code?:string})?.code==='telnyx_limit_changed'){
        refresh(t('Limit changed. Check the latest settings.','Лимит изменился. Проверьте обновлённые данные.','המגבלה השתנתה. בדקו את הנתונים העדכניים.'))
      }else{warn(errorText(cause));saving(false)}
    }
  }
  return <details className="np-budget">
    <summary aria-label={field+' · '+line.number}>
      <strong>{field}</strong> · <bdi>{budget.used} / {budget.limit}</bdi> LA
      {budget.ceiling===20&&<span className="admin-pill">{t('Low volume','Щадящий режим','נפח נמוך')}</span>}
      <span>{t('Last 60 min','За 60 мин','60 דקות אחרונות')} · <bdi>{budget.hourlyUsed} / {budget.hourlyLimit}</bdi></span>
      {outbound&&<span className="admin-pill" data-tone={capacity?'default':'warn'}>
        {t('Available now','Доступно сейчас','זמין כעת')} · {capacity}
      </span>}
      {needsAttention(line)&&<span className="admin-pill" data-tone="warn">{budget.recentFault
        ?t('Recent errors','Ошибки за час','שגיאות בשעה האחרונה')
        :t('Review calls','Проверить звонки','בדיקת שיחות')}</span>}
    </summary>
    <div className="np-review">
      {budget.recentFault&&<span>
        {t('Technical errors in recent calls over the last hour','Ошибки в последних вызовах за час','תקלות בשיחות האחרונות בשעה האחרונה')}
        {' · '}<bdi dir="ltr">{budget.recentFault.failed} / {budget.recentFault.total}</bdi>
      </span>}
      <button type="button" className="lr-secondary" onClick={()=>onCalls(line.number)}
        aria-label={t('View calls','Смотреть звонки','הצגת שיחות')+' · '+line.number}>
        <History size={15} aria-hidden="true"/>{t('View calls','Смотреть звонки','הצגת שיחות')}
      </button>
    </div>
    <div className="np-change">
      <div>
        {outbound&&budget.reviewAt&&<small className="np-next">
          {t('Check regular calls again from','Проверить обычные исходящие с','בדיקת שיחות רגילות מחדש החל מ־')}{' '}
          <CallTimes at={budget.reviewAt}/>
        </small>}
        <strong>{t('Automatic limit','Автолимит','מגבלה אוטומטית')} · <bdi>{budget.step} / {normalCeiling}</bdi></strong>
        <meter min={0} max={normalCeiling} value={budget.step} aria-label={t('Automatic limit','Автолимит','מגבלה אוטומטית')}/>
        <small>{control.paused?t('Paused. Only reductions are available.','Номер на паузе. Можно только снизить потолок.','בהשהיה. ניתן להקטין בלבד.'):hint}</small>
        {outbound&&budget.ceiling<=budget.step&&budget.ceiling<normalCeiling?
          <small>{t('A manual ceiling limits this number.','Действует ручной потолок.','מגבלה ידנית חלה על המספר.')}</small>:
          outbound&&next&&<small className="np-next">
            <strong>{t('Next step','Следующая ступень','השלב הבא')} · {next.step}</strong>
            {' · '}{t('qualifying days','подходящих дней','ימים שעומדים בתנאים')} <bdi dir="ltr">{next.credit} / 2</bdi>
            {' · '}{t('minimum full days left','минимум полных дней до повышения','מינימום ימים מלאים שנותרו')} {next.days}
          </small>}
        {!!budget.activeDays&&<small>{t('Last 28 full days in LA','За 28 полных дней по ЛА','28 ימים מלאים בלוס אנג׳לס')} · {t('active days','дней с исходящими','ימים פעילים')} {budget.activeDays} · {t('days meeting criteria','дней для роста','ימים העומדים בתנאים')} {budget.qualifiedDays} · {t('calls','звонков','שיחות')} {budget.attempts} · {t('replies','ответов','מענה')} {budget.connections} · {t('errors','ошибок','שגיאות')} {budget.errors}</small>}
        <small>{t('The CRM sets this limit for regular outbound calls. Incoming calls stay available. Carrier reputation is not connected.','CRM рассчитывает лимит для обычных исходящих. Входящие остаются доступны. Данные оператора о репутации не подключены.','המערכת מחשבת את המגבלה לשיחות יוצאות רגילות. שיחות נכנסות נשארות זמינות. נתוני המוניטין של הספק אינם מחוברים.')}</small>
      </div>
      <div className="np-adjust">
        <label>{cap}
          <select value={limit} disabled={busy} onChange={e=>{choose(Number(e.target.value));key.current='';warn('')}}>
            {Array.from({length:normalCeiling/10-1},(_,i)=>(i+2)*10).map(value=>
              <option key={value} disabled={control.paused&&value>budget.ceiling} value={value}>
                {value===normalCeiling?t('Auto','Авто','אוטומטי')+' · ':''}{value}
              </option>)}
          </select>
        </label>
        <button type="button" className="lr-primary" disabled={busy||!updated} onClick={()=>void save()}>
          {t('Apply','Применить','החלה')}
        </button>
        {updated&&<small role="status">{t('Limit today','Лимит сегодня','מגבלה להיום')} · <bdi dir="ltr">{budget.limit} → {actual}</bdi></small>}
      </div>
    </div>
    <RecentActivity budget={budget}/>
    {error&&<Alert error>{error}</Alert>}
    {budget.log.map(item=><div key={item.revision} className="np-limit-entry">
      <span><bdi>{item.author}</bdi> · {cap} · <bdi dir="ltr">{item.previous} → {item.limit}</bdi></span>
      <CallTimes at={item.at}/></div>)}
  </details>
}

function NumberRow({line,onChange,apiClient,refresh,onCalls}:{line:PoolEntry;onChange:()=>void;apiClient:Api;refresh:(message:string)=>void;onCalls:(number:string)=>void}){
  const {t,reason,pause,resume,until,log,span}=useNumbers()
  const hold=line.outboundPause
  const status=line.inboundOnly?t('Incoming only','Только входящие','נכנסות בלבד'):
    hold?t('Outbound paused','Исходящие на паузе','יוצאות מושהות'):
    line.managed?t('Assigned','Назначен','משויך'):
    line.manager?t('Check assignment','Проверить назначение','בדיקת שיוך'):
    t('In reserve','В резерве','בעתודה')
  return <li className="np-number">
    <div className="np-identity"><strong><bdi dir="ltr">{line.number}</bdi></strong>
      {line.extension&&<small>{t('Ext.','Линия','שלוחה')} <bdi>{line.extension}</bdi></small>}</div>
    <div><bdi>{line.manager||'—'}</bdi><small>{line.desk}</small></div>
    <div>
      <span className="admin-pill" data-tone={hold?'warn':line.managed&&!line.inboundOnly?'good':'default'}>{status}</span>
      {hold&&<small>{reason(hold.reason)} · {until}<CallTimes at={hold.until}/></small>}
    </div>
    <div className="np-action">
      {line.control&&<button type="button" className="lr-secondary" aria-haspopup="dialog" onClick={onChange}
        aria-label={(line.control.paused?resume:pause)+' · '+line.number}>
        {line.control.paused?<Play size={15} aria-hidden="true"/>:<Pause size={15} aria-hidden="true"/>}
        {line.control.paused?resume:pause}</button>}
    </div>
    {line.budget&&<NumberLimit key={line.budget.revision} line={line} apiClient={apiClient} refresh={refresh} onCalls={onCalls}/>}
    {!!line.log?.length&&<details className="np-log">
      <summary><History size={14} aria-hidden="true"/> {log} · {line.log.length}</summary>
      {line.log.map(item=><div key={item.revision}>
        <span><bdi>{item.author}</bdi> · {reason(item.reason)}{item.days>0&&<> · {span(item.days)}</>}</span>
        <CallTimes at={item.at}/></div>)}
    </details>}
  </li>
}

export function AdminNumbers({apiClient,onReview,onCalls}:{apiClient:Api;onReview:()=>void;onCalls:(number:string)=>void}){
  const {t,refresh}=useNumbers()
  const [input,search]=useState('')
  const [data,setData]=useState<NumberPool>()
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [selected,setSelected]=useState<PoolEntry>()
  const [loading,setLoading]=useState(true)
  const [filter,setFilter]=useState('all')
  const load=useCallback((signal?:AbortSignal)=>apiClient<NumberPool>(telnyxPoolPath,{signal})
    .then(result=>{if(!signal?.aborted){setData(result);setError('')}})
    .catch(cause=>{if(!signal?.aborted){setError(errorText(cause));setData(undefined)}})
    .finally(()=>{if(!signal?.aborted)setLoading(false)}),[apiClient])
  useEffect(()=>{
    const c=new AbortController()
    void load(c.signal)
    return ()=>c.abort()
  },[load])
  const refreshList=(message='')=>{
    setNotice(message)
    setSelected(undefined)
    setLoading(true)
    void load()
  }
  const q=input.trim().toLowerCase(),digits=phoneSearchDigits(q)
  const pool=data?.pool??[]
  const matches=pool.filter(line=>!q||[line.number,line.manager,line.extension,line.desk].some(x=>x?.toLowerCase().includes(q))
    ||(digits&&line.number.replace(/\D/g,'').includes(digits)))
  const groups=[
    {id:'all',label:t('All numbers','Все номера','כל המספרים'),rows:matches},
    {id:'assigned',label:t('Assigned','Назначены','משויכים'),rows:matches.filter(l=>l.managed)},
    {id:'full',label:t('At limit','Лимит исчерпан','המכסה מוצתה'),
      rows:matches.filter(l=>!l.rotationOnly&&l.budget?.reviewAt&&!l.outboundPause&&!l.inboundOnly)},
    {id:'low',label:t('Low volume','Щадящий режим','נפח נמוך'),rows:matches.filter(l=>!l.rotationOnly&&l.budget?.ceiling===20)},
    {id:'review',label:t('Review calls','Проверить звонки','בדיקת שיחות'),rows:matches.filter(needsAttention)},
    {id:'pause',label:t('Paused','На паузе','מושהים'),rows:matches.filter(l=>!!l.outboundPause)},
    {id:'reserve',label:t('Reserve','Резерв','עתודה'),rows:matches.filter(l=>!l.manager&&!l.inboundOnly&&!l.managed)},
  ]
  const visible=groups.find(g=>g.id===filter)?.rows??[]
  const hint=t('Search number, agent or desk','Номер, менеджер или деск','חיפוש מספר, נציג או צוות')
  return <section className="admin-data-shell np" aria-label="Telnyx" aria-busy={loading}>
    <header className="admin-table-heading">
      <div><h2>Telnyx</h2>
        <p>{t('Open Daily limit to check usage or set a lower ceiling for a number.',
          'Откройте «Лимит на день», чтобы проверить расход или снизить потолок для номера.',
          'פתחו את המגבלה היומית כדי לבדוק שימוש או להקטין את התקרה למספר.')}</p>
      </div>
      <button type="button" className="lr-secondary" onClick={onReview}>{t('Shift review','Контроль смены','בקרת משמרת')}</button>
    </header>
    <div className="np-tools">
      <label className="admin-search-field"><Search size={16} aria-hidden="true"/>
        <input type="search" aria-label={hint} placeholder={hint} value={input} onChange={e=>search(e.target.value)}/>
      </label>
      <select value={filter} onChange={e=>setFilter(e.target.value)} aria-label={t('Line filter','Фильтр линий','סינון קווים')}>
        {groups.map(g=><option key={g.id} value={g.id}>{g.label} · {g.rows.length}</option>)}
      </select>
      <button type="button" className="lr-secondary admin-icon-action" title={refresh} aria-label={refresh} disabled={loading}
        onClick={()=>refreshList()}><RefreshCw size={16} aria-hidden="true"/></button>
    </div>
    {notice&&<Alert>{notice}</Alert>}
    {error&&<Alert error>{error}</Alert>}
    {loading?<Busy/>:data&&<>
      {!data.configured&&<Alert error>{t('Carrier setup unavailable. Changes are disabled.',
        'Нет конфигурации оператора. Изменения недоступны.','הגדרות הספק אינן זמינות. לא ניתן לערוך.')}</Alert>}
      <ul className="np-rows">{visible.map(l=><NumberRow key={l.number} line={l} apiClient={apiClient} refresh={refreshList} onChange={()=>setSelected(l)} onCalls={onCalls}/>)}</ul>
      {!visible.length&&<p className="admin-empty">{t('No matching numbers.','Нет подходящих номеров.','לא נמצאו מספרים תואמים.')}</p>}
      <small className="np-stamp">{t('Last check','Последняя проверка','בדיקה אחרונה')} <CallTimes at={data.checkedAt}/></small>
    </>}
    {selected?.control&&<NumberEditor apiClient={apiClient} line={selected} onClose={()=>setSelected(undefined)} onSaved={outcome=>{
      const msg=outcome==='outdated'?t('Line changed. Nothing saved. Check the updated assignment.',
        'Линия изменилась. Ничего не сохранено. Сверьте новое назначение.','הקו השתנה. לא נשמרו שינויים. בדקו את השיוך המעודכן.'):
        selected.control?.paused?t('Pause lifted','Пауза снята','ההשהיה הוסרה'):t('Outbound calls paused','Исходящие приостановлены','השיחות היוצאות הושהו')
      refreshList(msg+' · '+selected.number)
    }}/>}
  </section>
}
