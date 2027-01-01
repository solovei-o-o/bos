import {useSyncExternalStore} from 'react'
import {Braces,ChevronDown,ShieldCheck} from 'lucide-react'
import {words} from '../../../../lib/journey'
import {registeredTools,webRegistry,watchRegistrations} from '../../../../lib/work-tools.mjs'
import {useI18n} from '../../../i18n'

export function BrowserTools(){
  const {locale}=useI18n(),w=words(locale)
  const names:readonly string[]=useSyncExternalStore(watchRegistrations,registeredTools,registeredTools)
  const supported=!!webRegistry()
  const labels:Record<string,string>={
    bos_web_catalog:w('Доступні розділи та застосунки','Доступные разделы и приложения','Available sections and apps','מדורים ויישומים זמינים'),
    bos_open_panel:w('Перейти до панелі','Перейти к панели','Navigate to a panel','מעבר ללוח'),
    bos_my_work:w('Пріоритети та звіти','Приоритеты и отчёты','Priorities and reports','עדיפויות ודוחות'),
    bos_workspace_activity:w('Журнал активності','Журнал активности','Activity log','יומן פעילות'),
    bos_dot_inbox:w('Мої відкриті запити','Мои открытые запросы','My open requests','הבקשות הפתוחות שלי'),
    bos_dot_reply:w('Приватна відповідь Dot','Личный ответ Dot','Private Dot reply','תגובה פרטית של Dot'),
    bos_open_workspace_area:w('Перейти до кімнати','Перейти в комнату','Enter a room','כניסה לחדר'),
    bos_show_room_thread:w('Показати тред кімнати','Показать тред комнаты','Show a room thread','הצגת שיחת החדר'),
    bos_show_room_apps:w('Показати застосунок у кімнаті','Показать приложение в комнате','Point to an app in a room','הצבעה על יישום בחדר'),
    bos_show_dashboard:w('Показати звіт у 3D','Показать отчёт в 3D','Project a 3D report','דוח בתלת ממד')
  }
  return <details className="wd-webtools">
    <summary className="wd-detail"><Braces/><span>WebMCP<small>{names.length?
      w('Браузер підтвердив реєстрацію','Браузер подтвердил регистрацию','Registered by this browser','רשום בדפדפן')+' · '+names.length:
      supported?w('Реєстрація не підтверджена','Регистрация не подтверждена','Registration unconfirmed','הרישום לא אושר'):
      w('Браузер не підтримує WebMCP','Браузер не поддерживает WebMCP','Not supported by this browser','אין תמיכה בדפדפן')}</small></span><ChevronDown/></summary>
    <p className="wd-help"><ShieldCheck/>{w('Інструменти діють у відкритій вкладці з твоїми правами. Підключення локального агента через stdio налаштовується окремо.',
      'Инструменты действуют в открытой вкладке с твоими правами. Подключение локального агента через stdio настраивается отдельно.',
      'Browser tools use your permissions in this open tab. Local agents pair separately over stdio.',
      'כלי הדפדפן משתמשים בהרשאות שלך בלשונית הפתוחה. סוכן מקומי מתחבר בנפרד דרך stdio.')}</p>
    {!!names.length&&<ul>{names.map(name=><li key={name}><code dir="ltr">{name}</code><span>{labels[name]}</span></li>)}</ul>}
  </details>
}
