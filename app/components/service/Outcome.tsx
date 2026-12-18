import {FileCheck2,CalendarCheck,LockKeyhole,Sparkles,ThumbsUp,ThumbsDown} from 'lucide-react'
import {useTerms} from './common'
import type {Decision,DeskProps,Detail,ResultLink} from './types'

export function evidence(d:Detail):ResultLink[]{
  const a=d.appointment
  const records=d.documents.filter(row=>row.status==='signed').map(row=>({
    kind:'document' as const,id:row.id,revision:row.revision,name:row.title,hash:row.hash
  }))
  return [...a?.starts?[{kind:'meeting' as const,id:a.id,revision:a.revision,name:a.subject,starts:a.starts}]:[],...records]
}
export const pack=(item?:ResultLink)=>item&&({id:item.id,kind:item.kind,revision:item.revision,hash:item.hash})

export function ReceiptLink({item,document}:{item:ResultLink;document:(id:string)=>void}){
  const {w,date}=useTerms()
  if(item.kind==='meeting')return <p data-bs="outcome-meeting" className={item.cancelled?'bs-warn':'bs-good'}>
    <CalendarCheck size={16}/> {item.cancelled?w('Зустріч скасували','Встречу отменили','Meeting cancelled','הפגישה בוטלה'):
      w('Узгоджений час','Согласованное время','Agreed time','מועד מוסכם')} · <bdi>{item.name}</bdi> · {date(item.starts!)}</p>
  return <button type="button" className="bs-line-item" data-bs="outcome-document" onClick={()=>document(item.id)}>
    <FileCheck2 size={16}/><bdi>{item.name}</bdi> · v{item.revision}</button>
}

type Write={d:Detail;step:Decision;text:string;edit:(v:string)=>void;link?:ResultLink;links:ResultLink[];
  connect:(id:string)=>void;requested:string}
export function CheckDraft({d,step,text,edit,link,links,connect,requested}:Write){
  const {w,date}=useTerms()
  const chosen=step.choices[step.choice!]
  const title=(it:ResultLink)=>it.name+' · '+(it.starts?date(it.starts):'v'+it.revision)
  const intro=w('Обраний варіант','Выбранный вариант','Chosen option','אפשרות שנבחרה')+' — '+chosen
  const line=link?(link.kind==='document'?w('Підтверджений документ','Подтверждённый документ','Acknowledged document','מסמך מאושר'):
    w('Узгоджена зустріч','Согласованная встреча','Scheduled meeting','פגישה שנקבעה'))+' — '+title(link):''
  const addition=[intro,line].filter(v=>v&&!text.includes(v)).join('\n')
  const combined=[text.trimEnd(),addition].filter(Boolean).join('\n')
  const trimmed=text.trim()
  const privateText=d.self.personal.body.trim()
  const copied=privateText.length>=10&&trimmed.includes(privateText)
  const feedback=step.state==='changes'
  const reminder=copied?w('У тексті є твоя приватна нотатка. Видали її перед передачею.',
    'В тексте есть личная заметка. Удали её перед отправкой.',
    'The text contains your private note. Remove it before sharing.','הטקסט מכיל את ההערה הפרטית שלך. יש להסירה לפני השליחה.'):
    /\{\{[^}]*\}\}/u.test(trimmed)?w('Заповни пропущені поля.','Заполни пропущенные поля.','Complete the remaining fields.','יש להשלים את השדות.'):
    requested&&!link?w('Підтвердження вже недоступне. Зніми вибір або вкажи інше.','Подтверждение недоступно. Убери выбор или укажи другое.',
      'The supporting record is no longer available. Clear or replace it.','הרשומה אינה זמינה. יש לבטל את הבחירה או לבחור אחרת.'):
    feedback&&trimmed===step.result?w('Внеси зміни з відгуку перед повторною перевіркою.','Учти отзыв перед повторной проверкой.',
      'Address the feedback before a second review.','יש להתייחס למשוב לפני בדיקה חוזרת.'):
    trimmed.length&&trimmed!==[intro,line].filter(Boolean).join('\n')?w('Звір результат із вибором клієнта. Перевірка запису відбудеться під час передачі.',
      'Сверь результат с выбором клиента. Запись будет проверена при отправке.',
      'Compare the result with the customer’s choice. Linked records are checked on submission.',
      'יש להשוות את התוצאה לבחירה. הרשומות יאומתו בעת השליחה.'):
    w('Опиши виконану роботу й що саме потрібно перевірити.','Опиши выполненную работу и что проверить.',
      'Describe the work completed and what to check.','יש לתאר מה נעשה ומה דורש בדיקה.')
  return <div className="bs-compact">
    <small className="bs-row"><Sparkles size={14}/> {w('Локальна перевірка','Локальная проверка','Local checks','בדיקה מקומית')}</small>
    {(links.length>0||requested)&&<label>{w('Підтвердження для клієнта','Подтверждение для клиента','Supporting record for the customer','אסמכתה ללקוח')}
      <select value={requested} data-bs="select-result" onChange={e=>connect(e.target.value)}>
        <option value="">{w('Лише текст','Только текст','Text only','טקסט בלבד')}</option>
        {requested&&!link&&<option disabled value={requested}>—</option>}
        {links.map(it=><option value={it.id} key={it.id}>{title(it)}</option>)}
      </select></label>}
    <small role="status" className={copied||requested&&!link?'bs-warn':''}>{reminder}</small>
    {addition&&combined.length<=3000&&<button data-bs="fill-result" type="button" onClick={()=>edit(combined)}>
      <Sparkles size={14}/>{w('Додати обрані деталі','Добавить выбранные детали','Insert selected details','הוספת הפרטים שנבחרו')}</button>}
  </div>
}
export function Conclusion({value:v,run,loading}:Pick<DeskProps,'run'|'loading'>&{value:Decision}){
  const {w}=useTerms()
  const opinion=(answer:'helpful'|'improve')=>run('assess',{id:v.id,revision:v.revision,
    verdict:v.assessment===answer?'clear':answer})
  const summary=v.link?.cancelled?w('Зустріч скасували. За потреби погодьте новий час.','Встречу отменили. При необходимости согласуйте новое время.',
    'Meeting cancelled. Agree on a new time if needed.','הפגישה בוטלה. אם נדרש, קבעו מועד חדש.'):
    v.rate&&v.rate<=3?w('Результат прийнято. Варто уточнити, що поліпшити.','Результат принят. Стоит уточнить, что улучшить.',
      'Result accepted. Ask what could be improved.','התוצאה התקבלה. כדאי לברר מה ניתן לשפר.'):
    v.link?.kind==='meeting'?w('Час погоджено. Зустріч ще потребує окремого підсумку.','Время согласовано. Итог встречи фиксируется отдельно.',
      'Time agreed. Record the outcome of the meeting separately.','השעה נקבעה. יש לתעד את תוצאת הפגישה בנפרד.'):
    v.link?.kind==='document'?w('Результат прийнято. Квитанція збережена у версії документа.','Результат принят. Квитанция доступна в версии документа.',
      'Result accepted. The receipt is available with this document version.','התוצאה התקבלה. האישור שמור בגרסת המסמך.'):
    w('Результат погоджено. Перевір, чи потрібен наступний контакт.','Результат согласован. Проверь, нужен ли следующий контакт.',
      'Result accepted. Check whether a follow-up is needed.','התוצאה אושרה. יש לבדוק אם נדרש מעקב.')
  return <div data-bs="conclusion" className="bs-inset bs-block">
    <div className="bs-between"><small className="bs-row"><Sparkles size={14}/>
      {w('Локальний підсумок','Локальный итог','Local summary','סיכום מקומי')}</small>
      <span className="bs-badge">{v.rate} / 5</span></div>
    <bdi>{v.choices[v.choice!]}</bdi>
    <p>{summary}</p>
    <div className="bs-row"><small><LockKeyhole size={12}/> {w('Підсумок допоміг?','Итог помог?','Was this summary useful?','הסיכום עזר?')}</small>
      {(['helpful','improve'] as const).map((id,i)=><button data-bs={'assess-'+id} key={id} type="button" disabled={loading} aria-pressed={v.assessment===id}
        aria-label={i?w('Потребує покращення','Нужно улучшить','Needs improvement','דורש שיפור'):w('Корисно','Полезно','Helpful','מועיל')}
        onClick={()=>void opinion(id)}>{i?<ThumbsDown size={15}/>:<ThumbsUp size={15}/>}</button>)}</div>
  </div>
}
