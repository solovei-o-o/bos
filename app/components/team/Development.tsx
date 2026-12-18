'use client'
import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowUpRight,CheckCircle2,Code2,FileCode2,GitBranch,RefreshCw,ShieldCheck,Sparkles,X} from 'lucide-react'
import {api} from '../api'
import {words} from '../../lib/journey'
import {baseline} from '../../lib/provider-profile'
import {useI18n} from '../i18n'
import {AgentBar} from './agent-bar'
import {openMessenger} from './messenger-state'
import './development.css'

type News={checked:number;verified:boolean;release:string|null;failures:string[];checks:string[];rows:{title:string;date:number;url:string;id:string}[]}
type Snapshot={id:string;head:string;path:string;receipt:string;text:string}
type Change={id:string;phase:string;file:string;issue?:string;receipt?:string;model?:string;result?:{ref:string;commit:string}
  preview?:{parser:string;summary:string;edits:{line:number;before:string;after:string}[]}}
type State={native:boolean;owner:boolean;available:boolean;files:Record<string,string>;news?:News;job?:Change;update?:{receipt:string;preview:Change['preview']}}
const path='/api/bos/development'
const send=<T,>(body:object)=>api<T>(path,{method:'POST',body:JSON.stringify(body)})
type W=ReturnType<typeof words>
const stages=(w:W):Record<string,string>=>({
  preparing:w('Готую файл','Готовлю файл','Preparing source','הכנת הקובץ'),
  account:w('Перевіряю акаунт','Проверяю аккаунт','Checking account','בדיקת החשבון'),
  writing:w('Codex готує правку','Codex готовит правку','Codex is drafting','הכנת הצעה'),
  checking:w('Перевіряю синтаксис','Проверяю синтаксис','Checking syntax','בדיקת תחביר'),
  review:w('Перевір зміни','Проверь изменения','Review changes','בדיקת השינויים'),
  saving:w('Створюю гілку','Создаю ветку','Creating branch','יצירת ענף'),
  done:w('Готово в окремій гілці','Готово в отдельной ветке','Ready in a separate branch','מוכן בענף נפרד'),
  failed:w('Правку зупинено','Правка остановлена','Change stopped','השינוי הופסק'),
})
const names=(w:W):Record<string,string>=>({
  chat:w('Команди чату','Команды чата','Chat commands','פקודות צ׳אט'),
  agent:w('Поле повідомлення','Поле сообщения','Composer','כתיבת הודעה'),
  layout:w('Вигляд чату','Вид чата','Chat style','עיצוב הצ׳אט'),
  space:'3D · Workspace',playback:'3D · Playback',core:'Core · Finance',
  liquidity:'Finance · Cash flow',payments:'Finance · AP/AR',reports:'Finance · Reports',finance:'Finance · API',
  guide:'Development guide',provider:'Codex · Compatibility'
})
const reasons=(w:W,key?:string)=>{
  if(['signedOut','setup','unverified','closed','changed','locked','install','policy'].includes(key??''))return w(
    'Перевір свій вхід у ChatGPT та прив’язку робочих чатів на цьому Mac.','Проверь вход в ChatGPT и привязку рабочих чатов на этом Mac.',
    'Check your ChatGPT login and linked Work chats on this Mac.','בדקו את הכניסה ל־ChatGPT וחיבור שיחות העבודה ב־Mac.')
  if(['syntax','ambiguous','proposal'].includes(key??''))return w('Зміни неоднозначні або мають помилку. Уточни запит.','Изменения неоднозначны или содержат ошибку. Уточни запрос.',
    'Ambiguous or invalid edits. Try a more specific request.','השינויים אינם ברורים או אינם תקינים. נסו בקשה מדויקת יותר.')
  if(key==='model')return w('Перевір доступний режим моделі.','Проверь доступный режим модели.','Check available model modes.','בדקו את מצבי המודל הזמינים.')
  if(key==='privacy'||key==='invalid_input')return w('Перевір текст і прибери ключі, паролі та приватні дані.','Проверь текст и убери ключи, пароли и личные данные.',
    'Check the text for credentials and private data.','בדקו שאין סיסמאות או מידע פרטי.')
  return w('Звір доступ і версію файлу. Онови перегляд перед повтором.','Проверь доступ и версию файла. Обнови перед повтором.',
    'Check access and file revision. Refresh before retrying.','בדקו הרשאות וגרסה ורעננו לפני ניסיון נוסף.')
}

export default function Development({demo,tier,exit}:{demo:boolean;tier:'lead'|'control';exit:()=>void}){
  const {locale}=useI18n(),w=words(locale)
  const fmt=(date:number)=>new Date(date).toLocaleDateString(locale,{month:'short',day:'numeric'})
  const pages=names(w)
  const [state,set]=useState<State>(),[error,notice]=useState(''),[saving,busy]=useState(false)
  const [file,pick]=useState('chat'),[text,write]=useState(''),[read,preview]=useState<Snapshot>()
  const [effort,select]=useState(false),[model,known]=useState<{model:string;persistent:boolean}>()
  const [more,toggle]=useState<'scope'|'model'|'quick'|undefined>()
  const [loading,refresh]=useState(false)
  const [color,colorTo]=useState('#6752ca'),[alternative,tryColor]=useState('#007c76')
  const area=useRef<HTMLTextAreaElement>(null)
  const job=state?.job,news=state?.news
  const active=!!job&&!['review','done','failed'].includes(job.phase)
  const live=useRef(true)
  const seq=useRef(0)
  function fail(e:unknown){if(live.current)notice((e as {code?:string})?.code||'unavailable')}
  async function updates(manual=true){
    if(demo)return
    refresh(true)
    try{const {news}=await send<{news:News}>({action:'news',manual})
      if(live.current){
        set(s=>s&&{...s,news})
        await load()
      }
    }catch(e){fail(e)}
    finally{if(live.current)refresh(false)}
  }
  async function load(start=false){
    if(demo)return
    const n=++seq.current
    try{
      const next=await api<State>(path)
      if(!live.current||n!==seq.current)return
      set(next)
      if(start&&next.native&&(!next.news||Date.now()-next.news.checked>=86400000))void updates(false)
      if(start&&next.available)void api<{brain?:typeof model}>('/api/team/connected-agent?view=link')
        .then(({brain})=>{if(live.current)known(brain)}).catch(()=>{})
    }catch(e){if(n===seq.current){set(undefined);preview(undefined);fail(e)}}
  }
  useEffect(()=>{
    live.current=true
    if(!demo)void load(true)
    return ()=>{live.current=false;seq.current++}
  },[demo])
  useEffect(()=>{
    if(!active||!job||saving)return
    const timer=setTimeout(()=>void load(),1350)
    return ()=>clearTimeout(timer)
  },[state,saving])
  async function action(kind:string){
    if(saving||demo||!state?.available)return
    busy(true);notice('');seq.current++
    try{
      if(kind==='source'){
        const {snapshot}=await send<{snapshot:Snapshot}>({action:kind,file})
        if(live.current)preview(snapshot)
      }else {
        const payload=kind==='start'?{action:kind,file,receipt:read?.receipt,prompt:text.trim(),...effort&&model?.persistent?{persistent:model.model}:{}}:
          kind==='rules'?{action:kind,receipt:read?.receipt}:kind==='stage'?{action:kind,id:job?.id,receipt:job?.receipt}:{action:kind,id:job?.id}
        const result=await send<{job?:Change}>(payload)
        if(live.current){
          preview(undefined);set(s=>s&&{...s,job:result.job})
          if(kind==='start')write('')
          if(kind==='discard')await load()
        }
      }
    }catch(e){preview(undefined);fail(e);void load()}
    finally{if(live.current)busy(false)}
  }
  const page=(v:string)=>{preview(undefined);pick(v);toggle(undefined);notice('')}
  const choose=(key:typeof more)=>toggle(more===key?undefined:key)
  const checks:Record<string,string>={
    seat:w('Акаунт','Аккаунт','Account','חשבון'),scope:w('Доступ','Доступ','Access','גישה'),
    synthetic:w('Тестові дані','Тестовые данные','Test data','נתוני בדיקה'),audit:w('Журнал','Журнал','Audit','יומן'),
    human:w('Підтвердження','Подтверждение','Approval','אישור'),permissions:w('Захист сесій','Защита сессий','Session protection','הגנת הפעלות'),
    tools:'MCP',compatibility:'Codex API',mobile:'Mobile'}
  const userModel=model?.model.replace(/^gpt-([\d.]+)-astra$/i,'GPT-$1 Astra')??'Codex'
  const phase=job?.phase??''
  const prompt=w('Яку зміну підготувати?','Какое изменение подготовить?','What would you like to change?','איזה שינוי להכין?')
  const nav=w('До Core','В Core','Back to Core','חזרה ל־Core')
  const skip=w('Відхилити','Отклонить','Discard','דחייה')
  const apply=w('Зберегти в окремій гілці','Сохранить в отдельной ветке','Save to a separate branch','שמירה בענף נפרד')
  const suggestion=w('Уточни підказку першої дії, збережи чотири мови.',
    'Уточни подсказку первого действия, сохрани четыре языка.',
    'Make the first action clearer in all four languages.','הבהירו את הפעולה הראשונה בכל ארבע השפות.')
  const danger=w('У ChatGPT надійдуть лише запит і показаний файл з Git. Прибери приватні дані перед надсиланням.',
    'В ChatGPT уйдут только запрос и показанный файл из Git. Убери личные данные перед отправкой.',
    'ChatGPT will receive your request and the displayed Git file. Check for private data before sending.',
    'הבקשה והקובץ המוצג מ־Git יישלחו ל־ChatGPT. ודאו שאין מידע פרטי.')
  return <div className="bd-lab" data-bos="lab">
    <button className="bd-back" onClick={exit}><ArrowLeft size={16}/>{nav}</button>
    <header><Code2 size={23}/><h2>{w('Розробка bOS','Разработка bOS','Develop bOS','פיתוח bOS')}</h2><bdi>{demo?w('Демо','Демо','Demo','הדגמה'):tier==='control'?'Skydive + Codex':'Codex'}</bdi></header>
    <div className="bd-grid">
      <section className="bc-pane">
        {error&&<div className="bd-info" role="alert">{reasons(w,error)}<button className="ym-btn" onClick={()=>{notice('');void load(true)}}><RefreshCw size={16}/>{w('Оновити','Обновить','Refresh','רענון')}</button></div>}
        {demo?<div className="bd-example">
          <h3><Sparkles size={18}/>{w('Колір дії у чаті','Цвет действия в чате','Chat action color','צבע פעולת הצ׳אט')}</h3>
          <p>{w('Локальний приклад перевірки. Колір зміниться лише на цьому зразку до виходу зі сторінки.',
            'Локальный пример проверки. Цвет меняется только здесь до выхода со страницы.',
            'Practice reviewing a change. Only this sample changes, until you leave the page.',
            'תרגול בדיקת שינוי. רק הדוגמה תשתנה עד ליציאה מהעמוד.')}</p>
          <div className="bd-sample">
            <span>{w('До','До','Before','לפני')}<i style={{background:color}}>Aa</i><code>{color}</code></span>
            <span>{w('Після','После','After','אחרי')}<i style={{background:alternative}}>Aa</i><code>{alternative}</code></span>
          </div>
          <div className="bd-options">{['#6752ca','#007c76','#1358b4','#a33656'].map(c=><button key={c} aria-label={c} style={{background:c}}
            aria-pressed={c===alternative} onClick={()=>tryColor(c)}>{alternative===c&&<CheckCircle2 size={19}/>}</button>)}</div>
          <pre dir="ltr"><del>{'- color: '+color}</del><ins>{'+ color: '+alternative}</ins></pre>
          <div className="bd-row">
            <button className="ym-btn" disabled={color===alternative} onClick={()=>tryColor(color)}>{skip}</button>
            <button data-dev="sample" className="ym-btn ym-primary" disabled={color===alternative} onClick={()=>colorTo(alternative)}>{w('Застосувати у зразку','Применить в примере','Apply to sample','החלה בדוגמה')}</button>
          </div>
          <p>{w('Демо не надсилає код у ChatGPT і не записує файли.','Демо не отправляет код в ChatGPT и не записывает файлы.',
            'No code goes to ChatGPT and no files are written.','קוד לא יישלח ל־ChatGPT וקבצים לא ייכתבו.')}</p>
        </div>:!state?<p>{!error&&'…'}</p>:job?<div className="bd-change" data-phase={phase}>
          <h3 aria-live="polite">{active?<RefreshCw className="bd-busy" size={19}/>:<GitBranch size={19}/>}{stages(w)[phase]}</h3>
          <p>{pages[job.file]} · <bdi>{job.model??'bOS'}</bdi></p>
          {job.preview&&<>
            <h4 dir="auto">{job.preview.summary}</h4>
            {job.preview.edits.map((e,i)=><div key={i}>
              <code dir="ltr">{state.files[job.file]} · L{e.line}</code>
              <pre dir="ltr"><del>{'− '+e.before}</del><ins>{'+ '+e.after}</ins></pre>
            </div>)}
            <p>{w('Структуру перевірено. Код ще потрібно протестувати в окремому середовищі.',
              'Структура проверена. Код нужно протестировать в отдельной среде.',
              'Structure checked. Test the code in isolation before merging.',
              'המבנה נבדק. יש לבדוק את הקוד בסביבה נפרדת לפני מיזוג.')}</p>
          </>}
          {job.result&&<><pre dir="ltr">{job.result.ref+'\n'+job.result.commit}</pre>
            <p>{w('Гілка збережена на цьому Mac. Робочі файли й публічна версія залишилися без змін.',
              'Ветка сохранена на этом Mac. Рабочие файлы и публичная версия без изменений.',
              'Branch saved on this Mac. The checkout and public release are unchanged.',
              'הענף נשמר ב־Mac. קבצי העבודה והגרסה הציבורית לא השתנו.')}</p></>}
          {job.issue&&<p role="alert">{reasons(w,job.issue)}</p>}
          <div className="bd-row">
            <button className="ym-btn" disabled={saving||phase==='saving'} data-dev="discard" onClick={()=>void action('discard')}>
              {active?w('Зупинити','Остановить','Stop','עצירה'):phase==='review'?skip:w('Нова зміна','Новое изменение','New change','שינוי חדש')}</button>
            {phase==='review'&&<button className="ym-btn ym-primary" data-dev="stage" disabled={saving} onClick={()=>void action('stage')}><GitBranch size={16}/>{apply}</button>}
          </div>
        </div>:state.available?<div className="bd-write">
          <label><FileCode2 size={18}/>{w('Що змінюємо','Что меняем','What to change','מה לשנות')}
            <select data-dev="file" value={file} disabled={saving} onChange={e=>page(e.target.value)}>
              {Object.keys(state.files).map(key=><option value={key} key={key}>{pages[key]}</option>)}
            </select>
          </label>
          <code dir="ltr">{state.files[file]}{read&&' · '+read.head.slice(0,9)}</code>
          {read?<><p>{file==='provider'?w('Локальне оновлення правил перевірки.','Локальное обновление правил проверки.','Local review policy update.','עדכון כללי הבדיקה המקומיים.'):danger}</p>
            <pre data-dev="source" dir="ltr">{read.text}</pre>
            {file!=='provider'&&<blockquote dir="auto">{text.trim()}</blockquote>}
            <div className="bd-row">
              <button className="ym-btn" disabled={saving} onClick={()=>preview(undefined)}>{w('Назад','Назад','Back','חזרה')}</button>
              <button className="ym-btn ym-primary" data-dev="start" disabled={saving} onClick={()=>void action(file==='provider'?'rules':'start')}>
                {file==='provider'?w('Порівняти','Сравнить','Compare','השוואה'):w('Надіслати в Codex','Отправить в Codex','Send to Codex','שליחה ל־Codex')}</button>
            </div>
          </>:file==='provider'?<>
            <p>{w('Порівняй базову версію з підтвердженим релізом Codex.','Сравни базовую версию с подтвержденным релизом Codex.',
              'Compare the baseline with the verified Codex release.','השוו את גרסת הבסיס לגרסה המאומתת.')}</p>
            <button className="ym-btn" disabled={saving||!news?.verified} onClick={()=>void action('source')}>{w('Переглянути файл','Посмотреть файл','View file','צפייה בקובץ')}</button>
          </>:<>
            <p>{w('Спершу побачиш, який код отримає агент.','Сначала увидишь, какой код получит агент.',
              'Review the exact code before sharing it with the agent.','בדקו את הקוד המדויק לפני שיתופו עם הסוכן.')}</p>
            {more==='scope'&&<p className="bd-info">{danger}</p>}
            {more==='quick'&&<button className="ym-btn" onClick={()=>{write(suggestion);toggle(undefined);area.current?.focus()}}>{suggestion}</button>}
            {more==='model'&&<div className="bd-row"><bdi>{userModel}</bdi>{model?.persistent&&<button className="ym-btn" aria-pressed={effort} onClick={()=>select(!effort)}>Persistent</button>}</div>}
            <AgentBar field={area} value={text} set={write} title={userModel} mode={effort?'Persistent':w('Перегляд','Просмотр','Preview','תצוגה')}
              prompt={prompt} disabled={saving} more={()=>choose('quick')} permission={()=>choose('scope')} model={()=>choose('model')}
              remote={false} submit={()=>void action('source')} open={more==='quick'}/>
          </>}
        </div>:<>
          <h3><Code2 size={18}/>{w('Підготуй завдання','Подготовь задачу','Prepare a brief','הכנת בקשה')}</h3>
          <p>{state.owner?w('Для роботи з кодом відкрий локальний офіс у застосунку для Mac. Копію шаблону bOS збережи в ~/Developer/bOS.',
            'Для работы с кодом открой локальный офис в приложении для Mac. Сохрани шаблон bOS в ~/Developer/bOS.',
            'Use the local Mac app with a template checkout in ~/Developer/bOS to edit code.',
            'לעריכת קוד פתחו את המשרד המקומי ב־Mac עם עותק Git של התבנית ב־‎~/Developer/bOS.'):
            w('Опиши проблему й очікуваний результат у своєму чаті. Власник зможе переглянути узгоджену пропозицію.',
              'Опиши проблему и ожидаемый результат в своём чате. Владелец сможет проверить согласованное предложение.',
              'Draft a change in your chat. Share the agreed proposal with the owner for review.',
              'הכינו שינוי בצ׳אט ושתפו את ההצעה לבדיקה עם הבעלים.')}</p>
          <button className="ym-btn" onClick={()=>openMessenger({assistant:true,draft:w('Потрібна зміна в bOS. ','Нужно изменение в bOS. ','I need a change in bOS. ','נדרש שינוי ב־bOS. ')})}>Codex <ArrowUpRight size={16}/></button>
        </>}
      </section>
      <section className="bc-pane bd-updates">
        <h3><ShieldCheck size={18}/>{w('Правила перевірки','Правила проверки','Review rules','כללי בדיקה')}</h3>
        <p>{w('Кожна версія зберігає базові правила. Нові релізи можуть додати перевірки.',
          'Каждая версия сохраняет базовые правила. Новые релизы могут добавить проверки.',
          'Baseline rules stay in force. New releases can add checks.',
          'כללי הבסיס נשמרים. גרסאות חדשות יכולות להוסיף בדיקות.')}</p>
        <div className="bd-tags">{Array.from(new Set([...baseline.checks,...news?.checks??[]])).map(s=><span key={s}>{checks[s]}</span>)}</div>
        <p><bdi>Codex CLI · {baseline.release}{news?.verified&&news.release!==baseline.release&&' → '+news.release}</bdi></p>
        {demo?<p>{w('Оновлення вимкнені в демо.','Обновления отключены в демо.','Updates are off in this demo.','עדכונים כבויים בהדגמה.')}</p>:<>
          {state?.owner&&<button className="ym-btn" data-dev="news" disabled={loading} onClick={()=>void updates()}>
            <RefreshCw size={16} className={loading?'bd-busy':''}/>{w('Перевірити OpenAI','Проверить OpenAI','Check OpenAI','בדיקת OpenAI')}</button>}
          {news&&<p>{fmt(news.checked)} · {news.verified?w('Версії збігаються','Версии совпадают','Sources agree','המקורות תואמים'):w('Версія не підтверджена','Версия не подтверждена','Version unverified','גרסה לא אומתה')}
            {!!news.failures.length&&' · '+news.failures.join(', ')}</p>}
          {state?.update&&!job&&<details className="bd-info">
            <summary>{w('Оновлення правил готове','Готово обновление правил','Rule change available','עדכון כללים זמין')}</summary>
            <pre dir="ltr"><del>{state.update.preview?.edits[0].before}</del><ins>{state.update.preview?.edits[0].after}</ins></pre>
            <button className="ym-btn" onClick={()=>page('provider')}>{pages.provider}</button>
          </details>}
          {news?.rows.map(r=><a href={r.url} key={r.url+r.title} rel="noopener noreferrer" target="_blank"><small>{fmt(r.date)}</small><bdi>{r.title}</bdi><ArrowUpRight size={14}/></a>)}
        </>}
      </section>
    </div>
  </div>
}
