'use client'
import {CalendarSync,ChevronRight,Pause,RefreshCw,ShieldCheck,Trash2} from 'lucide-react'
import {useState} from 'react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import type {mirror} from '../../server/team/calendar-share'
import {Integration,Modal,State,send,stamp,team,useAction,useLoad,type Desk} from './tools'

type Status=Awaited<ReturnType<typeof mirror>>
const path=team+'google-mirror'
const label='Workspace · bOS'

export function DeviceCalendar({desk}:{desk:Desk}){
  const w=words(useI18n().locale)
  const [opened,setOpen]=useState(()=>new URLSearchParams(location.search).get('mirror')==='setup')
  const linked=desk.google.connected.includes('mirror')
  const result=useLoad<Status>(linked?path:null,30000)
  const s=result.data
  const action=useAction()
  const locked=!!s?.busy||action.busy||!s||!!result.error
  const state=!linked?w('Підключення','Подключение','Connect','חיבור')
    :!s?'…':s.busy?w('Синхронізація','Синхронизация','Syncing','סנכרון')
    :s.status==='error'||s.status==='check'?w('Перевір підключення','Проверь подключение','Check connection','צריך לבדוק את החיבור')
    :s.mode==='clean'?w('Прибираю копії','Удаляю копии','Removing copies','הסרת עותקים')
    :s.mode==='paused'?s.established?w('Пауза','Пауза','Paused','הושהה'):w('Налаштувати','Настроить','Set up','הגדרה')
    :s.status==='pending'?w('У черзі','В очереди','Queued','בתור')
    :s.mode==='blocks'?w('Лише зайнятість','Только занятость','Busy time only','זמני תפוסה בלבד')
    :w('З назвами','С названиями','Titles included','כולל כותרות')
  function run(cmd:Status['mode']|'refresh'){
    if(!s||locked)return
    if(cmd==='clean'&&!confirm(w('Прибрати з Google незмінені копії та зупинити синхронізацію?','Удалить из Google неизменённые копии и остановить синхронизацию?',
      'Remove unedited copies from Google and stop syncing?','למחוק את העותקים שלא נערכו ב-Google ולעצור את הסנכרון?')))return
    if(s.status==='check'&&!s.established&&!confirm(w('Google не відповів. Перевір, чи вже з’явився календар. Створити новий?',
      'Google не ответил. Проверь, появился ли календарь. Создать новый?','Check Google for an existing calendar after the timeout. Create a new one?',
      'אין תשובה מ-Google. כדאי לבדוק אם כבר נוצר לוח. ליצור חדש?')))return
    void action.run(()=>send(path,{action:cmd,version:s.version}),'','saved')
  }
  const title=w('Робочий план на пристрої','Рабочий план на устройстве','Work plan on your devices','תוכנית העבודה במכשירים שלך')
  if(!linked&&!desk.google.configured)return null
  return <>
    <div className="ym-connection" data-calendar-mirror>
      <div><b>{title}</b><small>Google Calendar · {state}{s?.synced?' · '+stamp(new Date(s.synced).toISOString()):''}{s?.skipped?' · ⚠ '+s.skipped:''}</small></div>
      <button className="ym-btn" onClick={()=>setOpen(true)}><CalendarSync size={16}/>{w('Керувати','Управлять','Manage','ניהול')}<ChevronRight size={14}/></button>
    </div>
    {opened&&<Modal title={title} onClose={()=>setOpen(false)} busy={action.busy}>
      <section className="ym-form" data-device-sync>
        <p>{w('Підключи робочий Google на телефоні чи комп’ютері та вибери в застосунку календаря',
          'Подключи рабочий Google на телефоне или компьютере и выбери в календаре',
          'Sign into your work Google account on your phone or computer. In its calendar app, select',
          'יש לחבר את חשבון העבודה של Google בטלפון או במחשב ולבחור ביישום היומן את')} <b dir="ltr">{label}</b>.</p>
        <Integration desk={desk} purpose="mirror"/>
        <small>{w('Окремий календар оновлюється автоматично. Зустрічі й твої дедлайни за 31 минулий день і рік уперед. Без описів, посилань і гостей.',
          'Отдельный календарь обновляется автоматически. Встречи и твои сроки за 31 прошедший день и год вперёд. Без описаний, ссылок и гостей.',
          'A separate calendar updates automatically with meetings and your deadlines from the past 31 days through next year. No notes, links or guests.',
          'יומן נפרד מתעדכן אוטומטית עם פגישות ומועדי היעד שלך מ־31 הימים האחרונים ועד שנה קדימה. בלי פרטים, קישורים ואורחים.')}</small>
        {linked&&<>
          <State query={result}/>
          {s&&<>
            <strong role="status">{state}{s.synced?' · '+s.count+' · '+stamp(new Date(s.synced).toISOString()):''}</strong>
            {s.skipped>0&&<p role="alert">{w('Пропустив записи зі змінами в Google','Пропущены изменённые записи Google','Skipped items changed in Google','דילגתי על פריטים שהשתנו ב-Google')} · {s.skipped}</p>}
            <button className="ym-btn ym-primary" disabled={locked||s.mode==='blocks'} data-device-mode="blocks" onClick={()=>run('blocks')}>
              <ShieldCheck size={16}/>{w('Лише зайнятість','Только занятость','Busy time only','זמני תפוסה בלבד')}</button>
            <button className="ym-btn" disabled={locked||s.mode==='titles'} data-device-mode="titles" onClick={()=>run('titles')}>
              {w('Копіювати з назвами','Копировать с названиями','Include event titles','העתקה עם כותרות')}</button>
            <small>{w('Назви будуть доступні через Google і можуть з’явитися в сповіщеннях пристрою. Копії оновлюються з простору в Google. Пауза чи від’єднання залишає їх у календарі.',
              'Названия будут доступны через Google и могут отображаться в уведомлениях. Копии обновляются из пространства в Google. При паузе или отключении они сохранятся.',
              'Titles go to Google and may appear in notifications. Updates flow from the workspace to Google. Pausing or disconnecting leaves copies in the calendar.',
              'הכותרות יישלחו ל-Google ועשויות להופיע בהתראות. עדכונים עוברים מסביבת העבודה ל-Google. השהיה או ניתוק ישאירו את העותקים ביומן.')}</small>
            {s.established&&<div className="ym-row ym-wrap">
              {s.mode!=='paused'&&<>
                <button className="ym-btn" disabled={locked} data-device-mode="refresh" onClick={()=>run('refresh')}><RefreshCw size={16}/>{w('Оновити','Обновить','Sync now','סנכרון עכשיו')}</button>
                <button className="ym-btn" disabled={locked} data-device-mode="paused" onClick={()=>run('paused')}><Pause size={16}/>{w('Пауза','Пауза','Pause','השהיה')}</button>
              </>}
              <button className="ym-btn" disabled={locked} data-device-mode="clean" onClick={()=>run('clean')}><Trash2 size={16}/>{w('Прибрати копії','Убрать копии','Remove copies','הסרת עותקים')}</button>
            </div>}
          </>}
        </>}
        {action.feedback}
      </section>
    </Modal>}
  </>
}
