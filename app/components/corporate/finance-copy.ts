import {ukCopy} from '../i18n/uk.ts'
const en = {
  node:'Company node', general:'Entire node', report:'Finance by source', from:'From (UTC)', to:'Through (UTC)', project:'Project', source:'Traffic source', all:'All', period:'Apply period',
  loading:'Loading accounts…', received:'Booked revenue', media:'Media spend', expense:'Other costs', accrual:'Partner accrual', paid:'Paid', due:'Outstanding', result:'Booked result',
  group:'Source performance', leads:'Leads', valid:'Valid', qualified:'Qualified', sales:'Sales', currency:'Currency', office:'Core office', projectTotal:'Project total', noData:'No entries for these filters.',
  noMoney:'No financial amounts have been recorded for this period.', post:'Book entry', kind:'Entry type', amount:'Amount', date:'Booking date (UTC)', ref:'Document or payment reference',
  save:'Record entry', saved:'Entry recorded.', close:'Cancel', settlement:'Payout recorded', pay:'Record payout', open:'Accruals outstanding at period end',
  confirm:'Record full payout', ledger:'Financial register', prev:'Previous', next:'Next', page:'Page', details:'Calculation details', retry:'Retry',
  rule:'Revenue is the company income you book. The result deducts media spend, other costs and partner accruals. Recording a payout closes one accrual in full. Balances include earlier accruals. Each currency has its own total.',
  sourceRule:'Lead counts use the receipt date and exclude tests. Sales use the latest client outcome. Ad spend uses the reported project total for each UTC day, then source reports, then individual lead costs. Unallocated project totals stay on the project row.',
  working:'Saving…', invoice:'Enter a unique reference for this operation.', paidOn:'Paid on', selected:'Selected accrual', current:'As of', noSources:'Add a traffic source to this project to book media spend or partner accruals.',
  invalid:'Check the dates, amount and document reference.', conflict:'The document or payout already exists, or the source and date do not match. Refresh the register to check.',
  denied:'Your account cannot access company finance.', unavailable:'The request failed. Retry to check the register.', refresh:'Refresh', margin:'Margin', cpl:'Cost per lead', sourceNote:'CPL uses a source’s recorded ad spend and lead count. It is hidden when costs are incomplete, unallocated or recorded in multiple currencies.',
};
const ru:typeof en = {
  node:'Узел компании',general:'Весь узел',report:'Финансы по источникам',from:'С (UTC)',to:'По (UTC)',project:'Проект',source:'Источник трафика',all:'Все',period:'Применить период',
  loading:'Загрузка финансов…',received:'Учтённая выручка',media:'Расходы на рекламу',expense:'Прочие расходы',accrual:'Начисление партнёру',paid:'Выплачено',due:'К выплате',result:'Учтённый результат',
  group:'Эффективность источников',leads:'Лиды',valid:'Валидные',qualified:'Подтверждены',sales:'Продажи',currency:'Валюта',office:'Центральный офис',projectTotal:'Весь проект',noData:'По этим фильтрам записей нет.',
  noMoney:'За этот период финансовые суммы ещё не внесены.',post:'Новая проводка',kind:'Тип операции',amount:'Сумма',date:'Дата учёта (UTC)',ref:'Номер документа или платежа',
  save:'Провести запись',saved:'Запись проведена.',close:'Отмена',settlement:'Проведённая выплата',pay:'Учесть выплату',open:'Открытые начисления на конец периода',
  confirm:'Учесть полную выплату',ledger:'Финансовый журнал',prev:'Назад',next:'Далее',page:'Страница',details:'Как считается',retry:'Повторить',
  rule:'Выручка — внесённый доход компании. Из него вычитаются расходы на рекламу, прочие расходы и начисления партнёрам. Учёт выплаты полностью закрывает одно начисление. Остаток включает начисления прошлых периодов. Итоги показаны по каждой валюте.',
  sourceRule:'Лиды считаются по дате поступления, тесты исключены. Продажи считаются по последнему исходу клиента. Для расходов за день UTC используется общий расход проекта, затем отчёт источника, затем стоимость отдельных лидов. Общий расход проекта показан отдельной строкой.',
  working:'Сохранение…',invoice:'Укажите уникальный номер для этой операции.',paidOn:'Выплачено',selected:'Начисление',current:'На дату',noSources:'Добавьте источник в проект для учёта рекламы и начислений партнёрам.',
  invalid:'Проверьте даты, сумму и номер документа.',conflict:'Документ или выплата уже учтены, либо источник и дата не совпадают. Обновите журнал.',
  denied:'У вашего аккаунта нет доступа к финансам компании.',unavailable:'Запрос не выполнен. Повторите и проверьте журнал.',refresh:'Обновить',margin:'Маржа',cpl:'Стоимость лида',sourceNote:'Стоимость лида рассчитывается для источника при полных, распределённых расходах в одной валюте.',
};
const he:typeof en = {
  node:'יחידה ארגונית',general:'כל היחידה',report:'כספים לפי מקור',from:'מתאריך (UTC)',to:'עד תאריך (UTC)',project:'פרויקט',source:'מקור התנועה',all:'הכול',period:'החלת התקופה',
  loading:'טוען נתונים כספיים…',received:'הכנסה רשומה',media:'הוצאות פרסום',expense:'הוצאות נוספות',accrual:'התחייבות לשותף',paid:'שולם',due:'יתרה לתשלום',result:'תוצאה רשומה',
  group:'ביצועי מקורות',leads:'לידים',valid:'תקינים',qualified:'אושרו',sales:'מכירות',currency:'מטבע',office:'המשרד המרכזי',projectTotal:'כל הפרויקט',noData:'אין רשומות במסננים שנבחרו.',
  noMoney:'טרם נרשמו סכומים כספיים בתקופה זו.',post:'רישום תנועה',kind:'סוג רשומה',amount:'סכום',date:'תאריך רישום (UTC)',ref:'אסמכתת מסמך או תשלום',
  save:'שמירת הרשומה',saved:'הרשומה נשמרה.',close:'ביטול',settlement:'תשלום שנרשם',pay:'רישום תשלום',open:'התחייבויות פתוחות בסוף התקופה',
  confirm:'רישום תשלום מלא',ledger:'יומן כספי',prev:'הקודם',next:'הבא',page:'עמוד',details:'אופן החישוב',retry:'ניסיון חוזר',
  rule:'ההכנסה היא הכנסת החברה שנרשמה. הוצאות פרסום, הוצאות נוספות והתחייבויות לשותפים מופחתות מהתוצאה. רישום תשלום סוגר התחייבות אחת במלואה. היתרות כוללות תקופות קודמות. לכל מטבע מוצג סיכום נפרד.',
  sourceRule:'לידים נספרים לפי מועד הקבלה, למעט רשומות בדיקה. מכירות נספרות לפי התוצאה האחרונה של הלקוח. הוצאות הפרסום נקבעות לכל יום UTC לפי סך הפרויקט, לאחר מכן לפי דיווח המקור ולבסוף לפי עלות הלידים. סכום כללי מוצג בשורת הפרויקט.',
  working:'שומר…',invoice:'יש להזין אסמכתה ייחודית לפעולה זו.',paidOn:'שולם בתאריך',selected:'התחייבות שנבחרה',current:'נכון לתאריך',noSources:'יש להוסיף מקור תנועה לפרויקט כדי לרשום הוצאות פרסום או התחייבויות לשותפים.',
  invalid:'יש לבדוק את התאריכים, הסכום והאסמכתה.',conflict:'המסמך או התשלום כבר נרשמו, או שקיימת אי התאמה במקור או בתאריך. יש לרענן את היומן.',
  denied:'לחשבון זה אין גישה לכספי החברה.',unavailable:'הבקשה נכשלה. אפשר לנסות שוב ולבדוק ביומן.',refresh:'רענון',margin:'שיעור רווח',cpl:'עלות לליד',sourceNote:'עלות לליד מחושבת לפי הוצאה מלאה ששויכה למקור במטבע אחד.',
};
export const financeCopy = {uk:ukCopy(ru), en,ru,he};
