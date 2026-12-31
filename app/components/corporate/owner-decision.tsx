'use client';
import {localized} from '../i18n/uk.ts'
import {useEffect,useState} from 'react';
import './owner-decision.css';
import {api,jsonBody} from '../api';
import {useI18n,type Locale} from '../i18n';

type View={id:string;kind:string;state:string;expiresAt:string;values?:Record<string,unknown>};
const label={
  heading:['Your decision','Ваше решение','ההחלטה שלך'],loading:['Opening proposal…','Открываем предложение…','פותחים את ההצעה…'],
  invite:['Give a teammate access','Выдать сотруднику доступ','מתן גישה לצוות'],change_access:['Change a teammate’s access','Изменить доступ сотрудника','שינוי גישה לעובד'],
  book:['Record a financial transaction','Провести запись в финансовом учёте','רישום תנועה כספית'],
  publish_page:['Publish this page on the public website','Опубликовать страницу на открытом сайте','פרסום דף באתר הציבורי'],
  withdraw_page:['Take this page off the public website','Снять страницу с открытого сайта','הסרת דף מהאתר הציבורי'],
  approve:['Confirm action','Подтвердить действие','אישור הפעולה'],decline:['Decline','Отклонить','דחייה'],expires:['Valid until','Действует до','בתוקף עד'],
  applied:['Done. The change has been recorded.','Готово. Изменение записано.','בוצע. השינוי נרשם.'],
  declined:['You declined this proposal.','Вы отклонили предложение.','ההצעה נדחתה.'],expired:['This proposal expired. Ask your assistant for a new one.','Срок истёк. Попросите ассистента подготовить новое предложение.','תוקף ההצעה פג. אפשר לבקש מהעוזר הצעה חדשה.'],
  failed:['The change could not be applied. Check the record and prepare a new proposal.','Действие не выполнено. Проверьте запись и подготовьте новое предложение.','הפעולה לא בוצעה. יש לבדוק את הרשומה ולהכין הצעה חדשה.'],
  processing:['Checking the outcome. Refresh the status before taking further action.','Уточняем результат. Обновите статус перед следующим действием.','התוצאה נבדקת. יש לרענן את המצב לפני פעולה נוספת.'],
  unconfirmed:['Check the record in its module before repeating this action.','Результат неизвестен. Перед повтором проверьте запись в её разделе.','התוצאה לא ידועה. יש לבדוק את הרשומה לפני ניסיון נוסף.'],
  error:['Cannot open this proposal. Check your account or request a new link.','Не удалось открыть предложение. Проверьте аккаунт или попросите новую ссылку.','לא ניתן לפתוח את ההצעה. בדקו את החשבון או בקשו קישור חדש.'],
  retry:['Refresh status','Обновить статус','רענון מצב'],name:['Name','Имя','שם'],email:['Sign-in email','Email входа','דוא״ל כניסה'],
  appRole:['Role','Роль','תפקיד'],previousRole:['Current role','Текущая роль','התפקיד הקיים'],projectIds:['Project access','Доступ к проектам','גישה לפרויקטים'],projectNames:['Projects','Проекты','פרויקטים'],
  status:['Membership status','Статус сотрудника','מצב חברות'],kind:['Entry type','Вид записи','סוג רשומה'],amountMinor:['Amount','Сумма','סכום'],
  currency:['Currency','Валюта','מטבע'],bookedOn:['Booking date','Дата проводки','תאריך רישום'],reference:['Document','Основание','אסמכתה'],accrualReference:['Original accrual','Исходное начисление','צבירה מקורית'],
  projectId:['Project ID','ID проекта','מזהה פרויקט'],sourceId:['Source ID','ID источника','מזהה מקור'],nodeId:['Node ID','ID направления','מזהה יחידה'],
  projectName:['Project','Проект','פרויקט'],sourceName:['Source','Источник','מקור'],nodeName:['Division','Направление','יחידה'],
  paymentTitle:['Scheduled payment','Плановая оплата','תשלום מתוכנן'],action:['Action','Действие','פעולה'],reason:['Reason','Причина','סיבה'],
  record:['Record actual payment','Внести фактическую оплату','רישום תשלום בפועל'],void:['Correct erroneous posting','Исправить ошибочную проводку','תיקון רישום שגוי'],
  originalReference:['Original document','Исходный документ','אסמכתה מקורית'],originalBookingDate:['Original booking date','Дата исходной проводки','תאריך רישום מקורי'],
  slug:['Public page address','Адрес страницы','כתובת הדף'],title:['Page title','Заголовок страницы','כותרת הדף'],body:['Page content','Содержание страницы','תוכן הדף'],revision:['Revision','Версия','גרסה'],
  pending:['Awaiting first sign-in','Ожидает первого входа','בהמתנה לכניסה ראשונה'],active:['Active','Активен','פעיל'],revoked:['Access revoked','Доступ отозван','הגישה הוסרה'],
  revenue:['Revenue','Выручка','הכנסה'],expense:['Expense','Расход','הוצאה'],media_spend:['Advertising cost','Расходы на рекламу','הוצאות פרסום'],
  accrual:['Partner accrual','Начисление партнёру','צבירה לשותף'],settlement:['Record completed payout','Учесть проведённую выплату','רישום תשלום שכבר בוצע'],
  admin:['Administrator','Администратор','מנהל מערכת'],tech:['Technical specialist','Технический специалист','איש טכני'],manager:['Sales manager','Менеджер по продажам','מנהל מכירות'],
  shift_lead:['Shift lead','Руководитель смены','מנהל משמרת'],supervisor:['Supervisor','Супервизор','מפקח'],sales_head:['Head of sales','Руководитель продаж','מנהל צוות מכירות'],worker:['Field worker','Исполнитель','עובד שטח'],affiliate_manager:['Affiliate manager','Менеджер партнёров','מנהל שותפים'],
  affiliate:['Affiliate','Партнёр','שותף'],buying_head:['Head of buying','Руководитель баинга','מנהל רכש מדיה'],finance:['Finance','Финансист','כספים'],
  noProjects:['No project grants','Проекты не назначены','לא הוקצו פרויקטים'],workspaceRole:['Workspace-wide role','Доступ на уровне всего офиса','תפקיד כלל־ארגוני'],
  buyer:['Buyer','Баер','קניין מדיה'],ad_credit:['Ad balance credit','Пополнение рекламного баланса','זיכוי יתרת פרסום'],ad_debit:['Ad balance debit','Списание с рекламного баланса','חיוב יתרת פרסום'],
  adNote:['Updates the balance tracked in CRM. Transfers and profit are unaffected.','Изменится учтённый в CRM рекламный остаток. Переводы и прибыль останутся прежними.','הפעולה מעדכנת את יתרת הפרסום הרשומה במערכת בלבד.'],
  important:['The entry records money already earned, spent or paid.','Запись отражает выручку, расход или уже совершённую выплату.','הרישום מתעד הכנסה, הוצאה או תשלום שכבר בוצע.'],
} as const;
export function decisionLabel(locale:Locale,key:string){
  const values=(label as Record<string,readonly string[]>)[key];
  return values?localized(values,locale):key;
}
const path='/api/core/owner-decision';
export function OwnerDecisionPanel({proposalId,onChange}:{proposalId?:string;onChange?:()=>void}={}){
  const {locale}=useI18n(),t=(key:string)=>decisionLabel(locale,key);
  const [routeId,setId]=useState(''),[stored,setResult]=useState<View|null>(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[attempt,setAttempt]=useState(0);
  const id=proposalId??routeId;
  const result=stored?.id===id?stored:null;
  function reload(){setResult(null);setFailed(false);setAttempt(n=>n+1);}
  useEffect(()=>{if(!id)return;function refresh(){if(document.visibilityState==='visible')reload();else setResult(null);}
    document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);
    return()=>{document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);};},[id]);
  useEffect(()=>{if(proposalId)return;function sync(){setId(new URLSearchParams(location.search).get('decision')??'');setFailed(false);}sync();window.addEventListener('popstate',sync);return()=>window.removeEventListener('popstate',sync);},[proposalId]);
  useEffect(()=>{if(!id)return;const ctrl=new AbortController();
    api<View>(path+'?'+new URLSearchParams({id}),{signal:ctrl.signal}).then(r=>{if(!ctrl.signal.aborted)setResult(r);}).catch(()=>{if(!ctrl.signal.aborted)setFailed(true);});
    return()=>ctrl.abort();},[id,attempt]);
  useEffect(()=>{if(!result||result.state!=='pending')return;
    const timer=setTimeout(()=>setResult(r=>r?.state==='pending'?{...r,state:'expired',values:undefined}:r),Math.max(0,Date.parse(result.expiresAt)-Date.now()));
    return()=>clearTimeout(timer);},[result]);
  async function decide(choice:'approve'|'decline'){
    if(busy||result?.state!=='pending')return;setBusy(true);
    try{setResult(await api<View>(path,{method:'POST',...jsonBody({id,choice})}));setFailed(false);onChange?.();}
    catch{setResult(null);setFailed(true);}finally{setBusy(false);}
  }
  if(!id)return null;
  const v=result?.values??{};
  const fields=['email','name','previousRole','appRole','status','projectNames','projectIds','paymentTitle','action','reason','originalReference','originalBookingDate','kind','buyer','amountMinor','bookedOn','reference','accrualReference','nodeName','projectName','sourceName','nodeId','projectId','sourceId','slug','title','body','revision'];
  function format(k:string,item:unknown){
    if(k==='amountMinor'&&typeof item==='number'&&typeof v.currency==='string')return new Intl.NumberFormat(locale,{style:'currency',currency:v.currency}).format(item/100);
    if(Array.isArray(item))return item.length?item.join(', '):t(['admin','tech','finance'].includes(String(v.appRole))?'workspaceRole':'noProjects');
    if(['appRole','previousRole','status','kind','action'].includes(k))return t(String(item));
    return String(item);
  }
  const adBalance=result?.kind==='book'&&(v.kind==='ad_credit'||v.kind==='ad_debit');
  return <section className="office-group owner-decision" aria-live="polite">{!proposalId&&<h2>{t('heading')}</h2>}
    {failed?<p role="alert">{t('error')}</p>:!result?<p>{t('loading')}</p>:<>
      <h3>{t(adBalance?String(v.kind):result.kind)}</h3>{result.state==='pending'?<>
        <dl>{fields.filter(k=>v[k]!=null&&!(k==='kind'&&adBalance)&&!(k==='projectIds'&&v.projectNames)&&!(k==='projectId'&&v.projectName)&&!(k==='sourceId'&&v.sourceName)&&!(k==='nodeId'&&v.nodeName)).map(k=><div key={k}><dt>{t(k)}</dt><dd dir="auto">{format(k,v[k])}</dd></div>)}</dl>
        {result.kind==='book'&&<p>{t(adBalance?'adNote':'important')}</p>}
        <p>{t('expires')} {new Date(result.expiresAt).toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</p>
        <div className="decision-actions"><button className="lr-primary" disabled={busy} onClick={()=>void decide('approve')}>{t('approve')}</button><button className="lr-secondary" disabled={busy} onClick={()=>void decide('decline')}>{t('decline')}</button></div>
      </>:<p>{t(result.state)}</p>}</>}
    {(failed||result?.state==='processing'||result?.state==='unconfirmed')&&<button className="lr-secondary" onClick={reload}>{t('retry')}</button>}
  </section>;
}
