import {useState,type FormEvent} from 'react'
import {ArrowUpRight,Check,ChevronRight,Clock,FileText,GitBranch,History,MoreHorizontal,Pause,Play,UserCheck} from 'lucide-react'
import {actions,approvals,handles,reduced,type Cycle,type Verb} from '../../../lib/enterprise/graph'
import {cyclesFor,dutiesFor,eventsFor,labelsFor} from './labels'
import {clean,decimal,month,newRef,labelFor,parseMoney,printer,route,today,type Detail,type Drawing,type Input,type References,type Target,type Effect} from './model'
import {Amount,Back,Btn,Currency,Empty,Next,Pending,Pick,Sheet,Tag,useApp,useRemote,why} from './shared'
import {checkLines,emptyLines,Lines,PeriodControl,accountName} from './Journal'
import {requiresFinance} from './drawing'
import {Structure} from './Master'
function ListLink(){
  const {t,view}=useApp()
  return <Back onClick={()=>view({page:'activity'})}>{t('Процеси','Процессы','Processes','תהליכים')}</Back>
}
export function Begin({drawing:d,initial}:{drawing?:Drawing;initial:Target}){
  const {t,post,home,busy,view,stamp}=useApp()
  const kind=d?.kind??'custom'
  const [edition]=useState(d?.live)
  const [subject,title]=useState(''),[code,change]=useState(()=>newRef(kind))
  const [currency,denominate]=useState(initial.currency??'USD')
  const [amount,price]=useState(initial.revenue===undefined?requiresFinance(kind)?'':'0':decimal(initial.revenue,currency))
  const [cost,budget]=useState(initial.cost===undefined?'':decimal(initial.cost,currency))
  const [center,set]=useState(initial.center??''),[project,scope]=useState(''),[party,partner]=useState(''),[service,item]=useState('')
  const [day,date]=useState(today()),[m,period]=useState(initial.month??month())
  const [employee,hire]=useState(''),[role,position]=useState(''),[funnel,source]=useState(''),[volume,visits]=useState(''),[lead,attach]=useState('')
  const [growth,grow]=useState(String((initial.growth??0)/100)),[lines,edit]=useState(emptyLines)
  const {data:refs}=useRemote<References>(['lead','funnel'].includes(kind)?route('references'):'')
  const statement=checkLines(lines,currency)
  const planned=kind==='forecast'||kind==='project'
  const deal=kind==='lead'||kind==='purchase'
  const books=kind==='books',finance=requiresFinance(kind)
  if(edition!==d?.live||!d?.canStart||!d.live||kind==='organization')return <section className="ep-stack"><ListLink/>
    <Empty heading={why(t,d?.live===edition?'access_denied':'edition_changed')}/></section>
  const info:Input&Record<string,unknown>={amount:kind==='people'?0:books?statement.debit:parseMoney(amount||'0',currency),currency}
  if(finance){info.center=center;info.project=project||null}
  if(deal){info.party=party;info.service=service;info.due=day}
  if(kind==='lead')info.lead=lead||null
  if(kind==='people'){info.employee=employee;info.position=clean(role)}
  if(kind==='funnel'){info.volume=Number(volume);info.funnel=funnel||null}
  if(planned)info.cost=parseMoney(cost,currency)
  if(books){info.month=day.slice(0,7);info.day=day;info.lines=statement.entries}
  if(kind==='forecast'){info.month=m;info.growth=Math.round(Number(growth)*100)}
  const canSave=Number.isFinite(info.amount)&&(!books||statement.ok)&&(!planned||Number.isFinite(info.cost))
  async function submit(e:FormEvent){
    e.preventDefault()
    if(!d?.canStart||!canSave)return
    const saved=await post({action:'begin',design:d.id,version:d.live,subject:clean(subject),code:clean(code),inputs:info},
      t('Процес запущено','Процесс запущен','Process started','התהליך התחיל'))
    if(saved)view({page:'activity',run:saved.id})
  }
  // Pin the reviewed edition even if the operations feed refreshes mid-form.
  return <section className="ep-stack"><div className="ep-between"><ListLink/><small>{cyclesFor(t)[kind]} · v{d.live}</small></div>
    <h2 dir="auto">{d.liveTitle}</h2>
    {finance&&<Structure/>}
    <form className="ep-form-box ep-stack" onSubmit={submit}>
      <div className="ep-two">
        <label>{t('Назва справи','Название дела','Run name','שם תהליך')}<input autoFocus dir="auto" maxLength={128} required name="subject" value={subject} onChange={e=>title(e.target.value)}/></label>
        <label>{t('Код','Код','Reference','קוד')}<input name="code" dir="ltr" maxLength={32} required value={code}
          pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_.\-]{0,31}`} onChange={e=>change(e.target.value.toUpperCase())}/></label>
        {kind!=='people'&&!books&&<Amount currency={currency} label={planned?t('Плановий дохід','План дохода','Planned revenue','הכנסה מתוכננת'):
          finance?t('Сума','Сумма','Amount','סכום'):t('Сума для умов','Сумма для условий','Amount for rules','סכום לתנאים')}
          value={amount} set={price} min={finance&&kind!=='forecast'?1:0}/>}
        {kind!=='people'&&<Currency value={currency} set={denominate} plan={kind==='forecast'}/>}
        {finance&&<Pick value={center} label={t('Центр','Центр','Center','מרכז')} kinds={['cost','profit']}
          set={v=>{set(v);scope('')}}/>}
        {finance&&kind!=='forecast'&&<Pick value={project} disabled={!center} kinds={['project']} optional={kind!=='project'}
          parent={center} set={scope} label={t('Проєкт','Проект','Project','פרויקט')}/>}
        {deal&&<><Pick value={party} kinds={['party']} set={partner} label={kind==='purchase'?t('Постачальник','Поставщик','Supplier','ספק'):t('Клієнт','Клиент','Customer','לקוח')}/>
          <Pick value={service} kinds={['service']} set={item} label={t('Послуга','Услуга','Service','שירות')}/></>}
        {(deal||books)&&<label>{deal?t('Термін оплати','Срок оплаты','Due date','תאריך תשלום'):t('Дата запису','Дата проводки','Journal date','תאריך רישום')}
          <input type="date" max={books?today():undefined} required value={day} onChange={e=>date(e.target.value)}/></label>}
        {kind==='lead'&&!!refs?.leads.length&&<label>CRM · {t('Підтверджений лід','Подтверждённый лид','Confirmed lead','ליד מאושר')}
          <select value={lead} onChange={e=>attach(e.target.value)}><option value="">—</option>
            {refs.leads.map(l=><option key={l.id} value={l.id}>{l.id.slice(0,8)} · {stamp(new Date(l.at))}</option>)}</select></label>}
        {planned&&<Amount label={t('Планові витрати','План затрат','Planned costs','עלות מתוכננת')} currency={currency} value={cost} set={budget}/>}
        {kind==='forecast'&&<><label>{t('Період','Период','Period','תקופה')}<input type="month" min={month()} required value={m} onChange={e=>period(e.target.value)}/></label>
          <label>{t('Зміна, %','Изменение, %','Change %','שינוי %')}<input dir="ltr" type="number" step=".01" min={-100} max={500} required value={growth} onChange={e=>grow(e.target.value)}/></label></>}
        {kind==='people'&&<><Pick kinds={['employee']} only="candidate" value={employee} label={t('Кандидат','Кандидат','Candidate','מועמד')} set={hire}/>
          <label>{t('Посада','Должность','Position','תפקיד')}<input required maxLength={100} value={role} onChange={e=>position(e.target.value)}/></label></>}
        {kind==='funnel'&&<>
          <label>{t('Кількість входів','Входы','Initial volume','כמות כניסות')}<input required type="number" value={volume} min={1} max={1000000000} onChange={e=>visits(e.target.value)}/></label>
          {!!refs?.funnels.length&&<label>{t('Чинна воронка','Действующая воронка','Linked funnel','משפך מקושר')}<select value={funnel} onChange={e=>source(e.target.value)}>
            <option value="">—</option>{refs.funnels.map(f=><option key={f.id} value={f.id}>{f.name} · v{f.live}</option>)}</select></label>}
        </>}
      </div>
      {books&&<Lines currency={currency} lines={lines} change={edit}/>}
      {finance&&<p className="ep-hint">{t('Це робочий запуск. Грошові операції фіксуються в обліку. Зовнішні перекази не виконуються.',
        'Рабочий запуск. Операции записываются в учёт. Без банковских переводов.',
        'This is a live run. Financial steps write to the ledger. No external funds are transferred.',
        'תהליך פעיל. שלבים כספיים יירשמו בספרים. אין העברה חיצונית.')}</p>}
      <div className="ep-end"><Btn primary type="submit" disabled={!canSave||busy||!subject.trim()}><Play size={16}/>
        {t('Запустити','Запустить','Start run','התחלה')}</Btn></div>
    </form>
  </section>
}

function Outputs({r,currency}:{r:Effect;currency:string}){
  const {t,locale}=useApp(),fmt=printer(locale,currency)
  if(r.before!==undefined)return <bdi>{r.before} → {r.after} · {t('очікувалось','ожидалось','expected','צפי')} {r.expected}</bdi>
  if(r.profit!==undefined||r.revenue!==undefined)return <div className="ep-row">
    {r.revenue!==undefined&&<span>{t('Дохід','Доход','Income','הכנסה')} <bdi>{fmt(r.revenue)}</bdi></span>}
    {r.cost!==undefined&&<span>{t('Витрати','Расходы','Costs','עלות')} <bdi>{fmt(r.cost)}</bdi></span>}
    {r.profit!==undefined&&<strong>{t('Прибуток','Прибыль','Profit','רווח')} <bdi>{fmt(r.profit)} {currency}</bdi></strong>}
    {r.variance!==undefined&&<span>Δ <bdi>{fmt(r.variance)}</bdi></span>}</div>
  if(r.event)return <small>#{r.event.slice(0,8)}</small>
  return null
}
function FunnelReview({r}:{r:Detail}){
  const {t,locale}=useApp()
  const total=r.inputs.volume
  if(!total)return null
  let estimate=total
  const lines=r.steps.flatMap(step=>{
    const block=r.spec.steps.find(b=>b.id===step.step)
    const {after,before}=step.result
    if(block?.op!=='stage'||after===undefined||before===undefined)return []
    estimate=reduced(estimate,block)
    return [{name:block.title,n:after,plan:estimate,before,id:step.step}]
  })
  if(!lines.length)return null
  const percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2})
  const whole=new Intl.NumberFormat(locale)
  const last=lines.at(-1)!
  return <section className="ep-comparison ep-stack compact">
    <div className="ep-between">
      <h3>{t('Конверсія','Конверсия','Conversion','המרה')} · {percent.format(last.n/total)}</h3>
      <small><bdi>{whole.format(total)} → {whole.format(last.n)}</bdi></small>
    </div>
    <div className="ep-row">
      <small><i/>{t('Факт','Факт','Actual','בפועל')}</small>
      <small><i/>{t('План від входу','План от входа','Plan from initial volume','תוכנית מהכניסה')}</small>
    </div>
    {lines.map(row=><div key={row.id} className="ep-ruler">
      <span dir="auto">{row.name}</span>
      <strong><bdi>{whole.format(row.n)}</bdi></strong>
      <small><bdi>{whole.format(row.plan)}</bdi></small>
      <small>{row.before?percent.format(row.n/row.before):'—'}</small>
      <div aria-hidden="true">
        <b style={{width:row.n/total*100+'%'}}/>
        <i style={{insetInlineStart:'clamp(0px,'+row.plan/total*100+'%,calc(100% - 2px))'}}/>
      </div>
    </div>)}
    <small>{t('Праворуч — конверсія кроку з попереднього етапу.','Справа указана конверсия каждого этапа.',
      'The last column shows conversion from the previous step.','העמודה האחרונה מציגה המרה מהשלב הקודם.')}</small>
  </section>
}
export function Run({id}:{id:string}){
  const {t,home,view,stamp,locale}=useApp(),{data:r,error}=useRemote<Detail>(route('run',{id}))
  const labels=eventsFor(t),duties=dutiesFor(t),title=cyclesFor(t)
  if(!r)return <div className="ep-stack"><ListLink/>{error==='access_denied'?
    <Empty heading={t('Далі працює інший учасник','Теперь очередь коллеги','Another teammate has the next step','המשך הטיפול אצל עמית')}/>:<Pending error={error}/>}</div>
  const d=r.inputs,fmt=printer(locale,d.currency)
  const log=r.steps.slice().reverse()
  return <section className="ep-stack">
    <div className="ep-between"><ListLink/>
      <div className="ep-row">
        {home.canReport&&d.center&&<Btn onClick={()=>view({page:'ledger',month:d.month,currency:d.currency,center:d.center})}>
          {t('Головна книга','Главная книга','General ledger','ספר ראשי')}<ArrowUpRight size={14}/></Btn>}
        {home.owner&&<Btn onClick={()=>view({page:'history',audit:r.id})}><History size={15}/>{t('Історія','История','History','היסטוריה')}</Btn>}
        <Tag value={r.state}/>
      </div>
    </div>
    <div className="ep-between"><div className="ep-stack compact"><small><bdi>{r.code}</bdi> · {title[r.cycle]} · v{r.version}</small><h2 dir="auto">{r.subject}</h2></div>
      {d.amount>0&&<h2><bdi>{fmt(d.amount)} {d.currency}</bdi></h2>}</div>
    <div className="ep-run">
      <div className="ep-stack">
        <div className="ep-sequence">{r.spec.steps.map(s=>{
          const hit=r.steps.findLast(x=>x.step===s.id)
          return <div key={s.id} data-current={s.id===r.next?.id} data-done={hit?.decision==='next'}>
            {hit?.decision==='next'?<Check size={14}/>:<ChevronRight size={14} className="ep-direction"/>}{s.title}</div>
        })}</div>
        {r.next&&<div className="ep-step-heading"><span className="ep-kicker"><UserCheck size={15}/>
          {duties[r.next.duty]} {home.roles.find(o=>o.id===r.next?.role)?.title}</span>
          <h3 dir="auto">{r.next.title}</h3>
          <p dir="auto">{r.spec.steps.find(s=>s.id===r.next?.id)?.note}</p></div>}
        <div className="ep-facts">{[d.center,d.project,d.party,d.service,d.employee].filter(Boolean).map(id=><bdi key={id}>{labelFor(home,id)}</bdi>)}
          {[d.day,d.due,d.month,d.position].filter(Boolean).map(s=><bdi key={s}>{s}</bdi>)}
          {d.cost!==undefined&&<bdi>{t('Витрати','Расходы','Cost','עלות')} · {fmt(d.cost)} {d.currency}</bdi>}</div>
        {d.lines&&<div className="ep-table"><table><tbody>{d.lines.map(l=><tr key={l.code}>
          <td>{accountName(l.code,locale)}</td><td>{fmt(l.debit)}</td><td>{fmt(l.credit)}</td>
        </tr>)}</tbody></table></div>}
        {r.period&&['close','report'].includes(r.next?.op??'')&&<PeriodControl period={r.period}/>}
        {r.next&&<StepForm key={r.id+':'+r.revision} run={r}/>}
        {r.cycle==='funnel'&&<FunnelReview r={r}/>}
        {!r.next&&r.cycle!=='funnel'&&<div className="ep-receipt"><Check size={18}/><Tag value={r.state}/><Outputs r={log[0].result} currency={d.currency}/></div>}
      </div>
      <aside className="ep-log"><h3><History size={17}/>{t('Перебіг','Хронология','Timeline','ציר זמן')}</h3>
        <ol>{log.map(entry=><li key={entry.revision}><div>
          <b>{r.spec.steps.find(s=>s.id===entry.step)?.title??labels[entry.decision]}</b>
          {entry.decision==='decline'&&<Tag value="declined"/>}
          <small>{home.seats.find(s=>s.id===entry.member)?.name??entry.member.slice(0,8)} · {stamp(new Date(entry.at))}</small>
          {entry.note&&<p dir="auto">{entry.note}</p>}
          {entry.evidence&&<bdi><FileText size={13}/> {entry.evidence}</bdi>}<Outputs r={entry.result} currency={d.currency}/>
        </div></li>)}</ol>
      </aside>
    </div>
  </section>
}
function StepForm({run:r}:{run:Detail}){
  const {home,t,busy,post,clear,open,has}=useApp()
  const step=r.next!,op=step.op,labels=eventsFor(t)
  const [note,write]=useState(''),[evidence,document]=useState(''),[actual,set]=useState(''),[account,pick]=useState('')
  const [pending,ask]=useState<'pause'|'resume'|'cancel'|'next'|'decline'>(),[reason,comment]=useState('')
  const needsAccount=['receipt','order'].includes(op)
  const {data:refs}=useRemote<References>(needsAccount&&r.canAct?route('references'):'')
  const accounts=refs?.accounts.filter(a=>a.currency===r.inputs.currency)
  const requiresEvidence=['evidence','contract','invoice','receipt','authorize','delivery','bill','pay','employ','onboard','retire','deliver'].includes(op)
  const money=['bill','receipt','delivery'].includes(op),stage=op==='stage',amount=money?parseMoney(actual,r.inputs.currency):stage?Number(actual):null
  const canCancel=!Object.keys(r.results).some(k=>actions.includes(k as Verb))
  const confirm=approvals.includes(op)||actions.includes(op)
  const next=approvals.includes(op)?t('Погодити','Согласовать','Approve','אישור'):actions.includes(op)?labelsFor(t)[op]:t('Завершити крок','Завершить шаг','Complete step','השלמת שלב')
  const dialogTitle=pending==='next'?next:pending?labels[pending]:''
  const stepReady=(op!=='close'||r.period?.status==='checking')&&(op!=='report'||r.period?.status==='closed')
  const valid=!!clean(note)&&(!requiresEvidence||!!clean(evidence))&&(!needsAccount||!!account)&&
    (amount===null||Number.isSafeInteger(amount)&&!!actual)&&stepReady
  async function send(action:NonNullable<typeof pending>){
    const step=action==='next'||action==='decline'
    const body=step?{action:'advance',decision:action,actual:action==='next'?amount:null,
      account:action==='next'?account||null:null,evidence:action==='next'?clean(evidence):'',note:action==='next'?clean(note):clean(reason)}:
      {action,note:clean(reason)}
    const result=await post({...body,id:r.id,revision:r.revision},t('Дію записано','Действие записано','Action recorded','הפעולה נרשמה'))
    if(result)ask(undefined)
  }
  return <div className="ep-stack">
    {r.canAct?<form className="ep-form-box ep-stack" onSubmit={e=>{e.preventDefault();if(!valid)return
      if(confirm)ask('next');else void send('next')}}>
      {needsAccount&&<><label>{t('Рахунок у Finance','Счёт в Finance','Finance account','חשבון כספים')}
        <select required value={account} onChange={e=>pick(e.target.value)}><option value="">—</option>
          {accounts?.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
        {accounts&&!accounts.length&&has('finance')&&<Btn onClick={()=>open('finance',{show:'ledger'})}>
          {t('Створити рахунок','Создать счёт','Create account','יצירת חשבון')} · {r.inputs.currency} <Next/></Btn>}</>}
      {money&&<Amount min={1} label={t('Звірена сума','Сверенная сумма','Verified amount','סכום מאומת')+' · '+r.inputs.currency}
        value={actual} set={set} currency={r.inputs.currency}/>}
      {stage&&<label>{t('Фактична кількість','Фактическое число','Actual count','כמות בפועל')} · 0–{r.results.stage?.after??r.inputs.volume}
        <input required type="number" dir="ltr" value={actual} onChange={e=>set(e.target.value)} min={0} max={r.results.stage?.after??r.inputs.volume}/></label>}
      {requiresEvidence&&<label>{t('Номер або підтвердження документа','Номер документа или подтверждение','Evidence or document reference','מזהה אסמכתה')}
        <input name="evidence" required dir="auto" maxLength={150} value={evidence} onChange={e=>document(e.target.value)}/></label>}
      <label>{t('Результат кроку','Результат шага','Outcome','תוצאת שלב')}
        <input name="outcome" dir="auto" required maxLength={240} value={note} onChange={e=>write(e.target.value)}/></label>
      <div className="ep-end">
        {approvals.includes(op)&&<Btn disabled={busy} onClick={()=>{comment('');ask('decline')}}>{labels.decline}</Btn>}
        <Btn type="submit" primary disabled={busy||!valid}>{next}<Next/></Btn>
      </div>
    </form>:r.state==='active'&&<p className="ep-hint">{r.block==='independent_reviewer'?why(t,r.block):
      t('Очікуємо на виконавця з потрібними правами.','Ждём ответственного с нужными правами.','Waiting for an eligible colleague.','ממתין לעמית מורשה.')}</p>}
    {r.canControl&&<div className="ep-between">
      <Btn quiet onClick={()=>{comment('');ask(r.state==='active'?'pause':'resume')}}>{r.state==='active'?<><Pause size={15}/>{labels.pause}</>:<><Play size={15}/>{labels.resume}</>}</Btn>
      {canCancel&&<Btn quiet onClick={()=>{comment('');ask('cancel')}}>{labels.cancel}</Btn>}
    </div>}
    {pending&&<Sheet title={dialogTitle} close={()=>ask(undefined)}>
      <div className="ep-stack"><strong dir="auto">{r.subject} · {r.code}</strong>
        <p dir="auto">{step.title}</p>
        {pending==='next'?<>
          <p dir="auto">{clean(note)}</p><bdi>{evidence}</bdi>
          {r.inputs.amount>0&&<bdi>{decimal(r.inputs.amount,r.inputs.currency)} {r.inputs.currency}</bdi>}
          {account&&<bdi>{accounts?.find(a=>a.id===account)?.name}</bdi>}
          {['pay','receipt','order','verify'].includes(op)&&<p>{t('Підтверджуєте запис у журналі. Гроші не переказуються.','Подтверждается только запись без перевода денег.',
            'Records the action in the ledger. No money is transferred.','רישום בספרים בלבד. אין העברת כסף.')}</p>}
        </>:<label>{t('Причина','Причина','Reason','סיבה')}<input required maxLength={240} value={reason} onChange={e=>comment(e.target.value)}/></label>}
        <div className="ep-end"><Btn primary disabled={busy||(pending==='next'?!valid:!clean(reason))} onClick={()=>send(pending)}>{dialogTitle}</Btn></div>
      </div>
    </Sheet>}
  </div>
}
