import {ukCopy} from '../i18n/uk.ts'
const en = {
  allDates:'All dates',dayFilter:'Show payments for',calendar:'Payment calendar', upcoming:'Next 35 days', month:'Month', new:'Plan a payment', book:'Enter a transaction',
  planned:'Scheduled',recorded:'Recorded',cancelled:'Cancelled',noRows:'No payments scheduled for this period.',
  title:'Payment or recipient',node:'Team or project',category:'Category',payroll:'Payroll',media:'Advertising',other:'Other expense',
  from:'Due from',to:'Due by',note:'Notes and assumptions',save:'Save plan',edit:'Edit',cancel:'Cancel plan',restore:'Restore',
  record:'Record payment',void:'Correct a booking',reason:'Reason',voidNote:'This removes the erroneous booking from totals and returns this payment to the plan. The original transaction remains in the register.',
  close:'Close',amount:'Amount',currency:'Currency',ref:'Document or transfer reference',day:'Date actually paid',source:'Traffic source',project:'CRM project',
  working:'Saving…',wait:'Loading calendar…',done:'Saved.',invalid:'Check the dates, amount and required fields.',
  conflict:'The payment changed or the reference was already used. Refresh to see the latest record.',error:'Unable to load or save this payment.',
  prev:'Previous',next:'Next',page:'Page',more:'Payment details',recordedDate:'Recorded on',voided:'Corrected',refresh:'Refresh',
  history:'Period',allocation:'Select a source attached to this project.',confirmVoid:'Correct and reopen',confirmCancel:'Confirm cancellation',
};
type Word = keyof typeof en;
const ru: Record<Word,string> = {
  allDates:'Все даты',dayFilter:'Показать оплаты на',calendar:'Календарь оплат',upcoming:'Ближайшие 35 дней',month:'Месяц',new:'Запланировать оплату',book:'Внести транзакцию',
  planned:'Запланировано',recorded:'Внесено в учёт',cancelled:'Отменено',noRows:'В этом периоде нет запланированных оплат.',
  title:'Назначение или получатель',node:'Направление или проект',category:'Категория',payroll:'Зарплата',media:'Трафик',other:'Другой расход',
  from:'С какой даты',to:'До какой даты',note:'Примечание и допущения',save:'Сохранить план',edit:'Изменить',cancel:'Отменить план',restore:'Восстановить',
  record:'Внести оплату',void:'Исправить проводку',reason:'Причина',voidNote:'Ошибочная проводка уйдёт из итогов, оплата вернётся в план. Исходная транзакция останется в реестре.',
  close:'Закрыть',amount:'Сумма',currency:'Валюта',ref:'Номер документа или перевода',day:'Фактическая дата оплаты',source:'Источник трафика',project:'Проект CRM',
  working:'Сохранение…',wait:'Загрузка календаря…',done:'Сохранено.',invalid:'Проверьте даты, сумму и обязательные поля.',conflict:'Запись уже изменили или номер документа использован. Обновите календарь.',error:'Не удалось загрузить или сохранить оплату.',
  prev:'Назад',next:'Далее',page:'Страница',more:'Детали оплаты',recordedDate:'Внесено',voided:'Исправлено',refresh:'Обновить',
  history:'Период',allocation:'Выберите источник этого проекта.',confirmVoid:'Исправить и вернуть в план',confirmCancel:'Подтвердить отмену',
};
const he: Record<Word,string> = {
  allDates:'כל התאריכים',dayFilter:'הצגת תשלומים בתאריך',calendar:'לוח תשלומים',upcoming:'35 הימים הקרובים',month:'חודש',new:'תכנון תשלום',book:'רישום תנועה',
  planned:'מתוכנן',recorded:'נרשם',cancelled:'בוטל',noRows:'אין תשלומים מתוכננים בתקופה זו.',
  title:'מטרת התשלום או המוטב',node:'תחום או פרויקט',category:'קטגוריה',payroll:'שכר',media:'פרסום',other:'הוצאה אחרת',
  from:'מתאריך',to:'עד תאריך',note:'הערות והנחות',save:'שמירת התכנון',edit:'עריכה',cancel:'ביטול תכנון',restore:'שחזור',
  record:'רישום תשלום',void:'תיקון רישום',reason:'סיבה',voidNote:'הרישום השגוי יוסר מהסכומים והתשלום יחזור לתכנון. התנועה המקורית תישמר ביומן.',
  close:'סגירה',amount:'סכום',currency:'מטבע',ref:'אסמכתת מסמך או העברה',day:'תאריך התשלום בפועל',source:'מקור תנועה',project:'פרויקט CRM',
  working:'שומר…',wait:'טוען את הלוח…',done:'נשמר.',invalid:'בדקו את התאריכים, הסכום והשדות הנדרשים.',
  conflict:'הרישום השתנה או שהאסמכתה כבר קיימת. רעננו את הלוח.',error:'טעינת התשלום או שמירתו נכשלה.',
  prev:'הקודם',next:'הבא',page:'עמוד',more:'פרטי התשלום',recordedDate:'נרשם בתאריך',voided:'תוקן',refresh:'רענון',
  history:'תקופה',allocation:'בחרו מקור המשויך לפרויקט.',confirmVoid:'תיקון והחזרה לתכנון',confirmCancel:'אישור ביטול',
};
export const paymentCopy = {uk:ukCopy(ru), en,ru,he};
