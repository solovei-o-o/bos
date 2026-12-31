import {AppointmentPanel,FindTimes,type OfferSeed} from './Appointments'
import {useEffect,useState} from 'react'
import {ArrowRight,CalendarDays,CheckCheck,ChevronRight,LockKeyhole,Plus,Sparkles,Star,X} from 'lucide-react'
import {CheckDraft,Conclusion,ReceiptLink,evidence,pack} from './Outcome'
import {PrivateAgent} from './PrivateAgent'
import {useTerms,inDemo} from './common'
import type {Decision,DeskProps,Detail,Route,Words} from './types'
type DocumentJump={document:(id:string)=>void}
type Plan={question:string;choices:string[]}
export function Decisions(p:DeskProps&DocumentJump&OfferSeed&{initial?:Plan;clear:()=>void;active:boolean}){
  const {w,c,states,title}=useTerms()
  const [proposal,edit]=useState<Plan>()
  const [closed,all]=useState(false)
  const {d,run,initial,clear,loading}=p
  useEffect(()=>{if(initial){edit(initial);clear()}},[initial,clear])
  const history=d.decisions.filter(v=>['accepted','withdrawn','declined'].includes(v.state))
  const active=d.decisions.filter(v=>!history.includes(v))
  const plan=d.self.side==='staff'&&!inDemo&&!d.case.disabled&&!['resolved','closed'].includes(d.case.stage)
    &&history.some(v=>v.state==='accepted')
  return <div className="bs-block">
    <div className="bs-between"><h3>{title.decisions}</h3>
      {!proposal&&<button type="button" className="bs-primary" disabled={d.case.disabled} data-bs="propose" onClick={()=>edit({question:'',choices:['','']})}>
        <Plus size={15}/>{w('Запропонувати','Предложить','Propose','הצעה חדשה')}</button>}</div>
    {!inDemo&&!d.case.disabled&&<AppointmentPanel key={d.appointment?.id??'offer'} {...p}/>}
    {proposal&&<form className="bs-block bs-inset" onSubmit={async e=>{
      e.preventDefault()
      if(await run('propose',{question:proposal.question.trim(),choices:proposal.choices.map(x=>x.trim())}))edit(undefined)
    }}>
      <label>{w('Що потрібно вирішити?','Что нужно решить?','What should we decide?','מה צריך להחליט?')}
        <textarea data-bs="question" maxLength={420} required value={proposal.question} onChange={e=>edit({...proposal,question:e.target.value})}/></label>
      {proposal.choices.map((x,i)=><label key={i}>{w('Варіант','Вариант','Option','אפשרות')} {i+1}
        <div className="bs-copy"><input required value={x} data-bs={'choice-'+i} maxLength={175}
          onChange={e=>edit({...proposal,choices:proposal.choices.map((v,j)=>j===i?e.target.value:v)})}/>
          {i>1&&<button type="button" aria-label={c.cancel} onClick={()=>edit({...proposal,choices:proposal.choices.filter((_,j)=>i!==j)})}><X size={13}/></button>}</div></label>)}
      <div className="bs-row">
        {proposal.choices.length<4&&<button className="bs-text" type="button" onClick={()=>edit({...proposal,choices:[...proposal.choices,'']})}><Plus size={15}/>{w('Варіант','Вариант','Option','אפשרות')}</button>}
        <button type="button" onClick={()=>edit(undefined)}>{c.cancel}</button><button type="submit" className="bs-primary" disabled={loading} data-bs="publish-step">{c.send}</button></div>
    </form>}
    {!active.length&&!proposal&&!d.appointment&&<div className="bs-inset bs-block">
      {plan?<><p>{w('Клієнт підтвердив результат. Якщо потрібна ще одна розмова, збережи час у календарі команди.',
        'Клиент подтвердил результат. Если нужно связаться ещё раз, сохрани время в календаре команды.',
        'The customer accepted the result. If you need another conversation, save a time in the team calendar.',
        'הלקוח אישר את התוצאה. אם נדרשת עוד שיחה, אפשר לשמור מועד ביומן הצוות.')}</p>
      <button type="button" data-bs="plan-follow" onClick={()=>{
        p.show('team')
        requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-bs="follow-at"]')?.scrollIntoView({block:'center'}))
      }}><CalendarDays size={15}/>{d.case.followAt?w('Переглянути час контакту','Посмотреть время контакта','Review follow-up','בדיקת מועד המעקב'):
        w('Запланувати контакт','Запланировать контакт','Schedule follow-up','תכנון מעקב')}</button></>:
      <p>{w('Порівняйте варіанти. Після вибору команда готує результат, а клієнт перевіряє й оцінює його.','Сравните варианты. После выбора команда готовит результат, а клиент проверяет его и ставит оценку.','Compare options. Once one is chosen, the team prepares the result for the client to review and rate.','משווים אפשרויות. לאחר הבחירה הצוות מכין תוצאה והלקוח בודק ומדרג אותה.')}</p>}
      <button type="button" className="bs-text" onClick={()=>p.show('assistant')}><Sparkles size={15}/>{title.assistant}</button>
    </div>}
    {active.map(v=><Step key={v.id+v.revision} value={v} {...p}/>)}
    {!!history.length&&<button type="button" className="bs-text" data-bs="history" aria-expanded={closed} onClick={()=>all(!closed)}>{w('Завершені','Завершённые','Finished','הושלמו')} · {history.length}<ChevronRight size={15}/></button>}
    {closed&&history.map(v=><Step key={v.id+v.revision} value={v} {...p}/>)}
  </div>
}
function Step({value:v,d,run,document,loading}:DeskProps&DocumentJump&{value:Decision}){
  const {w,c,states,title,date}=useTerms()
  const [choice,pick]=useState<number>(),[text,edit]=useState(''),[rate,stars]=useState(0)
  const client=d.self.side==='client'
  const mine=v.initiator===d.self.side
  const closed=['accepted','withdrawn','declined'].includes(v.state)
  const choose=v.state==='proposed'&&!mine,deliver=!client&&['chosen','changes'].includes(v.state)
  const review=client&&v.state==='review'
  const [requested,connect]=useState(''),[checked,confirm]=useState(false)
  const links=deliver?evidence(d):[],link=links.find(it=>it.id===requested)
  const send=(action:string,body={})=>run(action,{revision:v.revision,id:v.id,...body})
  const n=['proposed','chosen','review','accepted'].indexOf(v.state)
  return <article className="bs-inset bs-step bs-block" data-state={v.state}>
    <div className="bs-between"><span className="bs-badge">{states[v.state]}</span><small>{date(v.updated)}</small></div>
    {!closed&&<div className="bs-progress" aria-hidden>{[0,1,2,3].map(i=><i key={i} data-reached={i<=(n===-1?1:n)}/>)}</div>}
    <bdi>{v.question}</bdi>
    {v.state==='proposed'?v.choices.map((s,i)=><button key={i} type="button" disabled={!choose||loading} aria-pressed={choice===i} data-bs={'choose-'+i} onClick={()=>pick(i)}>
      {choice===i&&<CheckCheck size={16}/>}{s}</button>):v.choice!==null&&<p className="bs-row bs-good"><CheckCheck size={15}/>{v.choices[v.choice]}</p>}
    {v.result&&<div className="bs-compact"><small>{w('Результат','Результат','Result','תוצאה')}</small><p dir="auto" className="bs-pre">{v.result}</p></div>}
    {v.link&&<ReceiptLink item={v.link} document={document}/>}
    {v.feedback&&<p className="bs-pre">{v.feedback}</p>}
    {v.rate&&<span className="bs-warn">{'★'.repeat(v.rate)}</span>}
    {v.state==='proposed'&&<div className="bs-row">
      {choose&&<button className="bs-primary" type="button" data-bs="choose" disabled={loading||choice===undefined} onClick={()=>void send('choose',{choice})}>{c.choose}</button>}
      <button type="button" className="bs-text" disabled={loading} onClick={()=>void send(mine?'withdraw':'decline')}>{mine?c.cancel:c.decline}</button>
    </div>}
    {deliver&&<>
      <small>{w('Перевір, що домовленість виконано. Додай результат або посилання на документ у розмові.','Проверь выполнение. Добавь результат или укажи документ в беседе.','Check the agreed work and describe the result or refer to a shared document.','בדקו את הביצוע ושתפו תוצאה או הפניה למסמך בשיחה.')}</small>
      {inDemo&&v.choice!==null&&v.state==='chosen'&&!text.trim()&&<button type="button" className="bs-scene-fill" data-bs="scene-fill" onClick={()=>edit(
          w('Пропоную такий план зустрічі','Предлагаю такой план встречи','Here is the meeting plan','זו תוכנית הפגישה')+' · '+v.choices[v.choice!]+'. '+
          w('За 20 хвилин узгодимо ціль, етапи та наступний крок. Підходить?','За 20 минут согласуем цель, этапы и следующий шаг. Подходит?',
            'We’ll take 20 minutes to agree the goal, milestones and next step. Does that work?','נקדיש 20 דקות להגדרת המטרה, השלבים והצעד הבא. מתאים?'))}>
          <Sparkles size={14}/>{w('Вставити чернетку','Вставить черновик','Insert draft','הוספת טיוטה')}</button>}
      {!inDemo&&<CheckDraft d={d} step={v} text={text} edit={edit} link={link} links={links} requested={requested} connect={connect}/>}
      <label>{w('Що готово?','Что готово?','What is ready?','מה מוכן?')}
        <textarea data-bs="deliver-text" maxLength={3000} value={text} onChange={e=>edit(e.target.value)}/></label>
      <button type="button" className="bs-primary" data-bs="deliver" disabled={loading||!text.trim()||!!requested&&!link} onClick={()=>void send('deliver',{text:text.trim(),link:pack(link)})}>
        {w('Передати на перевірку','Передать на проверку','Submit for review','שליחה לבדיקה')}</button>
    </>}
    {review&&<>
      {v.link&&!v.link.cancelled&&<label className="bs-tick"><input data-bs="confirm-record" type="checkbox" checked={checked}
        onChange={e=>confirm(e.target.checked)}/>
        {w('Перевірено також пов’язаний запис','Связанная запись тоже проверена','I checked the linked record as well','בדקתי גם את הרשומה המקושרת')}</label>}
      <div className="bs-row">{[1,2,3,4,5].map(n=><button key={n} type="button" className="bs-icon" data-bs={'rate-'+n} aria-label={n+' / 5'} aria-pressed={rate===n} onClick={()=>stars(n)}><Star size={18} fill={n<=rate?'currentColor':'none'}/></button>)}</div>
      <label>{w('Відгук або уточнення','Отзыв или уточнение','Feedback or changes','משוב או שינויים')}<textarea data-bs="feedback" maxLength={900} value={text} onChange={e=>edit(e.target.value)}/></label>
      <div className="bs-row">
        <button type="button" disabled={loading||!text.trim()} data-bs="changes" onClick={()=>void send('review',{text:text.trim(),approve:false})}>{w('На доопрацювання','На доработку','Request changes','בקשת שינויים')}</button>
        <button type="button" className="bs-primary" data-bs="approve" disabled={loading||!rate||!!v.link&&(!checked||v.link.cancelled)} onClick={()=>void send('review',{rate,text:text.trim(),approve:true,checked:v.link?.id})}>{c.accept}</button>
      </div>
    </>}
    {!closed&&!choose&&!deliver&&!review&&<small>{w('Наступний крок за іншою стороною.','Следующий шаг за другой стороной.','Waiting for the other person.','ממתינים לצד השני.')}</small>}
  </article>
}

type Suggestion={target:Route;summary:string;ask:string;options:string[]}
function suggest(d:Detail,w:Words):Suggestion{
  const client=d.self.side==='client'
  const a=d.decisions.find(o=>['review','changes','chosen','proposed'].includes(o.state))
  const doc=d.documents.find(o=>o.status==='pending')
  const general=w('Як продовжимо?','Как продолжим?','How should we proceed?','איך ממשיכים?')
  const options=[w('Обговорити в чаті','Обсудить в чате','Discuss in chat','שיחה בכתב'),w('Зідзвонитися тут','Созвониться здесь','Call here','שיחה כאן')]
  if(a)return {target:'decisions',summary:a.state==='review'?
      w('Є результат на перевірці.','Результат ждёт проверки.','A result is ready for review.','תוצאה מוכנה לבדיקה.'):
      a.state==='changes'?w('Потрібно врахувати уточнення.','Нужно учесть уточнения.','Changes were requested.','נדרשו שינויים.'):
      a.choice!==null?w('Рішення обрано. Команда готує результат.','Вариант выбран. Команда готовит результат.','A decision is in place. The team prepares the result.','נבחרה אפשרות. הצוות מכין תוצאה.'):
      w('Потрібно обрати варіант.','Нужен выбор.','An option needs to be chosen.','יש לבחור אפשרות.'),
      ask:a.question,options:a.choices}
  if(doc)return {target:'documents',summary:w('Документ очікує на перевірку','Документ ждёт проверки','A document needs review','יש לבדוק מסמך')+' · '+doc.title,
    ask:w('Як перевіримо документ?','Как проверим документ?','How should we review the document?','איך נעבור על המסמך?'),
    options:[w('Самостійно','Самостоятельно','Independently','באופן עצמאי'),w('Разом під час дзвінка','Вместе во время звонка','Together on a call','יחד בשיחה')]}
  return {target:'messages',summary:client?w('Зістав запит із відповіддю команди. Узгодьте, що робити далі.','Сравни запрос с ответом команды и согласуй следующий шаг.','Compare your request with the team’s reply. Agree on one next step.','השוו בין הבקשה לתשובה ובחרו צעד הבא.'):
    w('Перевір запит і запропонуй клієнту зручний спосіб продовжити.','Проверь запрос и предложи удобный способ продолжить.','Review the request and offer the client a way forward.','בדקו את הבקשה והציעו דרך להמשיך.'),ask:general,options}
}
export function Assistant({d,show,share,propose,run,loading,active,warn,prepareTimes}:DeskProps&{prepareTimes:(slots:string[])=>void;active:boolean;share:(s:string)=>void;propose:(question:string,options:string[])=>void}){
  const {w,title,c}=useTerms()
  const {personal}=d.self,[edit,set]=useState<typeof personal>()
  const guest=d.self.side==='client',a=suggest(d,w)
  const last=d.events.slice().reverse().find(e=>e.kind==='message'&&!e.mine)
  const lastResult=d.decisions.find(x=>x.state==='accepted')
  const pending=d.decisions.find(x=>!['accepted','declined','withdrawn'].includes(x.state))
  const message=pending?pending.choice!==null?w('Уточнімо наступний крок щодо','Уточним следующий шаг по','Let’s confirm the next step for','נברר את הצעד הבא לגבי')+' «'+pending.choices[pending.choice]+'».':
    a.ask:w('Вітаю!','Здравствуйте!','Hello!','שלום!')+' '+a.ask+' '+a.options.join(' / ')
  return <div className="bs-block bs-help">
    <div className="bs-between"><h3 className="bs-row"><Sparkles size={17}/>{title.assistant}</h3>
      <span className="bs-badge"><LockKeyhole size={12}/>{c.private}</span></div>
    {!inDemo&&<PrivateAgent d={d} active={active} share={share} propose={propose} run={run} loading={loading} warn={warn}/>}
    {!inDemo&&lastResult&&!d.case.disabled&&<Conclusion key={lastResult.id} value={lastResult} run={run} loading={loading}/>}
    {d.appointment?<button type="button" onClick={()=>show('decisions')}><CalendarDays size={15}/>
      <bdi>{d.appointment.subject}</bdi><ChevronRight size={14}/></button>:
      !inDemo&&!guest&&!d.case.disabled&&<FindTimes minutes={30} run={run} loading={loading} warn={warn} receive={prepareTimes}/>}
    <p>{a.summary}</p>
    {last&&<div className="bs-inset bs-compact"><small>{w('Останнє повідомлення','Последнее сообщение','Latest message','ההודעה האחרונה')} · {last.label}</small>
      <bdi>{last.body.text?.slice(0,360)}</bdi></div>}
    <div className="bs-row"><button type="button" className="bs-primary" onClick={()=>show(a.target)}>{title[a.target]}<ChevronRight size={15}/></button>
      {!pending&&<button type="button" data-bs="assist-options" onClick={()=>propose(a.ask,a.options)}>{w('Підготувати варіанти','Подготовить варианты','Draft options','הכנת אפשרויות')}</button>}</div>
    <div className="bs-inset bs-block"><span className="bs-eyebrow">{w('Локальна підказка','Локальная подсказка','Local suggestion','הצעה מקומית')}</span>
      <p dir="auto">{message}</p>
      <button type="button" data-bs="assist-draft" onClick={()=>share(message)}>{w('Редагувати перед надсиланням','Изменить перед отправкой','Edit before sending','עריכה לפני השליחה')}<ArrowRight size={15}/></button>
    </div>
    <label>{w('Мій контекст у цій справі','Мой контекст по этой заявке','My context for this case','ההקשר שלי לפנייה זו')}
      <textarea data-bs="private" maxLength={3500} value={edit?.body??personal.body} onChange={e=>set({...edit||personal,body:e.target.value})}/></label>
    <small>{w('Ця нотатка доступна тільки тобі. Вона не надсилається іншим учасникам чи моделі.','Эта заметка доступна только тебе и не отправляется другим участникам или модели.','This note stays with you. It is never shared with participants or sent to a model.','רק לך יש גישה להערה הזו. היא לא נשלחת למשתתפים אחרים או למודל.')}</small>
    <div className="bs-row">
      <button type="button" data-bs="private-save" disabled={loading||!edit||edit.revision!==personal.revision} onClick={async()=>{if(edit&&await run('personal',{text:edit.body.trim(),revision:edit.revision}))set(undefined)}}>{c.save}</button>
      {edit&&<button type="button" onClick={()=>set(undefined)}>{c.cancel}</button>}
    </div>
  </div>
}
