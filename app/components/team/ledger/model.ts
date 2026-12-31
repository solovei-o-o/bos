import {words,type Language} from '../../../lib/journey'
export type Label=ReturnType<typeof words>
export type Alert={days:number;date:string;amount:number}|null
export type Pulse={currency:string;cash:number;receivable:number;payable:number;pending:number;overdue:number;shortfall:Alert;asOf:string}
export type Exposure={id:string;node:string;kind:string;ref:string;peer?:string;day:string;due:string;amount:number;remaining:number;fee:number}
export type Order=Exposure&{available:number;previousDue?:string;previousRef?:string;state:string;source?:string;buyer?:string;account:string;counter:string;target:string;mine:number;note:string}
export type Account={id:string;name:string;day:string;balance:number}
export type Movement={id:string;account:string;delta:number;day:string;ref:string;kind:string}
export type ImportRow=Omit<Movement,'id'|'kind'|'account'>&{bankId:string}
export type Budget={node:string;version:string|null;month:string;limit:number|null;used:number;reserved:number;free:number|null}
export type Totals={income:number;media:number;expense:number;payroll:number;fees:number;costs:number;result:number;cash:number;
  prepaid:number;transit:number;receivable:number;payable:number;liabilities?:number;nonCash?:number;capital:number;assets:number;balanced:boolean}
export type Efficiency={ftd:number;media:number;other:number;mediaCPA:number|null;fullCPA:number|null}
export type JournalRow=Order&{seq:number;author:string|null;role:string;qty:number;geo:string;related:string|null;at:string;
  legs:{code:string;delta:number;pocket:string|null}[]}
export type Book={
 delegated?:boolean
 owner:boolean;demo:boolean;now:string;currency:string;from:string;to:string;closed:string|null
 nodes:{id:string;title:string}[];sources:{id:string;name:string;project:string;projectId:string;node:string}[]
 buyers:{id:string;name:string;sources:string[]}[];accounts:Account[];invoices:Exposure[];orders:Order[]
 budgets:Budget[];month:string;balance:Totals;closing:Totals;profit:Totals;cashFlow:{incoming:number;outgoing:number;opening:number;closing:number;net:number}
 kpis:Efficiency&{byPeriod:(Efficiency&{start:string;end:string})[];byTeam:(Efficiency&{node:string;source:string|null;buyer:string|null;geo:string|null})[]}
 forecast:{alternate:{delay:number[];collect:number[]};shortfall:Alert;overdue:number;delay3:Alert;collect:Alert;closing:number;
   days:{date:string;balance:number;incoming:number;outgoing:number}[]
   scheduled:{id:string;ref:string;amount:number;due:string;overdue:boolean;inbound:boolean;tentative:boolean;kind:string}[]
   plans:{id:string;title:string;version:number;start:string;end:string;revenue:number;media:number;expense:number;accrued:number}[]}
 journal:{items:JournalRow[];more:boolean;page:number}
 core:{totals:{revenue:number;media:number;expense:number;accrued:number;result:number}|null;cash:number|null;eligible:boolean}
 reconciliation:{open:Movement[];feed:(ImportRow&{account:string})[]}
}
export const currencies=['USD','EUR','GBP','ILS','UAH','CAD','AUD','USDT']
export const endpoint='/api/bos/finance'
export const portal='/crm?view=finance&show=ledger'
export const digits=(c:string)=>c==='USDT'?6:2
export function parseMoney(raw:string,c:string){
  const s=raw.trim().replace(',','.'),n=digits(c),[whole,part='']=s.split('.')
  if(!/^\d+(?:\.\d+)?$/.test(s)||part.length>n)return NaN
  const v=Number(whole+part.padEnd(n,'0'))
  return Number.isSafeInteger(v)&&v<=100_000_000_000?v:NaN
}
export function decimal(n:number,c:string){
  const v=String(Math.abs(n)).padStart(digits(c)+1,'0')
  return (n<0?'-':'')+v.slice(0,-digits(c))+'.'+v.slice(-digits(c))
}
export function printer(locale:Language,c:string){
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:digits(c),minimumFractionDigits:2})
  return (v:number|null)=>v==null?'—':fmt.format(v/(10**digits(c)))
}
export function stamp(locale:Language){
  const fmt=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
  return (s:string)=>fmt.format(new Date(s))
}
export const kinds=(t:Label)=>({
 account:t('Відкрити рахунок','Открыть счёт','Open ledger account','פתיחת חשבון בספרים'),
 invoice:t('Рахунок клієнту','Счёт клиенту','Issue invoice','חשבונית ללקוח'),
 receipt:t('Отримати оплату','Получить оплату','Record receipt','רישום תקבול'),
 bill:t('Рахунок від постачальника','Счёт от поставщика','Supplier bill','חשבון מספק'),
 payroll:t('Зарплата й бонус','Зарплата и бонус','Salary and bonus','שכר ובונוס'),
 settle:t('Запит на оплату','Запрос оплаты','Request payment','בקשת תשלום'),
 reschedule:t('Запропонувати іншу дату','Предложить другую дату','Propose a new date','הצעת מועד חדש'),
 topup:t('Поповнення реклами','Пополнение рекламы','Ad top-up','טעינת תקציב פרסום'),
 transfer:t('Між рахунками','Между счетами','Internal transfer','העברה פנימית'),
 approve:t('Погодити','Одобрить','Approve','אישור'),
 decline:t('Відхилити','Отклонить','Decline','דחייה'),
 cancel:t('Скасувати запит','Отменить запрос','Cancel request','ביטול בקשה'),
 paid:t('Зафіксувати оплату','Подтвердить оплату','Record payment','רישום תשלום'),
 credit:t('Підтвердити зарахування','Подтвердить зачисление','Confirm ad credit','אישור זיכוי פרסום'),
 spend:t('Списати витрати реклами','Учесть расходы рекламы','Record ad spend','רישום הוצאות פרסום'),
 results:t('Додати FTD','Добавить FTD','Record FTDs','רישום הפקדות ראשונות'),
 limit:t('Ліміт на місяць','Лимит на месяц','Monthly limit','מגבלה חודשית'),
 match:t('Звірити','Сверить','Reconcile','התאמה'),
 import:t('Виписка CSV','Выписка CSV','Statement CSV','דף חשבון CSV')
})
export type Kind=keyof ReturnType<typeof kinds>
export type Draft={kind:Kind;document?:Exposure|Order;due?:string;budget?:Budget;movement?:Movement;bank?:ImportRow}
export type Start=(draft:Draft)=>void
export type Props={d:Book;t:Label;f:(v:number|null)=>string;date:(s:string)=>string;start:Start}
export const codes=(t:Label):Record<string,string>=>({
 cash:t('Гроші','Деньги','Cash','מזומנים'),capital:t('Початковий капітал','Начальный капитал','Opening equity','הון פתיחה'),
 revenue:t('Дохід','Доход','Revenue','הכנסות'),media:t('Реклама','Реклама','Media spend','פרסום'),
 fees:t('Комісії','Комиссии','Fees','עמלות'),expense:t('Інші витрати','Прочие расходы','Other costs','עלויות נוספות'),
 payroll:t('Команда','Команда','Payroll','שכר'),prepaid:t('На рекламі','В рекламе','Ad balance','יתרת פרסום'),
 transit:t('У дорозі','В пути','In transit','בדרך'),receivable:t('Нам винні','Нам должны','Receivables','חייבים'),
 payable:t('Ми винні','Мы должны','Payables','זכאים'),result:t('Результат','Результат','Net result','תוצאה נטו'),
})
export const name=(list:{id:string;name:string}[],id:string|null)=>list.find(r=>r.id===id)?.name??'—'
