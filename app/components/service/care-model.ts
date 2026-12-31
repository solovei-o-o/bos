import type {DeskProps,Input,Route,Topic,Words} from './types'

export type Which='main'|'trial'
export type Position={id:string;code:string;principal:number;coupon:number;opened:number;matures:number;closed:number|null;paid:number|null}
export type Practice={id?:string;which:Which;cash:number;revision:number;invested:number;bonds:Position[];
  holdings:{symbol:string;units:number;value:number;pnl:number}[];openOrders:{symbol:string;side:string;units:number}[];
  totals:{balanced:boolean;equity:number;free:number;net:number;fees:number}}
export type RequestKind='guide'|'verify'|'exercise'|'deposit'|'withdraw'
export type Terms={period:string;rule:string;symbol:string;fee:number;stop:number}
export type Scores={initial:number;cash:number;net:number;fees:number;orders:number;worst:number}
export type Exercise={terms:Terms;scores:Scores;comment:string}
export type Item={id:string;kind:RequestKind;revision:number;state:string;created:string;updated:string;expires:number|null;
  body:{title?:string;text?:string;target?:Topic;button?:string;cents?:number;symbol?:string;channel?:string};
  answer:{exercise?:Exercise;note?:string;receipt?:string;file?:{id:string;title:string;hash:string}}}
export type CareScreen={ready:boolean;now:number;accounts:Practice[];canCheck:boolean;shared:Which|null;until:number|null;
  enrolled:boolean;revision:number;terms:{code:string;days:number;bps:number}[];requests:Item[];more:boolean;pending:Item[];
  seatRevision:number}
export type CarePage='care'|'accounts'|'activity'|'payments'|'bonds'|'lab'
export const careTopics:CarePage[]=['accounts','payments','activity','bonds','lab']
export type CareProps=DeskProps&{route:CarePage;book?:string;choose:(s:string)=>void;symbol?:string;select:(symbol:string)=>void}
export type CareState=CareProps&{screen:CareScreen;guest:boolean;usd:(cents:number)=>string;
  active?:Practice;perform:(op:string,args?:Input)=>Promise<boolean>;go:(r:Route)=>void}
export const amount=(v:string)=>{
  const n=v.trim().replace(',','.')
  if(!/^\d{1,7}(\.\d{1,2})?$/.test(n))return 0
  const [a,b='']=n.split('.')
  return Math.min(Number(a+b.padEnd(2,'0')),100_000_001)
}
export function careCaption(w:Words,kind='',state=''){
  const kinds:Record<string,string>={
    guide:w('Підказка','Подсказка','Guidance','הדרכה'),
    verify:w('Перевірка документа','Проверка документа','Document check','בדיקת מסמך'),
    deposit:w('Поповнення · DEMO','Пополнение · DEMO','Deposit · DEMO','הפקדה · DEMO'),
    withdraw:w('Виведення · DEMO','Вывод · DEMO','Withdrawal · DEMO','משיכה · DEMO'),
    exercise:w('Навчальна вправа','Учебное задание','Practice assignment','תרגיל'),
    share:w('Увімкнено перегляд одного рахунку','Открыт просмотр одного счёта','One account shared for viewing','חשבון אחד שותף לצפייה'),
    unshare:w('Перегляд припинено','Просмотр прекращён','Sharing stopped','השיתוף הופסק')}
  const states:Record<string,string>={
    started:w('У роботі','В работе','In progress','בתהליך'),
    open:w('Очікує','Ожидает','Pending','ממתין'),opened:w('Відкрито','Открыто','Opened','נפתח'),
    cancelled:w('Скасовано','Отменено','Cancelled','בוטל'),dismissed:w('Пропущено','Пропущено','Dismissed','נדחה'),
    sent:w('На перевірці','На проверке','In review','בבדיקה'),expired:w('Час минув','Время истекло','Expired','פג תוקף'),
    approved:w('Підтверджено','Подтверждено','Approved','אושר'),declined:w('Відхилено','Отклонено','Declined','סורב')}
  return [kinds[kind],states[state]].filter(Boolean).join(' · ')
}
