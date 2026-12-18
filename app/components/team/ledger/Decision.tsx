import {useEffect,useRef,useState} from 'react'
import {ArrowRight,ChevronDown,Sparkles} from 'lucide-react'
import {agentPath,type Availability,type Turn} from '../../../lib/connected-agents'
import {send,useLoad} from '../tools'
import {decimal,type Props,type Alert} from './model'

// Only a fixed list of totals ever enters this context. Keep free text, notes,
// payment details, actor identities and per-customer data off the agent bridge.
function aggregate({d,t}:Props){
  const {forecast:r,currency:c,balance:b,kpis:k}=d
  const n=(x:number|null)=>x===null?'—':decimal(x,c)
  const gap=(x:Alert)=>x?x.date+' -'+n(x.amount):'0'
  const prompt=t('Поясни власнику прогноз ліквідності на 30 днів українською. Порівняй доступні сценарії, назви припущення та запропонуй питання для перевірки. Лише пояснення, жодних дій.',
    'Объясни владельцу прогноз ликвидности на 30 дней по-русски. Сравни доступные сценарии, укажи допущения и вопросы для проверки. Только объяснение, без действий.',
    'Explain this 30-day liquidity forecast to the owner in English. Compare the available scenarios, state assumptions and suggest checks. Explanation only. Take no actions.',
    'הסבר לבעלים בעברית את תחזית הנזילות ל־30 יום. השווה תרחישים, פרט הנחות והצע שאלות לבדיקה. הסבר בלבד ללא ביצוע פעולות.')
  const context=[
    'bOS Finance · '+d.now+' UTC · '+c,
    'Cash '+n(b.cash)+' · AR '+n(b.receivable)+' · AP '+n(b.payable)+' · overdue AR '+n(r.overdue),
    'Prepaid media '+n(b.prepaid)+' · in transit '+n(b.transit),
    'Base excludes requests awaiting review and overdue receipts. First shortfall '+gap(r.shortfall)+'. Closing '+n(r.closing)+'.',
    ...(r.overdue?['Collect all overdue AR today. First shortfall '+gap(r.collect)+'. Closing '+n(r.alternate.collect[30])+'.']:[]),
    ...(r.scheduled.some(x=>x.kind==='topup'&&!x.tentative)?['Delay approved top-ups by 3 days. First shortfall '+gap(r.delay3)+'. Closing '+n(r.alternate.delay[30])+'.']:[]),
    d.from+' – '+d.to+' · P&L '+n(d.profit.result)+' · Media spend '+n(k.media)+' · FTD '+k.ftd+' · Media CPA '+n(k.mediaCPA)+' · Full cost CPA '+n(k.fullCPA)
  ].join('\n')
  return {prompt,context}
}

function Ask(props:Props){
  const {t}=props
  const [snapshot]=useState(()=>({...aggregate(props),id:crypto.randomUUID()}))
  const [device,select]=useState<string>(),[busy,setBusy]=useState(false),[error,fail]=useState(false)
  const [sent,submit]=useState(false),[finished,finish]=useState(false)
  const lock=useRef(false)
  const link=useLoad<Availability>(sent?null:agentPath+'?view=link',18000)
  const available=link.data?.engines.includes('codex')?link.data.device:null
  const result=useLoad<Pick<Turn,'id'|'engine'|'state'|'answer'>>(sent?agentPath+'?view=draft&id='+snapshot.id:null,finished?0:2400)
  const draft=result.data?.id===snapshot.id&&result.data.engine==='codex'?result.data:undefined
  const done=draft&&!['waiting','running'].includes(draft.state)
  useEffect(()=>{if(done||result.error)finish(true)},[done,result.error])
  const current=aggregate(props)
  const stale=current.context!==snapshot.context||current.prompt!==snapshot.prompt
  async function ask(){
    if(lock.current||sent||stale||!device||device!==available)return
    lock.current=true;setBusy(true);fail(false)
    try{
      await send(agentPath,{action:'ask',engine:'codex',device,...snapshot})
      submit(true)
    }catch{fail(true)}
    finally{lock.current=false;setBusy(false)}
  }
  return <div className="bosfin-ask">
    <strong>ChatGPT · Codex</strong>
    {sent?<div aria-live="polite">
      {done&&draft.answer?<div className="bosfin-response" data-bf="answer" dir="auto">{draft.answer}</div>:
        done||result.error?<p>{t('Відповідь недоступна. Перевірте приватний чат.','Ответ недоступен. Проверьте личный чат.','No reply available. Check the private chat.','התשובה אינה זמינה. בדקו את הצ׳אט הפרטי.')}</p>:
        <p>{t('Чекаю на пояснення в приватній гілці…','Жду объяснение в личной ветке…','Waiting for an explanation in the private thread…','בהמתנה להסבר בשיחה הפרטית…')}</p>}
      <small>{t('Запит збережено у вашому чаті. Рішення за вами.','Запрос сохранён в личном чате. Решение за вами.','Saved in your private chat. You make the decision.','הבקשה נשמרה בצ׳אט הפרטי. ההחלטה בידיכם.')}</small>
    </div>:<>
      <p>{t('До приватного чату потраплять лише ці дані.','В личный чат попадут только эти данные.','Only these details will go into your private chat.','רק הפרטים האלה יועברו לשיחה הפרטית.')}</p>
      <blockquote data-bf="prompt" dir="auto">{snapshot.prompt}</blockquote>
      <pre data-bf="context" dir="ltr">{snapshot.context}</pre>
      {stale?<p>{t('Дані змінилися. Відкрийте попередній перегляд ще раз.','Данные изменились. Откройте просмотр снова.','Figures changed. Reopen the preview.','הנתונים השתנו. פתחו שוב את התצוגה.')}</p>:
        !available?<small>{t('Підключіть Codex у приватному чаті bOS на Mac.','Подключите Codex в личном чате bOS на Mac.','Connect Codex in your private bOS chat on the Mac.','חברו את Codex בצ׳אט הפרטי של bOS ב־Mac.')}</small>:
        device!==available?<button className="ym-btn" data-bf="device" onClick={()=>select(available)}>{t('Вибрати мій Mac','Выбрать мой Mac','Use my Mac','בחירת ה־Mac שלי')}</button>:
        <button data-bf="send" className="ym-btn" disabled={busy} onClick={()=>void ask()}>{t('Передати в ChatGPT','Передать в ChatGPT','Send to ChatGPT','שליחה ל־ChatGPT')}<ArrowRight size={16}/></button>}
      {error&&<p role="alert">{t('Перевірте з’єднання та дозвіл додавати контекст у профілі.','Проверьте подключение и разрешение добавлять контекст в профиле.','Check the connection and the context permission in your profile.','בדקו את החיבור ואת הרשאת צירוף ההקשר בפרופיל.')}</p>}
    </>}
  </div>
}

export default function Decision(props:Props){
  const {d,t,f,date}=props
  const [preview,toggle]=useState(false)
  const r=d.forecast
  const through=r.shortfall?.date??r.days[30].date
  const horizon=r.days.filter(x=>x.date<=through)
  const entries=r.scheduled.filter(x=>!x.inbound&&!x.tentative&&x.due<=through).sort((a,b)=>b.amount-a.amount)
  const incoming=horizon.reduce((a,x)=>a+x.incoming,0)
  const outgoing=horizon.reduce((a,x)=>a+x.outgoing,0)
  return <details className="bosfin-why">
    <summary data-bf="explain"><ChevronDown size={15}/>{t('Як отримали цей прогноз','Как рассчитан прогноз','How the forecast works','כיצד חושבה התחזית')}</summary>
    <p>{t('Розрахунок bOS до','Расчёт bOS до','bOS calculation through','חישוב bOS עד')} {date(through)} · {d.currency}</p>
    <bdi dir="ltr">{f(d.balance.cash)} + {f(incoming)} − {f(outgoing)} = {f(horizon[horizon.length-1].balance)}</bdi>
    {entries.length>0&&<small>{t('Найбільший платіж','Крупнейший платёж','Largest payment','התשלום הגדול ביותר')} · <bdi>{entries[0].ref}</bdi> · {date(entries[0].due)} · <bdi>{f(entries[0].amount)}</bdi></small>}
    {d.demo?<small>{t('Демо працює локально. Дані залишаються в тестовій сесії.','Демо работает локально. Данные остаются в тестовом сеансе.','Local demo. Figures stay in this sample session.','הדגמה מקומית. הנתונים נשארים בהפעלה זו.')}</small>:
      d.owner&&<>
        <button data-bf="preview" className="ym-btn" aria-expanded={preview} onClick={()=>toggle(!preview)}><Sparkles size={15}/>{preview?t('Сховати','Скрыть','Hide','הסתרה'):t('Підготувати запит для ChatGPT','Подготовить запрос для ChatGPT','Prepare a question for ChatGPT','הכנת שאלה ל־ChatGPT')}</button>
        {preview&&<Ask {...props}/>}
      </>}
  </details>
}
