import {registerLanguages} from '../i18n/uk.ts'
import {useId} from 'react';
import {useI18n,localeFormat} from '../i18n';
import type {ProfitSummary} from './finance-types';
import {financeCopy} from './finance-copy';
import './profit-result.css';

const words=registerLanguages({
  en:{title:'Recorded profit or loss',empty:'No revenue or costs recorded for this period.',fees:'Partner fees',details:'See calculation',period:'Change period',register:'View ledger',source:'Review sources',review:'Open finance report',loss:'Review costs',included:'What counts here?',missing:'Leads without allocated ad cost',scope:'Only recorded amounts are included. Check payroll, taxes and other costs against your accounts before treating this as final net profit.'},
  ru:{title:'Прибыль или убыток по учёту',empty:'За этот период нет учтённой выручки или затрат.',fees:'Начисления партнёрам',details:'Посмотреть расчёт',period:'Изменить период',register:'Открыть журнал',source:'Проверить источники',review:'Открыть финансовый отчёт',loss:'Проверить затраты',included:'Что входит в расчёт?',missing:'Лиды без распределённых затрат на рекламу',scope:'В расчёте только учтённые суммы. Для окончательной чистой прибыли сверьте зарплаты, налоги и другие расходы с бухгалтерией.'},
  he:{title:'רווח או הפסד לפי הרישום',empty:'לא נרשמו הכנסות או עלויות לתקופה זו.',fees:'עמלות לשותפים',details:'הצגת החישוב',period:'שינוי תקופה',register:'פתיחת יומן הכספים',source:'בדיקת המקורות',review:'פתיחת דוח הכספים',loss:'בדיקת העלויות',included:'מה נכלל בחישוב?',missing:'לידים ללא עלות פרסום משויכת',scope:'החישוב כולל סכומים שנרשמו. לקביעת הרווח הנקי הסופי יש להתאים שכר, מסים ושאר ההוצאות לספרי הנהלת החשבונות.'},
});
export function ProfitResult({profit,compact=false}:{profit:ProfitSummary;compact?:boolean}){
  const {locale}=useI18n(),labels=words[locale],finance=financeCopy[locale],format=localeFormat(locale);
  const id=useId(),headingId=compact?id:'booked-profit';
  const date=new Intl.DateTimeFormat(format,{dateStyle:'medium',timeZone:'UTC'});
  const money=(amount:number,currency:string)=>new Intl.NumberFormat(format,{style:'currency',currency,currencyDisplay:'code'}).format(amount/100);
  const evidence=compact?profit.evidenceHref.split('#')[0]:'';
  return <section className="fin-proof" aria-labelledby={headingId}>
    <header><h2 id={headingId} tabIndex={-1}>{labels.title}</h2><div>
      <time dateTime={profit.from}>{date.format(new Date(profit.from+'T00:00:00Z'))}</time> – <time dateTime={profit.to}>{date.format(new Date(profit.to+'T00:00:00Z'))}</time> · UTC
    </div></header>
    {profit.rows.length?<ul>{profit.rows.map(r=><li key={r.currency}>
      <strong><bdi>{money(r.netMinor,r.currency)}</bdi></strong>
      {r.marginBps!==null&&<span>{finance.margin} · <bdi>{new Intl.NumberFormat(format,{style:'percent',maximumFractionDigits:2}).format(r.marginBps/10000)}</bdi></span>}
      <details><summary>{r.netMinor<0?labels.loss:labels.details} · {r.currency}</summary><dl>
        {([[finance.received,r.revenueMinor],[finance.media,r.mediaMinor],[finance.expense,r.expenseMinor],[labels.fees,r.accruedMinor]] as const).map(([key,value])=>
          <div key={key}><dt>{key}</dt><dd><bdi>{money(value,r.currency)}</bdi></dd></div>)}
      </dl></details>
    </li>)}</ul>:<p>{labels.empty}</p>}
    {profit.uncoveredLeads>0&&<p>{labels.missing} · <b>{profit.uncoveredLeads.toLocaleString(format)}</b>. <a href={evidence+'#finance-source-rows'}>{labels.source}</a></p>}
    {compact?<details><summary>{labels.included}</summary><p>{labels.scope}</p></details>:<p>{labels.scope}</p>}
    <nav aria-label={labels.title}>{compact?<a href={profit.evidenceHref}>{labels.review}</a>:<><a href="#finance-period">{labels.period}</a><a href="#finance-register">{labels.register}</a></>}</nav>
  </section>;
}
