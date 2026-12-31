// Runs only at the new company's HTTPS origin. It contains no analytics,
// third-party scripts, public installer API client or external AI fallback.
import {useEffect,useRef,useState} from 'react'
import {LoaderCircle} from 'lucide-react'
import {deskAddress} from '../../../app/lib/workspace-entry.mjs'
import {PickOffice,packagesFor} from './package.jsx'
import {decodeChoice} from '../../../app/components/team/store/files'
import {labels} from '../../../app/components/team/store/labels'
import {mount,Jump,Warning,Secret,Primary} from './frame.jsx'

const suffix=/\/p\.([A-Za-z0-9_-]+)$/.exec(location.hash)
let choice=null,invalidChoice=false
if(suffix){
  try{choice=decodeChoice(suffix[1])}catch{invalidChoice=true}
  history.replaceState(null,'',location.pathname+location.hash.slice(0,suffix.index))
}
const grant=location.hash.match(/^#([a-f0-9]{64})(?:\/(?:uk|ru|en|he)(?:\/(4b|9b|35b))?)?$/)
const code=grant?.[1]
const vastConsole='https://cloud.vast.ai/instances/'
const extra={
  link:['Відкрийте одноразове посилання, отримане під час встановлення.','Use the one-time setup link.','Откройте одноразовую ссылку из установщика.','פתחו את קישור ההתקנה החד־פעמי.'],
  expired:['Час дії посилання минув.','This link has expired.','Срок ссылки истёк.','תוקף הקישור פג.'],
  paused:['Завантаження зупинилося. Перевірте диск, пам’ять і мережу сервера.','Download paused. Check server storage, memory and network.','Загрузка приостановлена. Проверьте диск, память и сеть сервера.','ההורדה הושהתה. בדקו דיסק, זיכרון ורשת בשרת.'],
  identity:['Перевірте назву, електронну адресу та пароль.','Check your company, email and password.','Проверьте название, адрес и пароль.','בדקו שם חברה, דוא״ל וסיסמה.'],
  office:['Перевірте установку на сервері.','Check the server installation.','Проверьте установку на сервере.','בדקו את התקנת השרת.'],
  key:['Перевірте ключ Vast.ai та його дозволи.','Check your Vast.ai key and permissions.','Проверьте ключ Vast.ai и права.','בדקו את מפתח Vast.ai והרשאותיו.'],
  declined:['Перевірте баланс та доступність GPU у Vast.ai.','Check your Vast.ai balance and GPU availability.','Проверьте баланс и доступность GPU в Vast.ai.','בדקו יתרה וזמינות GPU ב־Vast.ai.'],
  gpu:['Показати ціни GPU','Get GPU prices','Показать цены GPU','הצגת מחירי GPU'],
  capacity:['Вільних GPU для цієї моделі немає. Виберіть меншу модель або спробуйте пізніше.','No suitable GPU. Choose a smaller model or retry later.','Свободного GPU для этой модели нет. Выберите меньшую модель или повторите позже.','אין GPU מתאים. בחרו מודל קטן יותר או נסו שוב מאוחר יותר.'],
  approve:['Підтверджую оренду у Vast.ai. Оплата за диск триває й після зупинки. Для припинення всіх нарахувань видаліть GPU у Vast.ai.','I approve the Vast.ai rental. Disk charges continue while stopped. Destroy the instance in Vast.ai to end all charges.','Подтверждаю аренду в Vast.ai. Диск оплачивается и после остановки. Чтобы прекратить все списания, удалите инстанс в Vast.ai.','אני מאשר את השכרת Vast.ai. עלות דיסק נמשכת גם בעצירה. למחיקת כל החיובים יש להסיר את המופע ב־Vast.ai.'],
  idle:['Пауза GPU після останньої відповіді','Pause GPU after the last reply','Пауза GPU после последнего ответа','השהיית GPU אחרי התשובה האחרונה'],
  manual:['Вручну · запустити зараз','Manual · start now','Вручную · запустить сейчас','ידני · להפעיל עכשיו'],
  minutes:['хв','min','мин','דק׳'],
  onDemand:['Перший запит команди запустить GPU та завантажить модель. Після паузи GPU може бути зайнята.',
    'The first team request starts the GPU and loads the model. This takes time. The same GPU may be busy after a pause.',
    'Первый запрос команды запустит GPU. Загрузка модели займёт время. После паузы GPU может быть занята.',
    'הבקשה הראשונה של הצוות מפעילה את המעבד וטוענת את המודל. זה עשוי לקחת זמן. אחרי השהיה ייתכן שהמעבד יהיה תפוס.'],
  permitAuto:['Підтверджую оренду, платні автозапуски та збереження ключа Vast.ai зашифрованим на цьому VPS. Диск оплачується і під час паузи. Для припинення всіх нарахувань видаліть інстанс у Vast.ai.',
    'I approve the rental, paid automatic starts and encrypted storage of the Vast.ai key on this VPS. Disk charges continue while paused. Destroy the instance in Vast.ai to end all charges.',
    'Подтверждаю аренду, платные автозапуски и хранение ключа Vast.ai в зашифрованном виде на этом VPS. Во время паузы оплачивается диск. Чтобы прекратить начисления, удалите инстанс в Vast.ai.',
    'אני מאשר את ההשכרה, הפעלה אוטומטית בתשלום ושמירה מוצפנת של מפתח Vast.ai בשרת הזה. האחסון בתשלום גם בהשהיה. לסיום כל החיובים יש למחוק את המופע ב־Vast.ai.'],
  powerIssue:['Офіс готовий. Ключ не збережено. У розділі «Конектори» виберіть «ШІ для тредів» і налаштуйте автопаузу.', 'Office ready. Key not saved. Open Connectors → AI for threads to set up automatic pause.',
    'Офис готов. Ключ не сохранён. Откройте Коннекторы → ИИ для тредов и настройте автопаузу.', 'המשרד מוכן. המפתח לא נשמר. להגדרת השהיה אוטומטית פתחו את ״בינה מלאכותית לשיחות״ בחיבורים.'],
  contract:['Оренда GPU','GPU rental','Аренда GPU','השכרת GPU'],
  unknown:['Перевірте замовлення в кабінеті Vast.ai. Повторний запит не надсилали.','Check your Vast.ai instance. No duplicate order was made.','Проверьте заказ в Vast.ai. Повторного запроса не было.','בדקו את המופע ב־Vast.ai. לא נשלחה הזמנה כפולה.'],
  conditional:['Вартість включає вибраний диск. Окремо оплачується трафік за ГБ.','The selected disk is included. Traffic is billed separately per GB.','В стоимость входит диск. Трафик оплачивается отдельно за ГБ.','הדיסק כלול במחיר. תעבורה מחויבת בנפרד לכל GB.'],
  gpuTip:['Ключ обробить тільки цей сервер і Vast.ai. Орендований GPU отримує погоджені тексти запитів.','Only this server and Vast.ai process the key. The rented GPU receives prompts you approve.','Ключ обрабатывают только этот сервер и Vast.ai. На GPU поступают одобренные вами запросы.','המפתח עובר רק בשרת הזה וב־Vast.ai. רק בקשות שאישרתם מועברות ל־GPU השכור.'],
  loading:['Завантажуємо Qwen','Downloading Qwen','Загружаем Qwen','מורידים Qwen'],
  auto:['Відкриємо офіс автоматично. Залиште вкладку відкритою.','Keep this tab open. Your office will open automatically.','Оставьте вкладку открытой. Офис откроется автоматически.','השאירו לשונית זו פתוחה. המשרד ייפתח באופן אוטומטי.'],
  review:['Розрахунок перед орендою','Review before rental','Расчёт перед арендой','בדיקה לפני השכרה'],
  loginFailed:['Після запуску ввійдіть у свій офіс збереженим паролем.','Once ready, sign in with your saved password.','Когда офис запустится, войдите с сохранённым паролем.','לאחר ההפעלה התחברו עם הסיסמה ששמרתם.']
}
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function setup(op,data={}){
  const response=await fetch('/setup',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{'content-type':'application/json','x-bos-setup':'1'},body:JSON.stringify({code,op,...data}),
    signal:AbortSignal.timeout(58000)})
  if(!response.headers.get('content-type')?.includes('application/json'))throw Error()
  const result=await response.json()
  if(!response.ok||result?.error)throw Object.assign(Error('setup'),{issue:result?.error})
  return result
}
async function online(){
  try{
    const r=await fetch('/crm',{method:'HEAD',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)})
    return r.ok&&!!r.headers.get('x-bos-web-release')
  }catch{return false}
}
async function enter(credentials){
  for(let n=0;n<150;n++){
    if(await online()){
      if(credentials){
        try{
          await fetch('/api/leadgen/auth/login',{method:'POST',credentials:'same-origin',cache:'no-store',
            headers:{'content-type':'application/json'},redirect:'error',body:JSON.stringify(credentials),signal:AbortSignal.timeout(15000)})
        }catch{}
      }
      location.replace(deskAddress)
      return true
    }
    await wait(1800)
  }
  return false
}
function Claim({lang,t,n,err}){
  const [packages,pickPackages]=useState(choice)
  const [unreadable,mark]=useState(invalidChoice)
  const msg=k=>extra[k]?.[n]??err(k)
  const [office,setOffice]=useState(null)
  const [issue,warn]=useState(code?null:'link'),[busy,lock]=useState(false)
  const [waiting,queue]=useState(null),[receipt,opening]=useState(null)
  const [name,company]=useState(''),[mail,email]=useState(''),[pass,password]=useState('')
  const [idleMinutes,idle]=useState(5)
  const [model,choose]=useState(grant?.[2]||'35b'),[api,key]=useState('')
  const [options,list]=useState([]),[offer,select]=useState(null),[yes,approve]=useState(false)
  const once=useRef(false)
  const remote=office?.selected==='vast'
  const check=async op=>{
    try{setOffice(await setup(op));warn(null)}
    catch(e){warn(e.issue||'provider')}
  }
  useEffect(()=>{
    if(!code||receipt||waiting||busy)return
    if(!office&&!issue)void check('state')
    if(office?.phase==='loading'&&issue!=='provider'){
      const id=setTimeout(()=>check('state'),2200)
      return ()=>clearTimeout(id)
    }
  },[office,waiting,receipt,busy,issue])

  const reset=()=>{approve(false);select(null);list([]);warn(null)}
  const get=async e=>{
    e.preventDefault()
    if(busy)return
    reset();lock(true)
    try{
      const data=await setup('list',{key:api.trim(),model})
      list(data.offers);select(data.offers[0])
    }catch(error){warn(error.issue||'provider')}
    finally{lock(false)}
  }
  const install=async e=>{
    e.preventDefault()
    if(busy||unreadable||once.current||!office||remote&&(!yes||!offer))return
    once.current=true
    lock(true);warn(null)
    const details={email:mail.trim(),company:name.trim(),password:pass,packages:packagesFor(packages)}
    try{
      if(!remote){
        let snapshot=office
        while(snapshot.phase==='loading'){
          queue('loading')
          await wait(2000)
          snapshot=await setup('state')
          setOffice(snapshot)
        }
        if(snapshot.phase!=='ready'){queue(null);return}
      }
      queue('create')
      let result
      try{
        result=await setup('install',{...details,...(remote?{key:api.trim(),model,quote:offer.quote,consent:yes,idleMinutes,powerConsent:!!idleMinutes&&yes}:{})})
      }catch(error){
        if(error.issue)throw error
        // The setup process hands the socket to the new office. A lost
        // receipt never replays the install or creates a second GPU.
        if(await online())result={installed:true}
        else throw error
      }
      if(!result?.installed)throw Error()
      history.replaceState(null,'','/#'+lang)
      opening(result);queue(null);key('');company('');email('');password('')
      const login={login:details.email,password:details.password}
      if(result.gpu?.receipt==='unknown'||result.gpu?.powerIssue)return
      if(!await enter(login))warn('loginFailed')
    }catch(error){
      if(remote)reset()
      warn(error.issue||'provider')
      queue(null)
    }finally{lock(false);once.current=false}
  }
  const status=office?.phase==='loading'?<div className="stack">
    <strong className="status"><LoaderCircle className="spin"/>{msg('loading')} · {office.progress}%</strong>
    <progress max={100} value={office.progress} aria-label={msg('loading')}/>
  </div>:null
  if(receipt||waiting){
    const unknown=receipt?.gpu?.receipt==='unknown'
    return <section className="panel stack">
      <h1>{t(unknown?'ready':waiting==='create'?'create':'readyNow')}</h1>
      {status}
      {receipt?.gpu&&<><strong>{msg('contract')} · <bdi>{receipt.gpu.label}</bdi></strong><Jump href={vastConsole}>Vast.ai</Jump></>}
      <p className="note">{unknown?msg('unknown'):receipt?.gpu?.powerIssue?msg('powerIssue'):msg('auto')}</p>
      <Warning message={issue&&msg(issue)}/>
      {(unknown||receipt?.gpu?.powerIssue||issue)&&<Primary onClick={()=>location.replace(deskAddress)}>{t('jump')}</Primary>}
    </section>
  }
  if(!office||issue==='link'||issue==='expired'){
    return <section className="panel stack">
      <h1>{t('identity')}</h1>{issue?<><Warning message={msg(issue)}/>
        {['link','expired'].includes(issue)?<p>{t('recover')} <code>sudo bos-x-link</code></p>:
          <Primary onClick={()=>check('state')}>{t('retry')}</Primary>}</>:<LoaderCircle className="spin"/>}
    </section>
  }
  if(office.phase==='paused')return <section className="panel stack">
    <h1>{t('aiSetup')}</h1><p>{msg('paused')}</p>
    <Primary onClick={()=>check('resume')}>{t('retry')}</Primary>
  </section>
  if(remote&&!offer)return <form className="panel stack" onSubmit={get}>
    <h1>{msg('contract')}</h1>
    <label className="field">{t('type')}<select value={model} onChange={e=>choose(e.target.value)} disabled={busy}>
      <option value="35b">Qwen3.6 35B A3B · 32 GB VRAM</option>
      <option value="9b">Qwen3.5 9B · 12 GB VRAM</option>
      <option value="4b">Qwen3.5 4B · 8 GB VRAM</option>
    </select></label>
    <Secret t={t} id="vast" placeholder={t('paste')} value={api} onChange={e=>key(e.target.value)} disabled={busy} maxLength={512}>
      <span><label htmlFor="vast">Vast.ai API</label><Jump href="https://cloud.vast.ai/manage-keys/">{t('where')}</Jump></span>
    </Secret>
    <p className="note">{msg('gpuTip')}</p>
    <Warning message={issue&&msg(issue)}/>
    <Primary busy={busy}>{msg('gpu')}</Primary>
  </form>
  return <form className="panel stack" data-gpu-setup={remote||undefined} onSubmit={install}>
    {remote&&<button type="button" className="back" onClick={reset} disabled={busy}>‹ {t('back')}</button>}
    <h1>{t('identity')}</h1>
    {status}
    <fieldset className="stack" disabled={busy}>
      {remote&&<><label className="field">{msg('review')}<select dir="ltr" value={offer.quote} onChange={e=>{select(options.find(p=>p.quote===e.target.value));approve(false)}}>
        {options.map(p=><option key={p.quote} value={p.quote}>${p.hourly}/{t('hour')} · {p.gpu} · {p.region}</option>)}
      </select></label>
        <small><bdi>{offer.disk} GB · ${offer.storage}/GB/{t('month')} · ↓ ${offer.down}/GB · ↑ ${offer.up}/GB</bdi><br/>{msg('conditional')}</small>
        <label className="field idle-time">{msg('idle')}<select id="gpu-idle" value={idleMinutes} onChange={e=>{idle(Number(e.target.value));approve(false)}}>
          {[2,5,10,15,30].map(m=><option key={m} value={m}>{m} {msg('minutes')}</option>)}
          <option value={0}>{msg('manual')}</option></select></label>
        {!!idleMinutes&&<small>{msg('onDemand')}</small>}</>}
      <PickOffice lang={lang} value={packages} select={v=>{pickPackages(v);mark(false);approve(false)}} internal disabled={busy}/>
      {unreadable&&<p role="alert">{labels(lang).word('invalid')}</p>}
      <div className={remote?'gpu-owner':'stack'}>
      <label className="field">{t('company')}<input dir="auto" autoComplete="organization" required value={name} onChange={e=>company(e.target.value)} minLength={2} maxLength={100}/></label>
      <label className="field">{t('email')}<input dir="ltr" required type="email" name="email" autoComplete="username" value={mail} onChange={e=>email(e.target.value)} maxLength={100}/></label>
      </div>
      <Secret t={t} id="owner-password" name="password" autoComplete="new-password" placeholder={t('passTip')} minLength={16} maxLength={128}
        value={pass} onChange={e=>password(e.target.value)}><label htmlFor="owner-password">{t('password')}</label></Secret>
      {remote?<label className="terms"><input type="checkbox" required checked={yes} onChange={e=>approve(e.target.checked)}/>{msg(idleMinutes?'permitAuto':'approve')}</label>:<p className="note">{t(office.selected==='web'?'webHelp':'direct')}</p>}
    </fieldset>
    <Warning message={issue&&msg(issue)}/>
    <Primary disabled={unreadable||remote&&!yes} busy={busy}>{t(remote?'go':'create')}</Primary>
  </form>
}
mount(Claim,{privateOffice:true})
