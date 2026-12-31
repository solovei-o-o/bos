'use client'
import {useState} from 'react'
import {BellRing,ChevronDown,DatabaseBackup,RefreshCw,ShieldCheck} from 'lucide-react'
import {timelineStamp,words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {send,State,useLoad} from './tools'

const endpoint='/api/bos/care'
type Action='backup'|'check'
type Health={
  version:string;enabled:boolean;hours:number;keep:number;count:number;verified:number|null
  mirrored:number|null;replica:boolean;mirrorAt:number|null;latest:string|null;automatic:boolean;separateKey:boolean
  sameSchema:boolean|null;checked:number|null;next:number|null;active:string[];run:Action|null
  history:{at:number;code:string;active:boolean}[]
}

export function CareBadge(){
  const tr=words(useI18n().locale)
  const {data}=useLoad<Health>(endpoint,120000)
  const n=data?.active.length??0
  return n>0?<span className="bl-care-count" aria-live="polite" aria-label={tr('Сповіщень','Уведомлений','Alerts','התראות')+' '+n}><BellRing size={14}/>{n}</span>:null
}

export function ServerCare(){
  const {locale}=useI18n(),tr=words(locale),format=timelineStamp(locale)
  const [open,toggle]=useState(false),[busy,lock]=useState(false),[error,show]=useState(false)
  const query=useLoad<Health>(endpoint,d=>d?.run?1000:d?.verified?30000:5000)
  async function run(action:Action){
    if(busy)return
    show(false);lock(true)
    try{await send(endpoint,{action})}catch{show(true)}finally{query.retry();lock(false)}
  }
  const d=query.data
  if(!d)return <State query={query}/>
  const t=(at:number|null)=>at?format(at):'—'
  const l:Record<string,string>={
    storage:tr('Перевірте доступ до сховища','Проверьте доступ к хранилищу','Check storage permissions','יש לבדוק גישה לאחסון'),
    key:tr('Ключ відновлення недоступний або змінений','Ключ восстановления недоступен или изменён','Recovery key missing or changed','מפתח השחזור חסר או הוחלף'),
    backup:tr('Не вдалося перевірити копію','Не удалось проверить копию','Backup could not be verified','אימות הגיבוי נכשל'),
    replica:tr('Другий носій не має останньої копії','На втором носителе нет последней копии','Latest copy missing from second drive','העותק האחרון חסר בכונן השני'),
    retention:tr('Старі копії не видалено','Старые копии не удалены','Old copies retained','עותקים ישנים לא נמחקו'),
    overdue:tr('Наступна копія прострочена','Копия просрочена','Backup overdue','מועד הגיבוי עבר'),
    disk:tr('Вільно менше 512 МБ','Свободно менее 512 МБ','Less than 512 MB free','פחות מ־512 מ״ב פנויים'),
    certificate:tr('Час оновити TLS-сертифікат','Обновите сертификат TLS','Renew TLS certificate','יש לחדש את אישור TLS'),
    channel:tr('Не вдалося перевірити канал оновлень','Не удалось проверить канал обновлений','Could not verify release channel','לא ניתן לאמת עדכונים'),
    upgrade:tr('Доступна нова версія','Доступна новая версия','Update available','קיים עדכון'),
    ai:tr('Локальна модель зупинилась','Локальная модель остановилась','Local model stopped','המודל המקומי נעצר')
  }
  const disabled=!d.enabled||busy||!!d.run
  const hint=d.run==='backup'?tr('Перевіряю копію…','Проверяю копию…','Verifying backup…','מאמת גיבוי…'):d.run==='check'?
    tr('Перевіряю підпис…','Проверяю подпись…','Checking signature…','מאמת חתימה…'):d.active.length?l[d.active[0]]:
    d.verified?tr('Перевірено','Проверено','Verified','אומת')+' · '+t(d.verified):
    tr('Очікуємо на першу копію','Ожидаем первую копию','First backup pending','ממתינים לגיבוי ראשון')
  return <section className="bl-protection bl-care" data-care-state={d.active.length?'alert':'normal'}>
    <button type="button" aria-expanded={open} aria-controls="bl-care-report" data-bl="care" onClick={()=>toggle(!open)}>
      {d.active.length?<BellRing size={18}/>:<DatabaseBackup size={18}/>}
      <span>{tr('Копії та оновлення','Копии и обновления','Backups and updates','גיבויים ועדכונים')}<small role="status">{hint}</small></span><ChevronDown size={16}/>
    </button>
    <div id="bl-care-report" hidden={!open}>
      {d.active.length>0&&<ul>{d.active.map(k=><li key={k}>{l[k]}</li>)}</ul>}
      {d.enabled&&<>
        <dl>
          <div><dt>{tr('Остання перевірена копія','Последняя проверенная копия','Last verified copy','גיבוי מאומת אחרון')}</dt><dd>{t(d.verified)}</dd></div>
          <div><dt>{tr('Наступна перевірка копії','Следующая проверка копии','Next backup due','הגיבוי הבא')}</dt><dd>{t(d.next)}</dd></div>
          <div><dt>{tr('Копії на сервері','Копии на сервере','Server copies','עותקים בשרת')}</dt><dd>{d.count} / {d.keep} · {d.hours} {tr('год','ч','h','ש׳')}</dd></div>
          <div><dt>{tr('Другий носій','Второй носитель','Second drive','כונן שני')}</dt><dd>{d.replica?t(d.mirrorAt):tr('Не підключено','Не подключён','Not connected','לא מחובר')}</dd></div>
        </dl>
        {!d.separateKey&&<p>{tr('Збережіть ключ відновлення окремо від сервера та копій. Він потрібен для відновлення.','Сохраните ключ восстановления отдельно от сервера и копий. Он понадобится для восстановления.','Keep the recovery key separate from the server and backups. You need it to restore an office.','יש לשמור את מפתח השחזור בנפרד מהשרת ומהגיבויים. בלעדיו לא ניתן לשחזר.')}</p>}
        <button type="button" className="ym-btn" disabled={disabled} data-care="backup" onClick={()=>run('backup')}><ShieldCheck size={15}/>{tr('Створити й перевірити копію','Создать и проверить копию','Back up and verify','גיבוי ואימות')}</button>
        <dl>
          <div><dt>{tr('Версія офісу','Версия офиса','Office version','גרסת המשרד')}</dt><dd>bOS X · {d.version}</dd></div>
          <div><dt>{tr('Підписаний реліз','Подписанный релиз','Signed release','גרסה חתומה')}</dt><dd>{d.latest?d.latest+' · '+t(d.checked):'—'}</dd></div>
        </dl>
        <p>{d.automatic?tr('Щоденна перевірка. Оновлення запускає адміністратор.','Ежедневная проверка. Обновление запускает администратор.','Checked daily. An administrator applies the update.','בדיקה יומית. מנהל המערכת מתקין את העדכון.'):tr('Перевірка звертається до b10s.click без даних офісу.','Проверка обращается к b10s.click без данных офиса.','Checks b10s.click without sending office data.','הבדיקה פונה אל b10s.click ללא שליחת נתוני המשרד.')}</p>
        {d.active.includes('upgrade')&&!d.sameSchema&&<p>{tr('Потрібна міграція бази даних.','Требуется миграция базы данных.','A database migration is required.','דרושה העברת מסד נתונים.')}</p>}
        <button className="ym-btn" type="button" disabled={disabled} data-care="check" onClick={()=>run('check')}><RefreshCw size={15}/>{tr('Перевірити оновлення','Проверить обновления','Check for updates','בדיקת עדכונים')}</button>
        {(query.error||error)&&<p role="alert">{tr('Статус оновлюється. Повторіть за 15 секунд.','Статус обновляется. Повторите через 15 секунд.','Refreshing status. Retry in 15 seconds.','מצב מתעדכן. נסו בעוד 15 שניות.')}</p>}
      </>}
      {!!d.history.length&&<details><summary>{tr('Журнал сповіщень','Журнал уведомлений','Alert history','יומן התראות')}</summary><dl>{d.history.map((item,i)=><div key={i}>
        <dt>{l[item.code]}</dt><dd>{item.active?tr('Виявлено','Выявлено','Detected','זוהה'):tr('Усунуто','Устранено','Resolved','נפתר')} · {t(item.at)}</dd>
      </div>)}</dl></details>}
    </div>
  </section>
}
