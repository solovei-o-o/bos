import {useDraftField} from '../useDraftField'
import {clientName} from '../../lib/frontier'
import {useContext,useCallback,useEffect,useRef,useState} from 'react'
import {ArrowRight,BookCheck,ChevronDown,LoaderCircle,Send,Sparkles,X} from 'lucide-react'
import {api,jsonBody} from '../api'
import {Pilot} from '../team/pilot'
import {ServiceFeed} from './Signal'
import {companionFor} from '../../lib/astra'
import {agentPath,providerName,type Availability,type Turn} from '../../lib/connected-agents'
import {containsCredential} from '../../lib/private-text'
import {usePolling,useTerms,errorMessage} from './common'
import type {Brief,DeskProps} from './types'

type Props=Pick<DeskProps,'run'|'loading'|'warn'|'d'>&{active:boolean;share:(s:string)=>void;propose:(s:string,x:string[])=>void}
type Personal='codex'|'claude'|'mcp'
type Job={id:string;provider:Personal;prompt:string}
const links=(signal:AbortSignal)=>api<Availability>(agentPath+'?view=link',{signal})
const post=(body:object)=>api(agentPath,{method:'POST',...jsonBody(body)})
const choices=(s:string)=>{
  const lines=s.split('\n').map(x=>x.replace(/^\s*(?:(?:\d+[.)]|[•*-])\s+)?/u,'').trim()).filter(Boolean)
  return lines.length>=3&&lines.length<=5&&lines[0].length<=420&&lines.slice(1).every(x=>x.length<=175)&&
    new Set(lines).size===lines.length?lines:null
}
export function PrivateAgent({active,d,share,propose,run,loading,warn}:Props){
  const {w,c,stages,date}=useTerms()
  const guest=d.self.side==='client',brief=d.brief
  const [job,start]=useState<Job>()
  const [manual,pick]=useState<Personal>()
  const [prompt,set]=useState(''),[code,change]=useState('')
  const question=useDraftField<HTMLTextAreaElement>(prompt)
  const [preview,review]=useState<{job:Job;code:string;device:string|null}>()
  const [busy,wait]=useState(false),lock=useRef(false)
  const {data:link}=usePolling(links,18000,active&&!guest&&!d.case.disabled)
  const engines=link?.engines.filter((p):p is 'codex'|'claude'=>p!=='research')??[]
  const provider=manual??engines[0]??'mcp'
  const valid=provider==='mcp'?/^BOS[12]\.(codex|claude|openclaw|hermes|qwencode|mcp)\.[A-Za-z0-9_-]{43}$/.test(code.trim()):!!link?.device&&engines.includes(provider)
  const native=job&&job.provider!=='mcp'?job:undefined
  const [finished,end]=useState<Turn>()
  const read=useCallback((signal:AbortSignal)=>api<Turn>(agentPath+'?view=draft&id='+native?.id,{signal}),[native?.id])
  const {data:r,error,refresh}=usePolling(read,2200,active&&!!native&&!finished)
  useEffect(()=>{
    if(r?.id===native?.id&&r&&!['waiting','running'].includes(r.state))end(r)
  },[r,native?.id])
  useEffect(()=>{if(brief&&job?.provider==='mcp')start(undefined)},[brief,job])
  const answer=brief?.answer??finished?.answer
  const decision=answer?choices(answer):null
  const open=!!(job||brief)
  const failure=!!finished&&!answer
  const processing=!!brief?.read||r?.state==='running'
  const stats=stages[d.case.stage]+' · '+d.decisions.filter(o=>!['accepted','declined','withdrawn'].includes(o.state)).length+' '+
    w('відкритих рішень','открытых решений','open decisions','החלטות פתוחות')+' · '+d.documents.filter(v=>v.status==='pending').length+' '+
    w('документів до підпису','документов на подпись','documents to sign','מסמכים לחתימה')
  const suggest=w('Допоможи сформулювати питання і два варіанти наступного кроку. Напиши три рядки без нумерації.',
    'Помоги сформулировать вопрос и два варианта следующего шага. Напиши три строки без нумерации.',
    'Help me write a question and two possible next steps. Give three plain lines without numbering.',
    'עזרה בניסוח שאלה ושתי אפשרויות להמשך. נא להשיב בשלוש שורות ללא מספור.')
  const robot=useContext(ServiceFeed)?.pilot??companionFor(d.case.id)
  const recipient=provider==='mcp'?'MCP':providerName[provider]
  const name=brief?clientName[brief.client]:native?providerName[native.provider as 'codex'|'claude']:recipient
  async function ask(){
    if(!preview||lock.current||loading)return
    lock.current=true;wait(true)
    const {job:j,code:key,device}=preview
    try{
      if(j.provider==='mcp'){
        if(!await run<Brief>('brief',{requestId:j.id,prompt:j.prompt,code:key,confirm:true}))return
      }else await post({action:'ask',id:j.id,engine:j.provider,device,prompt:j.prompt,context:''})
      start(j);change('');set('');review(undefined);end(undefined)
    }catch(e){warn(errorMessage(w,e))}
    finally{wait(false);lock.current=false}
  }
  async function reset(){
    if(lock.current||loading)return
    lock.current=true;wait(true)
    try{
      if(brief&&!await run('eraseBrief',{id:brief.id}))return
      if(native&&!finished&&!error)await post({action:'cancel',id:native.id})
      end(undefined);start(undefined);pick(undefined);warn('')
    }catch(e){warn(errorMessage(w,e));refresh()}
    finally{wait(false);lock.current=false}
  }
  if(d.case.disabled)return null
  const check=preview?.job.provider
  return <section className="bs-inset bs-block bs-agent" data-bs="agent">
    <div className="bs-between"><div className="bs-row">
      <Pilot pilot={robot} alive={open} joy={!!answer} sad={failure}/>
      <div className="bs-compact"><b>{w('Приватна чернетка','Личный черновик','Private draft','טיוטה פרטית')}</b>
        <small>{w('Ти вирішуєш, що показати в діалозі','Ты выбираешь, чем поделиться','You choose what goes into the chat','בחירת תוכן השיתוף היא שלך')}</small>
      </div></div>
      {open||preview?<b dir="ltr">{check&&check!=='mcp'?providerName[check]:preview?preview.code.split('.')[1]:name}</b>:
        <select value={provider} onChange={e=>pick(e.target.value as Personal)} aria-label={w('Агент','Агент','Agent','סוכן')} data-bs="provider">
          {engines.map(v=><option key={v} value={v}>{providerName[v]}</option>)}<option value="mcp">MCP</option>
        </select>}
    </div>
    {open?<div className="bs-block" aria-live="polite">
      <blockquote dir="auto" className="bs-pre">{brief?.prompt??job?.prompt}</blockquote>
      {answer?<><div className="bs-compact">
        <small>{w('Чернетка асистента','Черновик ассистента','Assistant draft','טיוטת העוזר')} · {name}</small>
        <p dir="auto" className="bs-pre" data-bs="private-answer">{answer}</p>
        </div>
        <div className="bs-row">
          {answer.length<=4000&&<button data-bs="prepare-answer" className="bs-primary" type="button" onClick={()=>share(answer)}>
            {w('У редактор чату','В редактор чата','Edit in chat','לעריכה בשיחה')}<ArrowRight size={15} className="bs-flip"/></button>}
          {decision&&<button data-bs="prepare-choice" type="button" onClick={()=>propose(decision[0],decision.slice(1))}>
            <BookCheck size={14}/>{w('Оформити як рішення','Оформить как решение','Review as decision','סקירה כהחלטה')}</button>}
          {answer.length>4000&&<small>{w('Вибери фрагмент до 4 000 знаків.','Выбери фрагмент до 4 000 знаков.','Select up to 4,000 characters.','ניתן לבחור עד 4,000 תווים.')}</small>}
        </div></>:error||failure?<div className="bs-row"><span className="bs-bad">{w('Немає відповіді','Нет ответа','No reply','אין תשובה')}</span>
          {error?<button type="button" onClick={refresh}>{c.retry}</button>:null}</div>:
        <span className="bs-row"><LoaderCircle size={15} className="bs-spinner"/>{processing?
          w('Запит отримано. Чекаю на чернетку…','Запрос получен. Жду черновик…','Question received. Waiting for a draft…','הבקשה התקבלה. בהמתנה לטיוטה…'):
          w('Очікую на агента…','Жду агента…','Waiting for the agent…','ממתין לסוכן…')}</span>}
      {brief&&!answer&&<small>{w('У тому ж чаті агента попроси прочитати bos_private_brief і повернути відповідь через bos_return_draft.',
        'В том же чате агента попроси прочитать bos_private_brief и ответить через bos_return_draft.',
        'In the same agent chat, ask it to read bos_private_brief and respond using bos_return_draft.',
        'באותה שיחה יש לבקש מהסוכן לקרוא bos_private_brief ולהשיב דרך bos_return_draft.')}</small>}
      <div className="bs-between"><small>{brief?w('Доступно тут до ','Доступно здесь до ','Available here until ','זמין כאן עד ')+date(brief.expires,true):
        native?w('Історія у приватному чаті','История в личном чате','Saved to private chat','נשמר בשיחה הפרטית'):''}</small>
        <button type="button" data-bs="end-brief" disabled={busy||loading} onClick={()=>void reset()} className="bs-text"><X size={14}/>{brief?
          w('Стерти з bOS','Удалить из bOS','Clear from bOS','הסרה מ־bOS'):answer||failure||error?c.close:c.stop}</button>
      </div>
    </div>:preview?<div className="bs-block">
      <span className="bs-eyebrow">{w('До агента піде цей текст','Агент получит этот текст','Text the agent will receive','הטקסט שיישלח לסוכן')}</span>
      <blockquote className="bs-pre" dir="auto" data-bs="prompt-preview">{preview.job.prompt}</blockquote>
      <small>{check==='mcp'?w('У bOS запит і чернетка зникнуть через 10 хвилин. У провайдера може залишитися копія.',
        'В bOS запрос и черновик исчезнут через 10 минут. У провайдера может остаться копия.',
        'The question and draft expire here in ten minutes. Your provider may keep a copy.',
        'ב־bOS השאלה והטיוטה יימחקו אחרי עשר דקות. הספק עשוי לשמור עותק.'):
        w('Запит і відповідь залишаться у твоєму приватному чаті. Використовується підключення твого Mac.',
          'Запрос и ответ сохранятся в твоём личном чате. Используется подключение твоего Mac.',
          'The exchange stays in your private chat. Your paired Mac processes the request.',
          'השיחה תישמר בצ׳אט הפרטי ותטופל ב־Mac המקושר.')}</small>
      <div className="bs-row"><button type="button" disabled={busy} onClick={()=>review(undefined)}>{c.edit}</button>
        <button className="bs-primary" type="button" disabled={busy||loading} data-bs="agent-approve" onClick={()=>void ask()}><Send size={14}/>{c.send}</button></div>
    </div>:<>
      <textarea data-bs="agent-question" aria-label={w('Запит до асистента','Вопрос ассистенту','Ask my assistant','שאלה לעוזר')} dir="auto" ref={question} onChange={e=>set(e.target.value)} maxLength={900}
        placeholder={w('Що хочеш з’ясувати?','Что хочешь выяснить?','What do you want to work out?','מה נרצה לברר?')}/>
      <div className="bs-row">
        {!prompt&&<button type="button" className="bs-text" data-bs="suggest" onClick={()=>set(suggest)}><Sparkles size={14}/>{w('Запропонувати кроки','Предложить шаги','Suggest steps','הצעת צעדים')}</button>}
        <button type="button" className="bs-text" data-bs="insert-state" disabled={prompt.includes(stats)||prompt.length+stats.length>898} onClick={()=>set([prompt,stats].filter(Boolean).join('\n'))}>+ {stats}</button>
      </div>
      {provider==='mcp'&&<details open={!!prompt} onToggle={e=>{if(e.currentTarget.open&&active&&!prompt)e.currentTarget.querySelector('input')?.focus({preventScroll:true})}}>
        <summary className="bs-between">{w('Підключити Codex або Claude Code','Подключить Codex или Claude Code','Connect Codex or Claude Code','חיבור Codex או Claude Code')}<ChevronDown size={16}/></summary>
        <div className="bs-compact">
          <small>{w('Виклич bos_pair через плагін bOS у власному агенті. Встав тільки код, який отримав особисто.',
            'Вызови bos_pair через плагин bOS в своём агенте. Вставь только код, который получил сам.',
            'Use bos_pair in your own bOS plugin. Paste only the code you personally requested.',
            'יש להפעיל bos_pair בתוסף האישי של bOS ולהדביק רק קוד שביקשת בעצמך.')}</small>
          <input type="text" spellCheck={false} autoComplete="off" dir="ltr" aria-label="bos_pair" data-bs="agent-code" value={code} placeholder="BOS2.…" maxLength={64} onChange={e=>change(e.target.value)}/>
          {valid&&code.trim()&&<small dir="ltr">{code.trim().startsWith('BOS2.')?'Ed25519 + ML-DSA-65':'BOS1 · Ed25519'}</small>}
        </div>
      </details>}
      {containsCredential(prompt)&&<small className="bs-bad">{w('Прибери ключі та паролі.','Удали ключи и пароли.','Remove keys and passwords.','יש להסיר מפתחות וסיסמאות.')}</small>}
      <div className="bs-between"><small>{prompt.length} / 900</small>
        <button className="bs-primary" data-bs="agent-review" type="button" disabled={!valid||!prompt.trim()||containsCredential(prompt)||loading}
          onClick={()=>review({job:{id:crypto.randomUUID(),provider,prompt:prompt.trim()},code:code.trim(),device:link?.device??null})}>
          {w('Переглянути запит','Проверить запрос','Review request','סקירת הבקשה')}<ArrowRight size={15} className="bs-flip"/></button>
      </div>
    </>}
  </section>
}
