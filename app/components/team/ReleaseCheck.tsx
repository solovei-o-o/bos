import {useState} from 'react'
import {CheckCircle2,ChevronDown,Download,FileWarning,RefreshCw,ShieldCheck} from 'lucide-react'
import {useI18n} from '../i18n'
import {words} from '../../lib/journey'
import {useLoad} from './tools'
import {workspaceVersion} from '../../lib/workspace-version.mjs'
import type {Product} from '../../lib/product-suite'

type Report={
  version:string;at:number;structureOK:boolean;certificate:boolean
  modules:{name:Product;passed:number;total:number}[]
  bundles:{server:boolean;agents:boolean;web:boolean}
  maintenance:null|{unavailable:true}|{unavailable?:false;enabled:boolean;channel:boolean;verified:number|null;alerts:number;separateKey:boolean;replica:boolean}
}
function save(report:Report){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}))
  a.download='bOS-'+report.version+'-readiness.json'
  a.click()
  window.setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
export default function ReleaseCheck(){
  const {locale}=useI18n(),tr=words(locale)
  const [open,setOpen]=useState(false)
  const query=useLoad<Report>(open?'/api/bos/readiness':null)
  const data=query.error?undefined:query.data
  const care=data?.maintenance
  const healthy=data?.structureOK&&data.version===workspaceVersion
  const when=(value:number)=>new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(value)
  const Flag=({good}:{good:boolean})=>good?<CheckCircle2 size={16} aria-label={tr('Готово','Готово','Passed','תקין')}/>:
    <FileWarning size={16} aria-label={tr('Перевірити','Проверить','Check required','נדרשת בדיקה')}/>
  const yes=tr('Увімкнено','Включено','On','מופעל'),no=tr('Вимкнено','Выключено','Off','כבוי')
  return <details className="bc-release" data-release-check onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><ShieldCheck size={18}/>{tr('Перевірка інсталяції','Проверка установки','Installation check','בדיקת התקנה')}
      <span dir="ltr">bOS {workspaceVersion}</span><ChevronDown size={16}/></summary>
    {open&&<div className="bc-check-body">
      {query.error?<div role="alert">{tr('Перевірку не завершено. Спробуй ще раз.','Проверка не завершена. Повтори попытку.','Check incomplete. Try again.','הבדיקה לא הושלמה. נסו שוב.')}</div>:
        !data?<div role="status">{tr('Перевіряю…','Проверяю…','Checking…','בבדיקה…')}</div>:
      <>
        <div className="bc-check-top" role="status" data-structure={healthy?'ok':'check'}>
          <Flag good={!!healthy}/>
          <strong>{data.version!==workspaceVersion?tr('Сервер оновлено. Перезавантаж сторінку.','Сервер обновлён. Перезагрузи страницу.','Server version changed. Reload this page.','גרסת השרת השתנתה. נא לרענן את הדף.'):
            healthy?tr('Структура модулів і файли на місці','Структура модулей и файлы на месте','Module schemas and files present','מבנה המודולים והקבצים תקין'):
            tr('Є розбіжності в інсталяції','Есть несоответствия в установке','Installation needs attention','ההתקנה דורשת טיפול')}</strong>
          <time dateTime={new Date(data.at).toISOString()}>{when(data.at)}</time>
        </div>
        <p>{tr('Перевіряємо структуру таблиць, наявність основних файлів і строк дії TLS. Підключення до сторонніх сервісів перевіряй у «Конекторах».',
          'Проверяем структуру таблиц, наличие основных файлов и срок действия TLS. Внешние подключения проверь в разделе «Коннекторы».',
          'Checks table structure, key files and TLS dates. Test external accounts separately in Connectors.',
          'הבדיקה מכסה מבנה טבלאות, קבצים חיוניים ותוקף TLS. חשבונות חיצוניים נבדקים בנפרד במחברים.')}</p>
        <ul>{data.modules.map(m=><li key={m.name} dir="ltr" data-release-group={m.name}>
          <Flag good={m.passed===m.total}/>{m.name}<span>{m.passed} / {m.total}</span>
        </li>)}</ul>
        <div className="bc-check-files">
          {Object.entries({...data.bundles,TLS:data.certificate}).map(([name,value])=><span key={name}>
            <Flag good={value}/>{name==='agents'?tr('Комплекти агентів','Комплекты агентов','Agent files','קובצי סוכנים'):
              name==='server'?tr('Сервер','Сервер','Server','שרת'):name==='web'?'Web':name}
          </span>)}
        </div>
        {!care||care.unavailable?<p>{tr('Стан резервування й оновлень недоступний.','Состояние резервирования и обновлений недоступно.',
          'No backup or update status available.','מצב הגיבוי והעדכונים אינו זמין.')}</p>:
          <dl>
            <div><dt>{tr('Остання перевірена копія','Последняя проверенная копия','Last verified backup','גיבוי מאומת אחרון')}</dt>
              <dd>{care.verified?when(care.verified):care.enabled?tr('Ще не перевірено','Ещё не проверено','Not verified yet','טרם אומת'):no}</dd></div>
            <div><dt>{tr('Автоперевірка оновлень','Автопроверка обновлений','Automatic update checks','בדיקות עדכונים אוטומטיות')}</dt><dd>{care.channel?yes:no}</dd></div>
            <div><dt>{tr('Активні попередження','Активные оповещения','Active alerts','התראות פעילות')}</dt><dd>{care.alerts}</dd></div>
          </dl>}
      </>}
      {(data||query.error)&&<div className="bc-check-tools">
        <button type="button" className="ym-btn" data-check-retry onClick={query.retry}><RefreshCw size={15}/>{tr('Повторити','Повторить','Check again','בדיקה חוזרת')}</button>
        {data&&<button type="button" className="ym-btn" data-check-download onClick={()=>save(data)}><Download size={15}/>{tr('Звіт JSON','Отчёт JSON','JSON report','דוח JSON')}</button>}
      </div>}
    </div>}
  </details>
}
