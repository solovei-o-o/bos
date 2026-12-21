'use client'
import {watchReads} from '../../../lib/refresh-loop.ts'
import {useCallback,useEffect,useRef,useState} from 'react'
import {ArrowLeft,Check,ExternalLink,Hash,LockKeyhole,RefreshCw,Reply,Send,Unplug,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import {api,jsonBody} from '../../api'
import {refresh,send,useDraftGuard} from '../tools'
import {useFeedback} from '../feedback'
import './telegram.css'

const url='/api/team/telegram'
import {Setup,type Manager} from './managed-bot'
export type Brief={enabled:boolean;manager?:Manager;managed?:boolean;prepared?:boolean;linked:boolean;bot?:string;canConfigure:boolean;stamp?:string;candidate?:{ticket:string;name:string}
  waiting?:boolean;rooms:{id:string;name:string;group:boolean;write:boolean;epoch:string}[];lines?:Post[]}
type Post={id:string;mine:boolean;author:string;at:number;edited:boolean;text:string}
type Invite={url:string;until:number}

export default function TelegramPane({home,initial='',epoch,showQuote}:{home:()=>void;initial?:string;epoch?:string;showQuote?:string}){
  const {locale}=useI18n(),w=words(locale),{cue}=useFeedback()
  const [brief,show]=useState<Brief>(),[chosen,open]=useState(initial),[busy,lock]=useState(false),[trouble,issue]=useState('')
  const [pair,setPair]=useState<Invite>(),[dedicated,approve]=useState(false)
  const [draft,write]=useState(''),[quote,reply]=useState<Post>()
  const [rotated,updated]=useState(false)
  const token=useRef<HTMLInputElement>(null),call=useRef<AbortController|null>(null),active=useRef(false)
  const out=useRef<{room:string;epoch:string;id:string;text:string;quote?:string}|null>(null)
  const timeline=useRef<HTMLDivElement>(null),scroll=useRef(true)
  const room=brief?.rooms.find(r=>r.id===chosen&&(!epoch||r.epoch===epoch))
  const quoted=useRef(false)
  useEffect(()=>{
    if(!showQuote||quoted.current||!room||!brief?.lines)return
    quoted.current=true;reply(brief.lines.find(m=>m.id===showQuote))
  },[brief,room,showQuote])
  const enrolling=brief?.manager?.stage==='verify'||brief?.manager?.stage==='create'
  const linked=brief?.linked===true,refreshing=linked||!!(brief?.waiting||pair)
  useDraftGuard(!!draft)
  const load=useCallback(async(sync=false)=>{
    if(!active.current||document.hidden)return
    call.current?.abort()
    const c=new AbortController()
    call.current=c
    try{
      const b=await api<Brief>(url,{signal:c.signal,...sync?{method:'POST',...jsonBody({action:'sync',...chosen?{room:chosen}:{}})}:{}})
      if(c.signal.aborted||!active.current)return
      if(epoch&&!b.rooms.some(r=>r.id===chosen&&r.epoch===epoch)){
        show(undefined);write('');reply(undefined);issue('access');return
      }
      show(b)
      if(!b.linked||!b.rooms.some(r=>r.id===chosen)){open('');write('');reply(undefined)}
      if(!b.enabled||b.linked||b.candidate)setPair(undefined)
      issue(v=>v==='access'||v==='sync'?'':v)
    }catch(e){
      if(c.signal.aborted||!active.current)return
      const denied=(e as {status?:number}).status===403
      issue(denied?'access':'sync')
      show(undefined)
      if(denied){open('');write('');reply(undefined);setPair(undefined)}
    }
  },[chosen,epoch])
  useEffect(()=>{
    active.current=true
    return ()=>{active.current=false;call.current?.abort()}
  },[])
  useEffect(()=>{
    if(busy)return
    const pause=()=>call.current?.abort()
    const loop=watchReads(()=>load(refreshing||!!chosen),enrolling?4000:refreshing?9200:60000,{delay:0,paused:pause})
    return ()=>{loop.stop();pause()}
  },[busy,refreshing,enrolling,load,chosen])
  const last=brief?.lines?.at(-1)?.id
  useEffect(()=>{if(scroll.current&&timeline.current)timeline.current.scrollTop=timeline.current.scrollHeight},[last])
  const mutate=async(command:Record<string,unknown>)=>{
    if(busy)return
    lock(true);issue('');call.current?.abort()
    try{
      if(command.action==='pair'){
        const r=await send<Invite>(url,command)
        if(active.current&&/^https:\/\/t\.me\/\w{4,32}\?start=b1_[\w-]{32}$/.test(r.url))setPair(r)
      }else await send(url,command)
      if(!active.current)return
      if(command.action!=='pair')refresh()
      if(command.action==='rotate')updated(true)
      if(command.action==='send'){
        write('');reply(undefined);out.current=null;scroll.current=true;cue('sent')
      }else if(command.action==='unlink'||command.action==='disconnect'){
        show(undefined);open('');setPair(undefined);approve(false)
      }else if(command.action==='confirm'){show(undefined);setPair(undefined)}
    }catch(e){
      const code=(e as {code?:string}).code
      if(active.current)issue(command.action==='send'?'send':code==='team_tg_busy'?'busy':'check')
    }finally{if(active.current)lock(false)}
  }
  const change=(next='')=>{
    if(busy||draft.trim()&&!window.confirm(w('Відкинути чернетку?','Удалить черновик?','Discard this draft?','למחוק את הטיוטה?')))return
    if(!next&&initial){home();return}
    write('');reply(undefined);scroll.current=true;out.current=null;issue('')
    show(b=>b&&{...b,lines:undefined});call.current?.abort();open(next)
  }
  const submit=()=>{
    const text=draft.trim()
    if(!room?.write||!text||busy||!!trouble||text.length>4000)return
    let n=out.current
    if(!n||n.room!==room.id||n.epoch!==room.epoch||n.text!==text||n.quote!==quote?.id)
      n=out.current={room:room.id,epoch:room.epoch,text,id:crypto.randomUUID(),quote:quote?.id}
    void mutate({action:'send',room:n.room,epoch:n.epoch,text:n.text,id:n.id,reply:n.quote})
  }
  const connect=w('Підключити','Подключить','Connect','חיבור')
  const back=w('Усі діалоги','Все диалоги','All chats','כל השיחות')
  const update=w('Оновити','Обновить','Refresh','רענון')
  const warn=trouble&&<p className="ym-warning" role="alert">{trouble==='send'?
      w('Telegram не підтвердив доставку. Оновіть розмову перед повтором.','Telegram не подтвердил доставку. Обновите чат перед повтором.','Telegram has not confirmed delivery. Refresh before retrying.','טלגרם לא אישר מסירה. רעננו לפני ניסיון נוסף.'):
      trouble==='access'?w('Перевірте доступ до групи.','Проверьте доступ к группе.','Check your group membership.','בדקו את החברות בקבוצה.'):
      trouble==='busy'?w('Бот уже працює в іншій інтеграції.','Бот уже используется.','This bot is already in use.','הבוט כבר בשימוש.'):
      w('Перевірте підключення та оновіть розмову.','Проверьте подключение и обновите чат.','Check the connection and refresh.','בדקו את החיבור ורעננו.')}</p>
  const reset=()=>{issue('');void load(refreshing)}
  const canPair=pair&&pair.until>Date.now()
  const stop=(company:boolean)=>{
    const question=company?w('Видалити бота й локальну історію Telegram для всієї компанії?','Отключить бота и удалить локальные чаты Telegram всей компании?',
      'Remove the bot and local Telegram history for everyone?','לנתק את הבוט ולמחוק את כל היסטוריית הטלגרם המקומית?'):
      w('Від’єднати мій Telegram?','Отключить мой Telegram?','Disconnect my Telegram profile?','לנתק את חשבון הטלגרם שלי?')
    if(window.confirm(question))void mutate(company?{action:'disconnect',stamp:brief?.stamp}:{action:'unlink'})
  }
  return <div className="bt-telegram im-source-panel" data-list={!room}>
    {!room&&!initial&&<div className="im-source-settings" aria-label="Telegram">
      <div className="im-list-top"><div className="im-tools">
        <button type="button" className="ym-icon" aria-label={back} data-tg-back onClick={home}><ArrowLeft size={18}/></button>
        {!room&&<span className="or-seat"><Send size={20} color="var(--accent)"/></span>}<h2>Telegram</h2>
        <button className="ym-icon" aria-label={update} title={update} disabled={busy} onClick={reset}><RefreshCw size={17}/></button>
      </div></div>
      {!room&&warn}
      {!brief&&!trouble&&<p className="ym-loading">Telegram…</p>}
      {brief&&<section className="bt-intro">
        {brief.bot&&<bdi dir="ltr">@{brief.bot}</bdi>}
        {!brief.linked&&<p>{w('Лише нові повідомлення, доступні боту. Особисті діалоги й попередня історія залишаються в Telegram.',
          'Только новые сообщения, доступные боту. Личные чаты и история остаются в Telegram.',
          'Only new messages received by the bot appear here. Private chats and earlier history stay in Telegram.',
          'רק הודעות חדשות שהבוט מקבל יופיעו כאן. השיחות הפרטיות וההיסטוריה נשארות בטלגרם.')}</p>}
        {!brief.enabled&&brief.prepared&&<button type="button" disabled={busy} className="ym-btn ym-primary" data-tg-activate onClick={()=>void mutate({action:'activate'})}>
          <Check size={16}/>{w('Активувати бота компанії','Активировать бота компании','Activate the company bot','הפעלת הבוט הארגוני')}</button>}
        {!brief.enabled&&brief.canConfigure&&brief.manager&&<Setup slot={brief.manager} busy={busy} run={mutate}/>}
        {!brief.enabled&&brief.canConfigure&&!brief.prepared&&!brief.manager&&<>
          <p>{w('Створіть окремого бота в @BotFather. Ключ зберігається зашифрованим на сервері компанії.',
              'Создайте отдельного бота в @BotFather. Ключ хранится на сервере в зашифрованном виде.',
              'Create a dedicated bot in @BotFather. The token is encrypted on the company server.',
              'צרו בוט ייעודי דרך ‎@BotFather. האסימון נשמר מוצפן בשרת הארגון.')}</p>
          <input ref={token} dir="ltr" className="ym-input" type="password" placeholder="BotFather token" aria-label="BotFather token" maxLength={96} autoComplete="off" spellCheck={false}/>
          <label><input type="checkbox" checked={dedicated} onChange={e=>approve(e.target.checked)}/>
            {w('Бот новий і не використовується іншими сервісами','Это новый бот без других интеграций','This bot is new and dedicated to this workspace','זהו בוט חדש וייעודי למרחב הזה')}</label>
          <button className="ym-btn ym-primary" disabled={busy||!dedicated} onClick={()=>{
            const key=token.current?.value.trim();if(!key)return
            if(token.current)token.current.value=''
            approve(false);void mutate({action:'connect',token:key,dedicated:true})
          }}>{connect}</button>
        </>}
        {!brief.enabled&&!brief.canConfigure&&<p>{w('Власник ще не додав бота компанії.','Владелец ещё не добавил бота.','The owner has not connected a bot yet.','הבוט טרם חובר על ידי בעלי המרחב.')}</p>}
        {brief.enabled&&!brief.linked&&(brief.candidate?<><strong><bdi>{brief.candidate.name}</bdi></strong>
          <button disabled={busy} className="ym-btn ym-primary" onClick={()=>void mutate({action:'confirm',ticket:brief.candidate?.ticket})}>
            <Check size={17}/>{w('Це мій акаунт','Это мой аккаунт','This is my account','זה החשבון שלי')}</button>
          <button disabled={busy} className="ym-btn" onClick={()=>void mutate({action:'pair'})}>{w('Інший акаунт','Другой аккаунт','Use a different account','חשבון אחר')}</button></>:
          canPair?<><a className="ym-btn ym-primary" href={pair.url} rel="noreferrer noopener" referrerPolicy="no-referrer" target="_blank">Telegram · Start <ExternalLink size={17}/></a>
            <p>{w('Натисніть Start і поверніться для підтвердження. Посилання діє 8 хвилин.','Нажмите Start и вернитесь для подтверждения. Ссылка действует 8 минут.',
              'Press Start, then return to confirm within 8 minutes.','לחצו על Start וחזרו לאישור תוך 8 דקות.')}</p></>:
            <button disabled={busy} className="ym-btn ym-primary" onClick={()=>void mutate({action:'pair'})}>{connect} Telegram</button>)}
      </section>}
      {brief?.rooms.map(r=><button className="bt-nav" key={r.id} aria-pressed={chosen===r.id} onClick={()=>change(r.id)}>
        {r.group?<Hash size={18}/>:<LockKeyhole size={18}/>}<bdi>{r.name}</bdi></button>)}
      {brief?.linked&&<section className="bt-intro">
        <b>{w('Групи','Группы','Groups','קבוצות')}</b>
        <p>{w('Адміністратор групи дає боту права адміністратора й вмикає синхронізацію.','Администратор группы даёт боту права администратора и включает синхронизацию.',
          'A linked group admin makes the bot an admin and starts sync.','מנהל קבוצה מקושר מעניק לבוט הרשאות ניהול ומפעיל סנכרון.')}</p>
        <code dir="ltr">/bos@{brief.bot}</code>
        <p>{w('Кожен учасник приєднується в групі','Участник подключается из группы','Each member joins in the group','הצטרפות מתוך הקבוצה')}</p>
        <code dir="ltr">/bos_join@{brief.bot}</code>
        <p>{w('Вимкнення адміністратором','Остановка администратором','Stop group sync as admin','עצירה בידי מנהל')}</p>
        <code dir="ltr">/bos_off@{brief.bot}</code>
        <button className="ym-btn" disabled={busy} onClick={()=>stop(false)}><Unplug size={16}/>{w('Від’єднати мій профіль','Отключить мой профиль','Disconnect my profile','ניתוק הפרופיל שלי')}</button>
      </section>}
      {brief?.enabled&&brief.canConfigure&&<section className="bt-intro">
        {!brief.managed&&<details><summary>{w('Замінити токен BotFather','Заменить токен BotFather','Replace BotFather token','החלפת אסימון BotFather')}</summary>
          <p>{w('Новий токен того самого бота. Чати й підключення збережуться.','Новый токен того же бота. Чаты и подключения сохранятся.',
            'Use a fresh token for this bot. Chats and connections are preserved.','אסימון חדש לאותו בוט. הצ׳אטים והחיבורים יישמרו.')}</p>
          <input ref={token} dir="ltr" type="password" className="ym-input" spellCheck={false} maxLength={96} autoComplete="new-password"
            onInput={()=>updated(false)} placeholder="BotFather token" aria-label="BotFather token"/>
          <button disabled={busy} type="button" className="ym-btn" onClick={()=>{
            const key=token.current?.value.trim()
            if(!key||!token.current)return
            token.current.value='';updated(false)
            void mutate({action:'rotate',token:key,stamp:brief.stamp})
          }}>{w('Зберегти токен','Сохранить токен','Save token','שמירת האסימון')}</button>
          {rotated&&<p role="status">{w('Токен оновлено','Токен обновлён','Token updated','האסימון עודכן')}</p>}
        </details>}
        <button disabled={busy} className="ym-btn" onClick={()=>stop(true)}>
        {w('Вимкнути бота компанії','Отключить бота компании','Disconnect company bot','ניתוק הבוט הארגוני')}</button></section>}
    </div>}
    {room?<section className="bt-thread">
      <header><button aria-label={back} className="ym-icon" onClick={()=>change()}><ArrowLeft size={18}/></button><span className="or-seat"><Send size={19}/></span><bdi>{room.name}</bdi>
        <button aria-label={update} className="ym-icon" onClick={reset}><RefreshCw size={17}/></button></header>
      <div className="bt-feed" ref={timeline} onScroll={e=>{const n=e.currentTarget;scroll.current=n.scrollHeight-n.scrollTop-n.clientHeight<90}}>
        {brief?.lines?.length===0&&<p>{w('Нових повідомлень ще немає','Пока нет новых сообщений','No new messages yet','עדיין אין הודעות חדשות')}</p>}
        {brief?.lines?.map(m=><article key={m.id} data-mine={m.mine}>
          <bdi>{m.author}</bdi><p dir="auto">{m.text}</p><time>{new Date(m.at).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'})}</time>
          {room.write&&<button className="ym-icon" aria-label={w('Відповісти','Ответить','Reply','תשובה')} onClick={()=>reply(m)}><Reply size={14}/></button>}
        </article>)}
      </div>
      <footer>{warn}
        {room.write&&<><small>{w('Від імені бота','От имени бота','Sending as','שליחה בשם')} @{brief?.bot}</small>
          {quote&&<div><span>{quote.text}</span><button className="ym-icon" onClick={()=>reply(undefined)} aria-label={w('Скасувати','Отмена','Cancel','ביטול')}><X size={16}/></button></div>}
          <form onSubmit={e=>{e.preventDefault();submit()}}>
            <textarea disabled={busy} rows={2} value={draft} onChange={e=>write(e.target.value)} maxLength={4000}
              aria-label="Telegram" placeholder="Telegram…" onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();submit()}}}/>
            <button className="ym-btn ym-primary" disabled={!draft.trim()||busy||!!trouble} aria-label={w('Надіслати','Отправить','Send','שליחה')}><Send size={17}/></button>
          </form></>}
      </footer>
    </section>:initial?<div className="im-source-settings"><button className="ym-btn" onClick={home}><ArrowLeft size={16}/>{back}</button>{warn||<p role="status">Telegram…</p>}</div>:null}
  </div>
}
