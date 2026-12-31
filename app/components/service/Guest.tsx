import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,ArrowUpRight,Check,FileSignature,KeyRound,LockKeyhole,MessagesSquare,Phone,ShieldCheck,Sparkles} from 'lucide-react'
import {LanguageContext,Mark,Notice,Loading,errorMessage,transport,usePolling,useTask,useTerms} from './common'
import type {Brand,Language,Send} from './types'
import {useConversationViewport} from '../team/visual-viewport'
import './guest.css'

const Room=lazy(()=>import('./Room'))
const langs=['uk','en','ru','he'] as const
const startLang=()=>{
  const from=new URLSearchParams(location.search).get('lang')
  const preferred=from||navigator.language.split('-')[0]
  return langs.find(l=>l===preferred)||'uk'
}
export default function Guest({invite}:{invite:string}){
  const [lang,choose]=useState<Language>(startLang)
  useEffect(()=>{
    document.documentElement.lang=lang
    document.documentElement.dir=lang==='he'?'rtl':'ltr'
    document.body.classList.add('bs-client')
    return ()=>document.body.classList.remove('bs-client')
  },[lang])
  return <LanguageContext.Provider value={lang}><Entry invitation={invite} choose={choose}/></LanguageContext.Provider>
}
export type LandingForm={lang:Language;layout:'note'|'choice'|'steps';tone:string;title:string;intro:string;prompt:string;answers:string[];cta:string}
type Greeting=Partial<Brand>&{active:boolean;form?:LandingForm;version?:number;unavailable?:boolean}
const booth=transport('visit'),person=transport('client')
function Entry({invitation,choose}:{invitation:string;choose:(l:Language)=>void}){
  const {w,c,lang}=useTerms()
  const [join,setJoin]=useState(invitation)
  const [rev,change]=useState(0)
  const visit=useRef(crypto.randomUUID()),selected=useRef(!!new URLSearchParams(location.search).get('lang'))
  const check=useCallback(async(signal:AbortSignal)=>{
    const campaign=location.pathname.replace(/\/$/,'')==='/visit'?new URLSearchParams(location.search).getAll('cid'):[]
    const cid=campaign.length===1?campaign[0]:campaign.length>1?'invalid':undefined
    const desk=await booth<Greeting>('welcome',cid?{cid,requestId:visit.current}:{},signal)
    if(!signal.aborted&&desk.form&&!selected.current){choose(desk.form.lang);selected.current=true}
    if(!desk.active)return {desk,id:undefined}
    return {desk,...await person<{id:string}>('identify',{},signal)}
  },[])
  const {data,error,refresh}=usePolling(check,0)
  const [privateBrand,setBrand]=useState<Brand>()
  const [feedback,fail]=useState('')
  const [mode,setMode]=useState(location.pathname.startsWith('/client')?'return':'start')
  const panel=data?.desk
  const member=useMemo(()=>data?.id?transport('client',data.id):null,[data?.id])
  const show:Partial<Brand>=privateBrand??panel??{}
  const area=useConversationViewport(!!member)
  const update=useCallback(()=>{
    history.replaceState(null,'','/client')
    setJoin('');setMode('return');change(n=>n+1);refresh()
  },[refresh])
  const exit=useCallback(async()=>{
    try{await booth('signOut',{room:data?.id});location.replace('/client?lang='+lang)}
    catch(e){fail(errorMessage(w,e))}
  },[w,lang,data?.id])
  useEffect(()=>{document.title=(show.company||'bOS')+' · '+c.service},[show.company,c.service])
  return <div ref={area} className="bs bs-guest" data-tone={panel?.form?.tone??show.tone} data-joined={!!member} dir={lang==='he'?'rtl':'ltr'}>
    <header className="bs-guest-bar"><Mark brand={show}/>
      <div className="bs-row">
        <select aria-label="Language" value={lang} onChange={e=>choose(e.target.value as Language)} data-bs="language">
          {langs.map(k=><option key={k} value={k}>{k.toUpperCase()}</option>)}
        </select>
        {member&&<button type="button" onClick={()=>window.dispatchEvent(new Event('bos-device'))} className="bs-text" data-bs="my-access"><KeyRound size={15}/>{w('Доступ','Доступ','Access','גישה')}</button>}
      </div></header>
    <Notice message={feedback} dismiss={()=>fail('')}/>
    {error?<Notice message={errorMessage(w,error)} retry={refresh}/>:!panel?<Loading/>:
      member&&data?.id?<main className="bs-guest-joined">
        {join&&<Notice message={w('Інший сеанс активний. Вийди перед відкриттям запрошення.','Открыт другой сеанс. Выйди перед входом.','Another session is active. Sign out before using an invite.','יש לצאת מהחשבון הפתוח לפני כניסה עם הזמנה.')} dismiss={()=>setJoin('')}/>}
        <Suspense fallback={<Loading/>}>
          <Room key={data.id+rev} send={member} guest brand={setBrand} exit={exit} expired={()=>location.replace('/client?lang='+lang)}/>
        </Suspense>
      </main>:<Welcome desk={panel} send={booth} join={join} cancelJoin={()=>setJoin('')} mode={mode} modeTo={setMode} ready={update} visitId={visit.current}
        conflict={()=>{visit.current=crypto.randomUUID();refresh()}}/>}
  </div>
}

function Orbit(){
  return <svg className="bs-orbit" viewBox="0 0 480 210" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="bsTrail"><stop stopColor="var(--bs-accent)" stopOpacity=".08"/><stop offset=".48" stopColor="var(--bs-accent)"/><stop offset="1" stopColor="#74ccff" stopOpacity=".22"/></linearGradient>
      <radialGradient id="bsPearl" cx=".35" cy=".2" r=".84"><stop stopColor="#fff"/><stop offset=".31" stopColor="var(--bs-accent)"/><stop offset=".85" stopColor="var(--bs-base)"/><stop offset="1" stopColor="var(--bs-accent)"/></radialGradient>
      <radialGradient id="bsFlare"><stop stopColor="var(--bs-accent)" stopOpacity=".42"/><stop offset="1" stopColor="var(--bs-accent)" stopOpacity="0"/></radialGradient>
    </defs>
    <circle fill="url(#bsFlare)" cx={237} cy={104} r={102}/>
    {[0,1,2].map(i=><ellipse key={i} cx={237} cy={104} rx={193} ry={29+i*9} transform={`rotate(${i*20-20} 237 104)`} stroke="url(#bsTrail)" opacity={.72-.1*i}/>)}
    {[[66,108,8],[145,40,14],[232,110,27],[338,127,10],[389,44,7]].map(([x,y,r],i)=><g key={x} style={{animationDelay:-i+'s'}} className="bs-pearl">
      <circle cx={x} cy={y} r={r*1.4} stroke="var(--bs-accent)" opacity=".29"/>
      <circle cx={x} cy={y} r={r} fill="url(#bsPearl)"/><circle cx={x+r} cy={y-r} r={3} fill="#bceef9"/></g>)}
  </svg>
}
export function FormSample({form,company,mark}:{form:LandingForm;company:string;mark?:string}){
  const desk={form,company,mark,enabled:true,active:false}
  return <LanguageContext.Provider value={form.lang}>
    <div className="bs bs-guest bs-sample" dir={form.lang==='he'?'rtl':'ltr'} data-tone={form.tone}>
      <header className="bs-guest-bar"><Mark brand={desk}/><small>{form.lang.toUpperCase()}</small></header>
      <Welcome sample desk={desk} join="" cancelJoin={()=>{}} mode="start" modeTo={()=>{}} ready={()=>{}}
        send={async()=>{throw Error('preview_only')}}/>
    </div>
  </LanguageContext.Provider>
}
function Welcome({desk,join,cancelJoin,mode,modeTo,ready,send,visitId,conflict,sample}:{desk:Greeting;sample?:boolean;visitId?:string;conflict?:()=>void;join:string;cancelJoin:()=>void;mode:string;modeTo:(s:string)=>void;ready:()=>void;send:Send}){
  const {c,w}=useTerms()
  const [intro,text]=useState(''),[name,rename]=useState(''),[consent,allow]=useState(false),[code,key]=useState('')
  const [preview,review]=useState(false),request=useRef(crypto.randomUUID())
  const [choice,select]=useState<number>(),[details,next]=useState(false),[tested,done]=useState(false)
  const active=desk.enabled&&mode==='start'&&!join,form=active?desk.form:undefined
  const pick=!!form?.answers.length,multi=form?.layout==='steps',first=multi&&!details
  const reset=()=>{review(false);allow(false);select(undefined);next(false);done(false)}
  const {run,error,loading}=useTask(send,ready,()=>{reset();conflict?.()})
  const valid=(!pick||choice!==undefined)&&(first||name.trim().length>=2&&intro.trim().length>=3&&(!preview||consent))
  const field=pick&&form&&<fieldset className="bs-pick"><legend>{form.prompt}</legend>
    {form.answers.map((answer,i)=><label key={i} data-selected={choice===i}>
      <input type="radio" name="bos-answer" data-bs={'answer-'+i} checked={choice===i} required onChange={()=>select(i)}/>
      <span dir="auto">{answer}</span></label>)}</fieldset>
  const sendNow=async()=>{
    if(active&&(!valid||loading))return
    if(join)await run('redeem',{code:join,confirm:true})
    else if(!active)await run('recover',{code:code.trim()})
    else if(first)next(true)
    else if(!preview)review(true)
    else if(sample)done(true)
    else if(consent){
      const cid=new URLSearchParams(location.search).get('cid')
      await run('visit',{requestId:visitId??request.current,name:name.trim(),intro:intro.trim(),allow:true,
        cid:cid||undefined,version:form?desk.version:undefined,answer:pick?choice:undefined})
    }
  }
  const options=[
    [MessagesSquare,w('Поставити запитання','Задать вопрос','Ask a question','שאלה לצוות'),w('Підкажіть, будь ласка, ','Подскажите, пожалуйста, ','Could you help me with ','אשמח לקבל עזרה בנושא ')],
    [Phone,w('Домовитись про дзвінок','Назначить звонок','Plan a call','תיאום שיחה'),w('Хотілося б поговорити через цей кабінет. Зручно буде ','Хочу поговорить в этом кабинете. Мне удобно ','I would like to have a call here. I am available ','אשמח לשיחה כאן. נוח לי ')],
    [FileSignature,w('Обговорити документ','Обсудить документ','Discuss a document','דיון במסמך'),w('Хочу уточнити деталі документа про ','Хочу уточнить детали документа о ','I have questions about the document for ','יש לי שאלות על המסמך בנושא ')],
  ] as const
  return <main className="bs-arrive">
    <section><div className="bs-eyebrow"><i className="bs-dot on"/>{w('Клієнтський простір','Клиентский кабинет','Client workspace','מרחב לקוחות')}</div>
      <h1 dir="auto">{form?.title||desk.headline||w('Над чим працюємо разом?','Над чем работаем вместе?','What can we work on together?','על מה נעבוד יחד?')}</h1>
      <p dir="auto">{form?.intro||desk.intro||w('Напиши команді, обери наступний крок і перевір результат. Розмова, дзвінки й документи залишаться тут.','Напиши команде, выбери следующий шаг и проверь результат. Переписка, звонки и документы останутся здесь.','Talk to the team, choose a next step and review the result. Keep your chat, calls and documents together.','כאן אפשר לדבר עם הצוות, לבחור את הצעד הבא ולבדוק את התוצאה. השיחה, השיחות הקוליות והמסמכים נשארים יחד.')} </p>
      {desk.unavailable?<p role="status" data-bs="gone">{w('Посилання більше не діє. Запитай у команди нове.','Ссылка устарела. Запроси новую у команды.','This link has expired. Ask the team for a new one.','הקישור פג. אפשר לבקש מהצוות קישור חדש.')}</p>:<Orbit/>}
    </section>
    <form className="bs-panel bs-block bs-welcome" data-bs="welcome" onSubmit={e=>{e.preventDefault();void sendNow()}}>
      <div className="bs-between"><span className="bs-badge"><Sparkles size={13}/> bOS</span>
        {active&&<small dir="ltr">{multi?(preview?'03':first?'01':'02'):(preview?'02':'01')} / {multi?'03':'02'}</small>}</div>
      <h2>{join?w('Перейти до запрошення','Открыть приглашение','Open your invitation','פתיחת הזמנה'):!active?w('Повернутись до діалогу','Вернуться к диалогу','Return to your chat','חזרה לשיחה'):
        tested?w('Форму перевірено','Форма проверена','Form tested','הטופס נבדק'):preview?w('Ось що побачить команда','Вот что увидит команда','What the team will see','מה שהצוות יראה'):
        first?w('Обери варіант','Выбери вариант','Choose an option','בחירת אפשרות'):w('Чим можемо допомогти?','Чем можем помочь?','How can we help?','איך נוכל לעזור?')}</h2>
      {join?<p className="bs-hint">{w('Використай посилання лише якщо чекаєш на запрошення. Воно одноразове.','Используй ссылку, только если ждёшь приглашения. Она одноразовая.','Only continue if you expected an invitation. This link works once.','יש להמשיך רק אם חיכית להזמנה. הקישור חד פעמי.')}</p>:
        !active?<><label>{w('Особистий ключ','Личный ключ','Personal key','מפתח אישי')}
          <input type="password" data-bs="key" dir="ltr" autoComplete="current-password" value={code} onChange={e=>key(e.target.value)} required maxLength={60}/></label>
          <small>{w('Ключ створюється в меню «Доступ» із чинного сеансу.','Ключ создаётся в меню «Доступ» из действующего сеанса.','Create a key in Access from your active session.','ניתן ליצור מפתח בתפריט גישה מתוך חיבור פעיל.')}</small></>:
        first?field:
        tested?<><p role="status" data-bs="simulated">{w('Тест завершено. Заявку не створено.','Проверка завершена. Заявки нет.','Preview complete. No inquiry was created.','הבדיקה הסתיימה. לא נוצרה פנייה.')}</p>
          <button type="button" onClick={()=>{reset();rename('');text('')}}>{w('Ще раз','Ещё раз','Start again','שוב')}</button></>:
        preview?<><div className="bs-block bs-inset"><b dir="auto">{name}</b>
          {pick&&choice!==undefined&&<div>{form?.prompt}<br/>{form?.answers[choice]}</div>}<p className="bs-pre">{intro}</p></div>
          <button type="button" className="bs-text" onClick={()=>{review(false);allow(false)}}>{c.edit}</button>
          <label className="bs-tick"><input data-bs="consent" type="checkbox" checked={consent} onChange={e=>allow(e.target.checked)}/>{w('Дозволяю зберегти ім’я та запит для обговорення в цьому кабінеті.','Разрешаю сохранить имя и запрос для обсуждения в этом кабинете.','Save my name and request to discuss them in this workspace.','אני מסכים לשמירת השם והפנייה לצורך השיחה כאן.')}</label></>:
        <>{multi?<button type="button" className="bs-text" onClick={()=>next(false)}>{c.edit} · {form?.answers[choice??0]}</button>:field}
          <label>{c.name}<input data-bs="name" autoComplete={sample?'off':'given-name'} value={name} required minLength={2} maxLength={88} onChange={e=>rename(e.target.value)}/></label>
          <label>{(form&&!pick&&form.prompt)||w('Твій запит','Твой запрос','Your request','הפנייה שלך')}
            <textarea data-bs="intro" rows={4} required minLength={3} maxLength={1800} value={intro} onChange={e=>text(e.target.value)} placeholder={w('Що хочеш отримати в результаті?','Какой результат нужен?','What result would you like?','מה התוצאה הרצויה?')}/></label>
          {!form&&!intro.trim()&&<div className="bs-row bs-templates">{options.map(([Icon,name,value])=><button type="button" key={name} onClick={()=>{text(value);document.querySelector<HTMLTextAreaElement>('[data-bs=intro]')?.focus()}}><Icon size={14}/>{name}</button>)}</div>}
          <small className="bs-row"><LockKeyhole size={13}/>{w('Тільки тут, поки не надішлеш','Только здесь до отправки','Private until you share it','פרטי עד השליחה')}</small>
        </>}
      <Notice message={error}/>
      {!tested&&<button type="submit" className="bs-primary" data-bs="enter" disabled={loading||!!active&&!valid}>
        {loading?c.loading:join?c.accept:!active?c.open:preview?(sample?w('Завершити тест','Завершить тест','Finish test','סיום הבדיקה'):c.send):first?w('Далі','Далее','Continue','המשך'):form?.cta||w('Переглянути запит','Проверить запрос','Review request','בדיקת הפנייה')}{preview?<Check size={17}/>:<ArrowRight size={17} className="bs-flip"/>}</button>}
      {sample?null:join?<button type="button" className="bs-text" onClick={cancelJoin}>{c.cancel}</button>:
        desk.enabled&&<button type="button" className="bs-text" data-bs="switch" onClick={()=>{reset();modeTo(active?'return':'start')}}>{active?w('У мене є ключ','У меня есть ключ','I have a key','יש לי מפתח'):w('Почати новий діалог','Новая беседа','Start a new conversation','התחלת שיחה חדשה')}<ArrowUpRight size={15}/></button>}
    </form>
    <footer className="bs-between"><small>Powered by bOS</small><small className="bs-row"><ShieldCheck size={14}/>{w('Керуй доступом до розмови','Управляй доступом к беседе','You control access to your conversation','השליטה בגישה לשיחה בידיים שלך')}</small></footer>
  </main>
}
