'use client'
import {useLayoutEffect,useRef,useState} from 'react'
import {ArrowUpRight,CalendarDays,CheckSquare,ChevronRight,Clock,Hash,LockKeyhole,MessagesSquare,
  Timer,TimerOff,Users,X} from 'lucide-react'
import {words} from '../../../lib/journey'
import {kyivDay,roomLabel} from '../../../lib/team'
import {useI18n} from '../../i18n'
import {ui,localizedDate} from '../../i18n/interface'
import type {Desk} from '../tools'
import {useAstra,asDue,taskPath,Countdown} from '../companion'
import {openMessenger} from '../messenger-state'

type Tab='work'|'meet'|'team'
export function Together({desk,place,close,open,failed}:{
  desk:Desk;place:string;close:()=>void;open:(url:string)=>unknown;failed:boolean
}){
  const {locale,dir}=useI18n(),w=words(locale)
  const dialog=useRef<HTMLDialogElement>(null)
  const {query,busy,focus}=useAstra()
  const [tab,set]=useState<Tab>(place==='chat'?'team':place==='calendar'?'meet':'work')
  const tabs=[
    ['work',CheckSquare,w('Справи','Дела','Tasks','משימות')],
    ['team',MessagesSquare,w('Команда','Команда','Team','צוות')],
    ['meet',CalendarDays,w('Зустрічі','Встречи','Meetings','פגישות')]
  ] as const
  useLayoutEffect(()=>{
    const el=dialog.current!
    el.showModal()
    return ()=>el.close()
  },[])
  useLayoutEffect(()=>{if(tab==='work')query.revalidate()},[tab,query.revalidate])
  const data=failed||query.error?undefined:query.data
  const rooms=failed?[]:desk.rooms.slice().sort((a,b)=>Number(!!b.unread)-Number(!!a.unread))
  const leave=w('Назад у простір','Назад в пространство','Back to space','חזרה למרחב')
  const minute=ui('хв')
  const clock=localizedDate({hour:'2-digit',minute:'2-digit'})
  const day=localizedDate({month:'short',day:'numeric',weekday:'short'})
  const heading=w('Зараз у просторі','Сейчас в пространстве','In the workspace','במרחב העבודה')
  const loading=ui('Завантаження…')
  // No task text, IDs or AI prompt cross into shared chat. Message content is
  // composed in the same top-layer messenger as on the flat desktop.
  return <dialog className="b3-pocket" aria-label={heading} ref={dialog} dir={dir}
      onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div>
      <header><h2>{heading}</h2><button type="button" aria-label={leave} title={leave} onClick={close}><X/></button></header>
      <div className="b3-switch" role="group" aria-label={heading}>
        {tabs.map(([id,Icon,label])=><button key={id} data-pane3={id} type="button" aria-pressed={tab===id} onClick={()=>set(id)}>
          <Icon/>{label}</button>)}
      </div>
      <div className="b3-stack" key={tab}>
        {failed||tab==='work'&&query.error?<p role="alert">{ui('Не вдалося оновити дані. Перевірте з’єднання.')}</p>:
        tab==='work'?<>{!data?<p role="status">{loading}</p>:!data.next.length?
          <p>{w('Зараз немає відкритих справ.','Сейчас нет открытых дел.','No open tasks right now.','אין משימות פתוחות כרגע.')}</p>:
          data.next.map(item=>{
            const active=data.focus?.task===item.id
            return <div className="b3-do" key={item.id} data-current={active||undefined}>
              <button type="button" data-work="open" onClick={()=>open(taskPath(item))}>
                <span><bdi>{item.title}</bdi>{item.step&&<small dir="auto">{item.step}</small>}</span><ArrowUpRight/>
              </button>
              <div>
                <span><Clock/>{asDue(item,data.today)}</span>
                {item.urgent?<b>{ui('Терміново')}</b>:null}
                {(!data.focus||active)&&<button type="button" data-work={active?'stop':'start'} disabled={busy}
                  onClick={()=>void focus(active?null:item.id)}>
                  {active?<><TimerOff/>{w('Зупинити','Остановить','Stop','עצירה')} <Countdown/></>:<>
                    <Timer/>{ui('Фокус')} · {data.minutes} {minute}</>}
                </button>}
              </div>
            </div>
          })}
          <p><LockKeyhole/>{w('Команда не бачить твій таймер. Завершення фокусу не закриває завдання.',
            'Команда не видит твой таймер. Окончание фокуса не закрывает задачу.',
            'Your timer is private. Ending focus leaves the task open.',
            'הטיימר פרטי. סיום המיקוד משאיר את המשימה פתוחה.')}</p>
          <button type="button" className="b3-chat" onClick={()=>set('team')}><Users/>
            {w('Порадитися з колегами','Посоветоваться с коллегами','Talk to a teammate','התייעצות עם הצוות')}</button>
        </>:tab==='team'?<>
          <button className="b3-chat" type="button" data-talk="people" onClick={()=>openMessenger({people:true})}>
            <Users/>{w('Особисті повідомлення','Личные сообщения','Direct messages','הודעות פרטיות')}</button>
          {rooms.map(r=><button key={r.id} className="b3-convo" type="button" data-talk={r.id} onClick={()=>openMessenger({room:r.id})}>
            <Hash/><span><bdi>{r.space?.title??ui(roomLabel(r.id))}</bdi></span>
            {r.unread>0&&<b>{r.unread>99?'99+':r.unread}</b>}<ChevronRight/>
          </button>)}
        </>:<>
          {!desk.meetings.length&&<p>{w('Запланованих зустрічей немає.','Нет предстоящих встреч.',
            'No upcoming meetings.','אין פגישות קרובות.')}</p>}
          {desk.meetings.map(m=>{
            const start=new Date(m.starts),end=new Date(m.ends)
            return <button key={m.id} type="button" className="b3-convo" data-meeting3=""
              onClick={()=>open('/crm?view=calendar&'+new URLSearchParams({day:kyivDay(start),meeting:m.id}))}>
              <CalendarDays/><span><bdi>{m.title}</bdi><small>
                {day.format(start)} · <bdi>{clock.format(start)} – {day.format(end)!==day.format(start)?day.format(end)+' · ':''}{clock.format(end)}</bdi>
              </small></span><ArrowUpRight/>
            </button>
          })}
          <button type="button" className="b3-chat" onClick={()=>open('/crm?view=calendar')}><CalendarDays/>{ui('Календар')}</button>
        </>}
      </div>
    </div>
  </dialog>
}
