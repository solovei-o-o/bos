import {labels,serviceDetails} from './labels'
import type {Caption} from '../../../lib/package-catalog.ts'
import {useI18n} from '../../i18n'
import {words} from '../../../lib/journey'
export type Metric={kind:'ticket'|'project'|'updated'|'clicks'|'visits'|'members'|'stateId';value:string|number}
const states:Record<string,Caption>={
  active:['Активний','Active','Активный','פעיל'],archived:['В архіві','Archived','В архиве','בארכיון'],
  new:['Нове','New','Новое','חדש'],open:['Відкрите','Open','Открыто','פתוח'],
  pending:['Очікує','Pending','В ожидании','ממתין'],hold:['На паузі','On hold','На паузе','בהמתנה'],
  solved:['Вирішено','Solved','Решено','נפתר'],closed:['Закрито','Closed','Закрыто','סגור'],
}
export function reading(lang:string,id:string,value?:Metric,brief=false){
  const entry=serviceDetails(id)
  if(!entry||!value)return ''
  const {index,metric}=labels(lang),caption=metric(entry)
  const {kind,value:v}=value
  if(kind==='updated'&&Number.isFinite(Date.parse(String(v))))
    return (brief?'':caption+' · ')+new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'medium'}).format(new Date(v))
  if(kind==='stateId'&&Number.isSafeInteger(v))return caption+' · ID '+v
  if(typeof v==='number')return caption+' · '+new Intl.NumberFormat(lang).format(v)
  return caption+' · '+(Object.hasOwn(states,v)?states[v][index]:'—')
}
const subjects:Record<string,string>={
  bitbucket:'Repository · Read',gitea:'Repository · read:repository',
  asana:'Project · projects:read',openproject:'Project · API key',hubspot:'Company · crm.objects.companies.read',
  espocrm:'Account · read',notion:'Page · Read content',bookstack:'Books · API access',
  zendesk:'Ticket · tickets:read',zammad:'Ticket · API token',bitly:'Bitlink · clicks',
  shlink:'Short URL · API key',mailchimp:'Audience · Marketing API',listmonk:'List · API user',
}
export function ProviderScope({id,internal}:{id:string;internal?:boolean}){
  const {locale}=useI18n(),tr=words(locale)
  const item=serviceDetails(id)
  if(!item)return null
  return <div data-scope={id}>
    <p>{tr('bOS читає один об’єкт. Власник бачить лише показник і час перевірки.','bOS читает один объект. Владелец видит только показатель и время проверки.',
      'bOS reads one record. Only the metric and check time are shown to the owner.',
      'bOS קורא רשומה אחת. רק המדד ושעת האימות מוצגים לבעלים.')}</p>
    <p><b>{labels(locale).metric(item)}</b> · <a className="ym-link" href={item.docs} target="_blank" rel="noopener noreferrer" dir="ltr">{subjects[id]} ↗</a></p>
    {id==='listmonk'&&<p>{tr('Враховано лише підтверджені підписки. Час перевірки показує, коли bOS отримав дані. Сам listmonk може оновлювати статистику пізніше.',
      'Учитываются только подтверждённые подписки. Время проверки показывает, когда bOS получил данные. Сам listmonk может обновить статистику позднее.',
      'Only confirmed subscriptions count. The check time shows when bOS read the list. listmonk may refresh its statistics later.',
      'נספרות רק הרשמות מאושרות. שעת הבדיקה מראה מתי הנתונים נקראו. ייתכן שהסטטיסטיקה של listmonk תתעדכן מאוחר יותר.')}</p>}
    {internal?<p data-private-service>{tr('Внутрішня мережа. Введіть лише домен, який адміністратор закріпив за цим сервісом. Зміна маршруту потребує нового підключення.',
      'Внутренняя сеть. Введите только домен, который администратор закрепил за сервисом. После смены маршрута подключитесь заново.',
      'Private network. Use the domain your administrator pinned to this service. Reconnect if the route changes.',
      'רשת פרטית. יש להשתמש בדומיין שמנהל המערכת אישר לשירות ולחבר מחדש אם הנתיב משתנה.')}</p>:item.source&&<p>{tr('Вкажіть домен свого сервера з публічним HTTPS та IPv4. Використайте окремий ключ із мінімальним доступом.',
      'Укажите домен своего сервера с публичным HTTPS и IPv4. Используйте отдельный ключ с минимальным доступом.',
      'Enter the domain of your public HTTPS server with IPv4. Use a dedicated, least-privilege key.',
      'הזינו את הדומיין של שרת HTTPS ציבורי עם IPv4. השתמשו במפתח ייעודי עם מינימום הרשאות.')}</p>}
  </div>
}
