import {useDraftField} from '../useDraftField'
import {inDemo} from './common'
import type {Parked} from './conversation-drafts'
import {observed,ServiceFeed} from './Signal'
import {useContext,useEffect,useLayoutEffect,useRef,useState,type FormEvent} from 'react'
import {Check,CheckCheck,ChevronRight,CornerUpLeft,FileText,MessagesSquare,MousePointer2,Paperclip,Phone,Sparkles,Send as SendIcon,X} from 'lucide-react'
import {errorMessage,useTerms} from './common'
import {careCaption} from './care-model'
import type {DeskProps,Detail,Timeline,Topic,Words} from './types'

function describe(w:Words){
  return {
    opened:w('Діалог розпочато','Диалог открыт','Conversation opened','השיחה נפתחה'),
    invite:w('Створено запрошення','Создано приглашение','Invitation created','נוצרה הזמנה'),
    device:w('Новий вхід','Новый вход','New sign-in','כניסה חדשה'),rekey:w('Ключ оновлено','Ключ изменён','Access key updated','מפתח הגישה עודכן'),
    assigned:w('Відповідальний','Ответственный','Assigned to','אחראי'),
    stage:w('Етап','Этап','Stage','שלב'),file:w('Новий файл','Новый файл','File shared','קובץ חדש'),
    timeOffered:w('Вибери час','Выбери время','Choose a time','בחירת מועד'),
    timeBooked:w('Зустріч підтверджено','Встреча подтверждена','Meeting confirmed','הפגישה אושרה'),
    timeCancelled:w('Зустріч скасовано','Встреча отменена','Meeting cancelled','הפגישה בוטלה'),
    proposed:w('Варіанти дій','Варианты действий','Options proposed','אפשרויות לבחירה'),
    chosen:w('Обрано','Выбрано','Selected','נבחרה אפשרות'),withdrawn:w('Запит відкликано','Запрос отозван','Request withdrawn','הבקשה בוטלה'),
    declined:w('Відхилено','Отклонено','Declined','נדחה'),
    review:w('Перевір результат','Проверь результат','Review the result','בדיקת התוצאה'),
    accepted:w('Результат прийнято','Результат принят','Result accepted','התוצאה אושרה'),
    changes:w('Потрібні зміни','Нужны изменения','Changes requested','נדרשו שינויים'),
    issued:w('До підпису','На подпись','For signature','לחתימה'),signed:w('Підписано','Подписано','Signed','נחתם'),
    superseded:w('Новіша редакція','Новая редакция','Version superseded','גרסה הוחלפה'),
    returned:w('Документ повернено','Документ возвращён','Document returned','המסמך הוחזר'),
    guideRequest:w('Запит на супровід','Запрос на помощь','Guidance requested','בקשת הדרכה'),
    guideAccept:w('Супровід дозволено','Сопровождение разрешено','Guidance accepted','ההדרכה אושרה'),
    guideEnd:w('Супровід завершено','Помощь завершена','Guidance finished','ההדרכה הסתיימה'),
    callRequest:w('Виклик','Вызов','Call requested','בקשת שיחה'),callAccept:w('Виклик прийнято','Вызов принят','Call accepted','השיחה התקבלה'),
    callConnected:w('На зв’язку','На связи','Call connected','השיחה חוברה'),callEnd:w('Виклик завершено','Звонок завершён','Call ended','השיחה הסתיימה')
  } as Record<string,string>
}
type Extra={draft:{message:string;serial:number};active:boolean;pick:(id:string)=>void}
export default function Messages({d,send,run,show,loading,warn,draft,active,pick}:DeskProps&Extra){
  const {w,c,title,date,stages}=useTerms(),guest=d.self.side==='client'
  const [text,set]=useState(''),[quote,reply]=useState<Timeline>(),[target,choose]=useState<Topic>(),[menu,open]=useState(false)
  const [history,older]=useState<{messages:Timeline[];more:boolean}>()
  const scroll=useRef<HTMLDivElement>(null)
  const stick=useRef(true),read=useRef(0),request=useRef<{id:string;key:string}|undefined>(undefined)
  // Keep the already loaded boundary when the newest server window advances.
  const overlap=history?.messages.some(e=>e.seq===d.events[0]?.seq)
  const all=overlap?[...history!.messages,...d.events]:d.events
  useEffect(()=>{
    if(!history||history.messages.at(-1)?.seq===d.events.at(-1)?.seq)return
    if(!overlap){older(undefined);return}
    const page=Array.from(new Map(all.map(e=>[e.seq,e])).values()).sort((a,b)=>a.seq-b.seq)
    older({messages:page,more:history.more})
  },[d.events,history])
  const events=Array.from(new Map(all.filter(e=>e.visibility==='shared').map(e=>[e.seq,e])).values()).sort((a,b)=>a.seq-b.seq)
  const tail=events.at(-1)?.seq
  const dictionary=describe(w)
  const vault=useContext(ServiceFeed)?.drafts
  const scope=guest?undefined:d.self.composer
  const editor=useDraftField<HTMLTextAreaElement>(text,scope)
  const current=useRef<(Parked&{scope?:string})|undefined>(undefined)
  const [restoring,pending]=useState(false)
  const [restored,remind]=useState<false|'plain'|'partial'>(false)
  const olderDraft=useRef(0)
  useLayoutEffect(()=>{
    current.current={text,reply:quote?.seq,target,scope,request:request.current}
  },[text,quote,target,scope])
  useLayoutEffect(()=>{
    if(!vault||!scope)return
    let live=true
    const saved=vault.load(scope)
    if(saved){
      pending(true)
      void saved.then(value=>{
        if(!live)return
        pending(false)
        if(!value||current.current?.text||current.current?.scope!==scope)return
        const linked=events.find(row=>row.seq===value.reply&&row.kind==='message')
        const link=value.target&&(d.brand.trading||['home','decisions','documents'].includes(value.target))?value.target:undefined
        const partial=!!(value.reply&&!linked||value.target&&!link)
        // Move the entry back into the mounted editor. An already sent
        // draft must never reappear on a subsequent conversation switch.
        vault.remove(scope)
        request.current=value.request
        set(value.text);reply(linked);choose(link);remind(partial?'partial':'plain')
      })
    }
    return ()=>{
      live=false
      const draft=current.current
      if(!draft?.scope||!draft.text)return
      vault.save(draft.scope,{text:draft.text,reply:draft.reply,target:draft.target,request:request.current})
    }
    // The parent remounts this editor on customer and access changes.
    // An ordinary inbox refresh must not replace in-progress typing.
  },[vault])
  useLayoutEffect(()=>{
    if(!scope&&d.case.disabled){
      request.current=undefined;set('');reply(undefined);choose(undefined);remind(false)
    }
  },[scope,d.case.disabled])
  useLayoutEffect(()=>{
    const scroller=scroll.current,form=editor.current?.closest('form')
    const room=scroller?.closest<HTMLElement>('.bs-room')
    if(!scroller||!room||!form||!active)return
    // Browser toolbars, a multiline draft, a reply and a live call all use
    // space in the same column. Measure their actual height after reflow.
    let frame=0
    const fit=()=>{
      frame=0
      if(room.closest('[data-keyboard]'))return
      const mobile=matchMedia('(max-width:960px)').matches
      const reserved=guest?14:mobile?96:20
      const top=scroller.getBoundingClientRect().top+scrollY
      const offset=Math.ceil(Math.max(0,top)+form.getBoundingClientRect().height+reserved)
      scroller.style.setProperty('--room-offset',offset+'px')
      if(stick.current)scroller.scrollTop=scroller.scrollHeight
    }
    const queue=()=>{if(!frame)frame=requestAnimationFrame(fit)}
    const watcher=new ResizeObserver(queue)
    ;[form,...room.querySelectorAll('.bs-conversation,.bs-live-area,nav.bs-switch')].forEach(el=>watcher.observe(el))
    window.addEventListener('resize',queue)
    window.visualViewport?.addEventListener('resize',queue)
    fit()
    return ()=>{watcher.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',queue);window.visualViewport?.removeEventListener('resize',queue)}
  },[active,guest])
  useLayoutEffect(()=>{
    if(draft.message&&draft.serial!==olderDraft.current){
      olderDraft.current=draft.serial
      set(draft.message);remind(false);editor.current?.focus({preventScroll:true})
    }
  },[draft])
  useLayoutEffect(()=>{
    const el=scroll.current
    if(active&&el&&stick.current)el.scrollTop=el.scrollHeight
  },[tail,active,menu])
  useEffect(()=>{
    if(!active||!tail||!scroll.current||tail<=read.current)return
    const last=scroll.current.lastElementChild
    if(!last)return
    let visible=false
    const mark=()=>{
      if(!visible||document.hidden||tail<=read.current)return
      read.current=tail
      void send('read',{seq:tail}).then(()=>{if(!guest)observed()}).catch(()=>{if(read.current===tail)read.current=0})
    }
    const watcher=new IntersectionObserver(entries=>{visible=!!entries.at(-1)?.isIntersecting;mark()},{root:scroll.current})
    watcher.observe(last);document.addEventListener('visibilitychange',mark)
    return ()=>{watcher.disconnect();document.removeEventListener('visibilitychange',mark)}
  },[active,tail,send])
  const submit=async(e?:FormEvent)=>{
    e?.preventDefault()
    if(!text.trim()||loading||restoring||d.case.disabled||editor.current?.value!==text)return
    const args={text:text.trim(),reply:quote?.seq,target},key=JSON.stringify(args)
    if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()}
    const id=request.current.id
    if(await run('message',{...args,requestId:id})){
      if(scope)vault?.remove(scope,id)
      current.current=undefined;remind(false)
      request.current=undefined;stick.current=true;set('');reply(undefined);choose(undefined);open(false)
      editor.current?.focus({preventScroll:true})
    }
  }
  const loadOld=async()=>{
    const list=scroll.current
    const before=all[0]?.seq
    if(!before||!list)return
    try{
      const page=await send<Pick<Detail,'events'|'more'>>('state',{before})
      const offset=list.scrollHeight-list.scrollTop
      older({messages:[...page.events,...Array.from(new Map(all.map(e=>[e.seq,e])).values())],more:page.more})
      requestAnimationFrame(()=>{list.scrollTop=list.scrollHeight-offset})
    }catch(e){warn(errorMessage(w,e))}
  }
  const destinations:Topic[]=['home','decisions','documents',...(d.brand.trading?['terminal','portfolio','orders','alerts','ledger','payments','activity','bonds','accounts','watchlist','lab'] as const:[])]
  return <div className="bs-dialog">
    <div className="bs-thread bs-scroll" ref={scroll} data-bs="thread" aria-live="polite" onScroll={e=>{
      const list=e.currentTarget;stick.current=list.scrollHeight-list.clientHeight-list.scrollTop<90
    }}>
      {(history?.more??d.more)&&<button type="button" className="bs-text" onClick={()=>void loadOld()}>{w('Раніше','Раньше','Earlier messages','הודעות קודמות')}</button>}
      {events.map(e=>{
        const {kind,body:b}=e
        const original=b.reply?events.find(x=>x.seq===b.reply):null
        const call=kind.startsWith('call')
        const related=['issued','signed','returned','file'].includes(kind)
        const decision=['timeOffered','timeBooked','timeCancelled','proposed','chosen','changes','review','accepted','withdrawn','declined'].includes(kind)
        const summary=kind==='stage'?stages[b.stage??'']:kind==='assigned'?b.manager||d.brand.company:kind==='opened'?date(e.at):kind.endsWith('End')?
          b.seconds?Math.floor(b.seconds/60)+'m '+b.seconds%60+'s':b.reason==='declined'?w('Відхилено','Отклонено','Declined','נדחה'):b.reason==='missed'?w('Пропущено','Пропущено','Missed','לא נענתה'):'':''
        if(kind==='browse')return <div className="bs-system" key={e.seq}><bdi>{e.label}</bdi> · Custom URL · {({
          invited:w('Запрошення','Приглашение','Invitation','הזמנה'),joined:w('Разом','Вместе','Joined','הצטרפות'),
          given:w('Керує клієнт','Управляет клиент','Client navigates','הלקוח מנווט'),returned:w('Керує фахівець','Управляет специалист','Adviser navigates','הנציג מנווט'),
          closed:w('Завершено','Завершено','Ended','הסתיים'),declined:c.decline
        } as Record<string,string>)[b.state??'']}</div>
        if(kind==='care')return <article key={e.seq} data-event="care" data-own={e.mine} className="bs-bubble bs-record">
          <div className="bs-between"><strong dir="auto">{e.label}</strong><time dateTime={e.at}>{date(e.at,true)}</time></div>
          <small>{careCaption(w,b.kind,b.state)}</small>{b.title&&<bdi>{b.title}</bdi>}
          <button type="button" data-bs="care-jump" disabled={!!d.case.disabled} onClick={()=>show('care')}>{title.care}<ChevronRight size={15}/></button>
        </article>
        if(kind!=='message'&&!related&&!decision)return <div key={e.seq} className="bs-system">{call&&<Phone size={12}/>}
          {dictionary[kind]??c.service}{summary?' · '+summary:''}</div>
        return <article key={e.seq} data-event={kind} data-id={e.seq} data-own={e.mine} className={'bs-bubble'+(kind==='message'?'':' bs-record')}>
          <div className="bs-between"><strong dir="auto">{e.label}</strong>
            {kind==='message'&&<button className="bs-text" type="button" aria-label={w('Відповісти','Ответить','Reply','מענה')} onClick={()=>{reply(e);editor.current?.focus()}}><CornerUpLeft size={13}/></button>}</div>
          {b.reply&&<blockquote>{original?.body.text?.slice(0,102)||w('Повідомлення','Сообщение','Message','הודעה')}</blockquote>}
          {kind!=='message'&&<b className="bs-row">{related?<FileText size={16}/>:<MessagesSquare size={16}/>}{dictionary[kind]}</b>}
          {b.title&&<bdi>{b.title}</bdi>}
          {b.when&&kind.startsWith('time')&&<time dateTime={b.when}>{date(b.when)}</time>}
          {b.text&&<p className="bs-pre" dir="auto">{b.text}</p>}
          {b.rate&&<span className="bs-warn">{'★'.repeat(b.rate)}</span>}
          {related&&<button type="button" onClick={()=>kind==='file'?show('documents'):pick(b.id!)}>{c.open}<ChevronRight size={14} className="bs-flip"/></button>}
          {decision&&<button type="button" onClick={()=>show('decisions')}>{title.decisions}<ChevronRight size={14} className="bs-flip"/></button>}
          {b.target&&<button type="button" className="bs-jump" data-bs="jump" disabled={!guest&&destinations.indexOf(b.target)>2} onClick={()=>show(b.target!)}><MousePointer2 size={14}/>{title[b.target]}</button>}
          <div className="bs-bubble-clock"><time dateTime={e.at} title={date(e.at)}>{date(e.at,true)}</time>
            {e.mine&&(d.readByOther>=e.seq?<CheckCheck className="bs-good" size={13}/>:<Check size={13}/>)}</div>
        </article>
      })}
    </div>
    <form className="bs-composer" onSubmit={e=>void submit(e)}>
      {!inDemo&&guest&&!d.self.hasKey&&<button type="button" className="bs-key-tip bs-text" data-bs="key-hint" onClick={()=>show('device')}>
        {w('12 годин доступу. Збережи ключ для повернення','Доступ на 12 часов. Сохрани ключ для входа','12-hour session. Save a key to return','הגישה ל־12 שעות. שמירת מפתח לחזרה')}<ChevronRight size={12}/></button>}
      {restored&&<small className="bs-row" role="status" data-bs="restored">{restored==='partial'?w('Відновлено текст. Перевір посилання та відповідь.','Текст восстановлен. Проверь ссылку и ответ.','Text restored. Check the link and reply before sending.','הטקסט שוחזר. יש לבדוק את הקישור והתגובה.'):w('Чернетку відновлено лише тут.','Черновик восстановлен только здесь.','Draft restored in this tab.','הטיוטה שוחזרה בכרטיסייה זו.')}</small>}
      {quote&&<div className="bs-between"><small dir="auto">{quote.body.text?.slice(0,72)}</small><button type="button" aria-label={c.close} className="bs-text" onClick={()=>reply(undefined)}><X size={14}/></button></div>}
      {menu&&<div className="bs-tabs">{destinations.map(section=><button type="button" className="bs-text" data-bs={'add-'+section} key={section} aria-pressed={target===section} onClick={()=>{choose(section);open(false)}}>{title[section]}</button>)}</div>}
      {target&&<button type="button" data-bs="selected-target" className="bs-text" onClick={()=>choose(undefined)}>{title[target]}<X size={14}/></button>}
      <div className="bs-entry">
        <button type="button" className="bs-icon" data-bs="attach" title={title.documents} aria-label={title.documents} onClick={()=>show('documents')}><Paperclip size={17}/></button>
        {!guest&&<button type="button" className="bs-icon" data-bs="target" aria-expanded={menu} aria-label={w('Додати кнопку','Добавить кнопку','Add a button','הוספת כפתור')} onClick={()=>open(v=>!v)}><MousePointer2 size={17}/></button>}
        <textarea ref={editor} rows={1} maxLength={4000} data-bs="message" dir="auto" disabled={loading||restoring||d.case.disabled}
          onChange={e=>{set(e.target.value);remind(false);if(scope)vault?.remove(scope)}} placeholder={w('Повідомлення…','Сообщение…','Message…','הודעה…')} onKeyDown={e=>{
            if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.shiftKey&&matchMedia('(pointer:fine)').matches){e.preventDefault();void submit()}
          }}/>
        <button type="button" className="bs-icon" data-bs="help" aria-label={title.assistant} title={title.assistant} onClick={()=>show('assistant')}><Sparkles size={16}/></button>
        <button type="submit" disabled={loading||restoring||!text.trim()||d.case.disabled} data-bs="send" aria-label={c.send} className="bs-primary"><SendIcon size={17} className="bs-flip"/></button>
      </div>
    </form>
  </div>
}
