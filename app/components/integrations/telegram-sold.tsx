'use client'
import {useEffect,useEffectEvent,useRef,useState} from 'react'
import {ClipboardCheck,ShieldCheck} from 'lucide-react'
import {jsonBody} from '../api'
import {ukText} from '../i18n/uk'
import {useI18n} from '../i18n'
import type {Api} from '../leadgen/types'
import './telegram-sold.css'

const endpoint='/api/admin/leadgen/telegram-sales'
type Test={phase:'open'|'confirm'|'done';until:string;gd?:boolean;adu?:boolean;checkedAt?:string}
type Config={username:string|null;revision:number;step:'invite'|'verify'|'off'|'expired'|'active';expiresAt:string|null;link?:string;testLink?:string;test?:Test|null}
type Action='verify'|'connect'|'disable'|'invite'|'test'

export function TelegramSold({apiClient}:{apiClient:Api}){
  const {locale}=useI18n()
  const t=(en:string,ru:string,he:string)=>locale==='uk'?ukText(ru):locale==='en'?en:locale==='ru'?ru:he
  const [cfg,set]=useState<Config>(),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [copied,mark]=useState(false)
  const controller=useRef<AbortController|null>(null)
  function read(next:Config){
    set(prev=>prev?.revision!==next.revision?next:{
      ...next,link:next.link??(next.step==='invite'?prev.link:undefined),
      testLink:next.testLink??(next.test?.phase==='open'&&next.test.until===prev.test?.until?prev.testLink:undefined),
    })
  }
  async function send(action?:Action,extra:Record<string,string>={}){
    if(action==='disable'||(action==='invite'&&cfg?.step==='active')){
      if(!window.confirm(t('Revoke the current sender and pending confirmations?','Отключить отправителя и отменить ожидающие подтверждения?','לבטל את השולח הנוכחי ואת האישורים הממתינים?')))return
    }
    const ctrl=new AbortController()
    controller.current?.abort();controller.current=ctrl
    setBusy(true);setError('');mark(false)
    try{
      const data=await apiClient<Config>(endpoint,{signal:ctrl.signal,...(action?
        {method:'POST',...jsonBody({action,revision:cfg?.revision??0,...extra})}:{})})
      if(!ctrl.signal.aborted)read(data)
    }catch(err){
      if(ctrl.signal.aborted)return
      const code=(err as {code?:string})?.code
      const messages=new Map([
        ['bot_in_use',t('This bot already sends messages to another service. Use a dedicated bot.','У бота уже подключён другой сервис. Выберите отдельного бота.','הבוט מחובר לשירות אחר. בחרו בוט נפרד.')],
        ['bot_token',t('Telegram rejected this token. Copy the current token from BotFather.','Telegram отклонил токен. Скопируйте действующий токен из BotFather.','טלגרם דחה את האסימון. העתיקו את האסימון העדכני מ־BotFather.')],
        ['bot_throttled',t('Telegram is limiting requests. Try again in a minute.','Telegram ограничил запросы. Повторите через минуту.','טלגרם מגביל בקשות. נסו שוב בעוד דקה.')],
        ['bot_setup',t('CRM could not reach Telegram. Try again shortly.','CRM не удалось связаться с Telegram. Повторите чуть позже.','המערכת לא הצליחה להתחבר לטלגרם. נסו שוב בקרוב.')],
        ['bot_webhook',t('Telegram could not connect to the CRM address. Check the site and try again.','Telegram не смог подключить адрес CRM. Проверьте сайт и повторите.','טלגרם לא הצליח להתחבר לכתובת המערכת. בדקו את האתר ונסו שוב.')],
        ['bot_changed',t('Settings changed. Review the current status before retrying.','Настройки изменились. Сверьте статус и повторите.','ההגדרות השתנו. בדקו את המצב ונסו שוב.')],
        ['bot_code',t('Check the code and invitation.','Проверьте код и срок приглашения.','בדקו את הקוד ואת תוקף ההזמנה.')],
        ['bot_invalid',t('Check the token format or the invitation expiry.','Проверьте формат токена или срок приглашения.','בדקו את פורמט האסימון או את תוקף ההזמנה.')],
      ])
      setError(messages.get(code??'')??t('Refresh and check your admin session.','Обновите данные и проверьте вход в админку.','רעננו ובדקו את חיבור המנהל.'))
      if(action)try{const updated=await apiClient<Config>(endpoint,{signal:ctrl.signal});if(!ctrl.signal.aborted)read(updated)}catch{/* keep error */}
    }finally{if(!ctrl.signal.aborted)setBusy(false)}
  }
  const initial=useEffectEvent(()=>send())
  useEffect(()=>{
    let current=true
    queueMicrotask(()=>{if(current)void initial()})
    return()=>{current=false;controller.current?.abort()}
  },[apiClient])
  const test=cfg?.test
  useEffect(()=>{
    if(busy||!test?.phase||test.phase==='done')return
    const ctrl=new AbortController()
    let pending=false
    const refresh=async()=>{
      if(pending||document.hidden||controller.current?.signal.aborted||ctrl.signal.aborted)return
      pending=true
      try{
        const data=await apiClient<Config>(endpoint,{signal:ctrl.signal})
        if(!ctrl.signal.aborted)read(data)
      }catch{ /* manual refresh remains available */ }
      finally{pending=false}
    }
    const timer=window.setInterval(refresh,5000)
    document.addEventListener('visibilitychange',refresh)
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);ctrl.abort()}
  },[apiClient,busy,test?.phase,test?.until])
  const active=cfg?.step==='active',off=cfg?.step==='off'
  const invite=cfg?.step==='verify'||cfg?.step==='invite'
  return <section className="ig-panel ym-telegram">
    <div className="lg-section-title"><h2><ShieldCheck size={19}/> Telegram Sold</h2>
      <button type="button" className="lr-secondary" disabled={busy} onClick={()=>void send()}>{t('Refresh','Обновить','רענון')}</button></div>
    <p>{t('One trusted sender for Service A and Group B. Only administrators can see sale amounts in CRM.',
      'Один отправитель для Service A и Group B. Суммы в CRM видны только в админке.',
      'שולח מאושר אחד עבור Service A ו-Group B. הסכומים ב-CRM גלויים רק למנהלי מערכת.')}</p>
    {error&&<p role="alert">{error}</p>}
    {off&&<form autoComplete="off" onSubmit={e=>{
      e.preventDefault()
      const token=String(new FormData(e.currentTarget).get('bot')||'').trim()
      e.currentTarget.reset()
      void send('connect',{token})
    }}>
      <label>{t('Token from @BotFather','Токен от @BotFather','אסימון מאת @BotFather')}
        <input dir="ltr" type="password" autoComplete="new-password" spellCheck={false} name="bot" required maxLength={90} disabled={busy}/></label>
      <button className="lr-primary" disabled={busy}>{t('Connect bot','Подключить бота','חיבור בוט')}</button>
      <small>{t('Use a dedicated bot. CRM uses the token once to register the webhook and does not store it.',
        'Используйте отдельного бота. CRM один раз подключит его и не сохранит токен.',
        'השתמשו בבוט ייעודי. האסימון ישמש לחיבור חד פעמי ולא יישמר.')}</small></form>}
    {cfg&&!off&&<>
      <strong dir="ltr">@{cfg.username} · {active?t('Connected','Подключён','מחובר'):
        invite?t('Waiting for confirmation','Ожидает подтверждения','ממתין לאישור'):t('Invitation expired','Срок истёк','פג תוקף ההזמנה')}</strong>
      <section className="ym-bot-test">
        <div className="ym-actions">
          <strong>{t('Test mode','Тестовый режим','מצב בדיקה')}</strong>
          {test?.phase==='open'&&cfg.testLink?
            <a className="lr-primary" href={cfg.testLink} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{t('Open Telegram','Открыть Telegram','פתיחת טלגרם')} ↗</a>:
            <button type="button" className="lr-secondary" disabled={busy} onClick={()=>void send('test')}>{t('Test both desks','Проверить оба деска','בדיקת שני הצוותים')}</button>}
        </div>
        <p>{t('Try Service A and Group B without changing the sender, sales, revenue or Meta.','Проверка Service A и Group B не меняет отправителя, продажи и выручку. Данные в Meta не уходят.','בדקו את שני הצוותים ללא שינוי השולח, המכירות או ההכנסות וללא דיווח ל־Meta.')}</p>
        {test?.phase==='done'?<div className="ym-test-status" role="status">
          {(['gd','adu'] as const).map(d=><span key={d} data-good={test[d]}>{d==='gd'?'Service A':'Group B'} · {test[d]?t('Passed','Пройдено','עבר'):t('Check desk','Проверьте деск','בדקו את הצוות')}</span>)}
          {test.checkedAt&&<time dateTime={test.checkedAt}>{new Date(test.checkedAt).toLocaleTimeString(locale)}</time>}
        </div>:test?<strong role="status">{test.phase==='confirm'?t('In Telegram, tap Run both tests.','Нажмите Run both tests в Telegram.','בטלגרם לחצו על Run both tests.'):
          cfg.testLink?t('Open Telegram and tap Start, then Run both tests. The test link works for 10 minutes.','Откройте Telegram и нажмите Start, затем Run both tests. Ссылка действует 10 минут.','פתחו את טלגרם ולחצו על Start ואז על Run both tests. הקישור תקף לעשר דקות.'):
            t('Create a fresh test link to continue.','Для продолжения создайте новую тестовую ссылку.','צרו קישור בדיקה חדש כדי להמשיך.')}</strong>:null}
        {active&&<small>{t('The approved sender can also send /test to the bot.','Подтверждённый отправитель также может написать боту /test.','השולח המאושר יכול גם לשלוח לבוט /test.')}</small>}
      </section>
      {invite&&<div className="ym-pair">
        <strong>{t('Approve the person reporting real sales','Доступ к реальным продажам','אישור השולח למכירות אמיתיות')}</strong>
        <p>{t('Send this link privately. Ask the sender to press Start and give you the eight-digit code.','Отправьте ссылку лично. Попросите нажать Start и сообщить вам восьмизначный код.','שלחו את הקישור בפרטי. בקשו ללחוץ על Start ולמסור לכם את הקוד בן 8 הספרות.')}</p>
        {cfg.link&&<div className="ym-pair-link"><input aria-label="Telegram link" dir="ltr" readOnly value={cfg.link} onFocus={e=>e.currentTarget.select()}/>
          <button type="button" className="lr-secondary" onClick={()=>void navigator.clipboard.writeText(cfg.link!).then(()=>mark(true),()=>setError(t('Select and copy the link.','Выделите ссылку и скопируйте вручную.','סמנו והעתיקו את הקישור.')))}>
            <ClipboardCheck size={16}/> {copied?t('Copied','Скопировано','הועתק'):t('Copy link','Скопировать','העתקה')}</button></div>}
        <form autoComplete="off" onSubmit={e=>{
          e.preventDefault()
          const code=String(new FormData(e.currentTarget).get('code')||'').trim()
          e.currentTarget.reset();void send('verify',{code})
        }}><label>{t('Confirmation code','Код подтверждения','קוד אישור')}
          <input dir="ltr" inputMode="numeric" name="code" pattern="[0-9]{8}" placeholder="00000000" autoComplete="off" maxLength={8} required disabled={busy}/></label>
          <button className="lr-primary" disabled={busy}>{t('Approve sender','Разрешить отправку','אישור שולח')}</button>
          {cfg.expiresAt&&<small>{t('Valid until','Действует до','בתוקף עד')} {new Date(cfg.expiresAt).toLocaleTimeString(locale)}</small>}</form>
      </div>}
      {active&&<p role="status">{t('Send one report in a private chat, then press Confirm Sold.','Отправьте один отчёт в личный чат бота и нажмите Confirm Sold.','שלחו דיווח אחד בפרטי ולחצו על Confirm Sold.')}</p>}
      <div className="ym-actions">
        <button type="button" className="lr-secondary" disabled={busy} onClick={()=>void send('invite')}>{active?t('Replace sender','Сменить отправителя','החלפת שולח'):t('New link','Новая ссылка','קישור חדש')}</button>
        <button type="button" className="lr-secondary" disabled={busy} onClick={()=>void send('disable')}>{t('Disable in CRM','Отключить в CRM','ביטול ב-CRM')}</button>
      </div></>}
    <details open={active}><summary>{t('Example report','Пример отчёта','דיווח לדוגמה')}</summary>
      <pre dir="ltr">{'ID: <customer number>\nDesk: GD\nTotal: 125$ cash\nNo parts\nFixed the sensors'}</pre></details>
  </section>
}
