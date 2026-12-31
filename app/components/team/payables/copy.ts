import type {Account,DocKind,Event,Issue,Monthly,Phase} from '../../../lib/payables'
import {say as s} from '../portrait/copy'
export const queueName=()=>s('До оплати','К оплате','Payables','לתשלום')
export const title=()=>s('Документи й звірка','Документы и сверка','Documents & matching','מסמכים והתאמה')
export const book=()=>s('Реєстр за місяць','Реестр за месяц','Monthly register','רישום חודשי')
export const reason=()=>s('Причина','Причина','Reason','סיבה')
export const supplier=()=>s('Постачальник','Поставщик','Supplier','ספק')
export const account=()=>s('Реквізити отримувача','Реквизиты получателя','Payment destination','פרטי מקבל התשלום')
export const issued=()=>s('Дата рахунку','Дата счёта','Invoice date','תאריך חשבונית')
export const received=()=>s('Дата отримання','Дата получения','Date received','תאריך קבלה')
export const purchase=()=>s('Замовлення або договір','Заказ или договор','Purchase order or contract','הזמנה או חוזה')
export const receipt=()=>s('Номер акта або накладної','Номер акта или накладной','Delivery or acceptance reference','מספר תעודת משלוח')
export const center=()=>s('Центр витрат','Центр затрат','Cost center','מרכז עלות')
export const amount=()=>s('Сума','Сумма','Amount','סכום')
export const day=()=>s('Дата запису','Дата записи','Posting date','תאריך רישום')
export const paid=()=>s('Дата оплати','Дата оплаты','Payment date','תאריך תשלום')
export const refNo=()=>s('Номер рахунку','Номер счёта','Invoice number','מספר חשבונית')
export const reference=()=>s('Номер операції у виписці','Номер операции в выписке','Statement transaction ID','אסמכתה בדף הבנק')
export const stageNames=():Record<Phase,string>=>({
  missing:s('Потрібні документи','Нужны документы','Awaiting documents','ממתין למסמכים'),
  hold:s('Уточнення','Уточнение','Needs clarification','נדרשת הבהרה'),
  review:s('Перевірка рахунку','Проверка счёта','Invoice review','בדיקת חשבונית'),
  approved:s('Очікує оплати','Ожидает оплаты','Awaiting payment','ממתין לתשלום'),
  verify:s('Звірка оплати','Сверка оплаты','Payment review','בדיקת תשלום'),
  settled:s('Звірено','Сверено','Reconciled','הותאם')
})
export const files=():Record<DocKind,string>=>({
  invoice:s('Рахунок','Счёт','Invoice','חשבונית'),
  receipt:s('Акт або накладна','Акт или накладная','Proof of receipt','תעודת משלוח'),
  payment:s('Виписка банку','Выписка банка','Bank statement','דף חשבון'),
  order:s('Замовлення','Заказ','Purchase order','הזמנה'),
  other:s('Додатковий документ','Дополнительный документ','Supporting document','מסמך נוסף')
})
export const issues=():Record<Issue,string>=>({
  amount:s('Сума рахунку відрізняється від запиту','Сумма счёта отличается от запроса','Invoice total differs from request','סכום החשבונית שונה מהבקשה'),
  receipt:s('Вартість отриманого не збігається','Стоимость полученного не совпадает','Received value does not match','ערך הקבלה אינו תואם'),
  currency:s('Інша валюта','Другая валюта','Currency mismatch','מטבע שונה'),
  beneficiary:s('Перевірте адресу отримувача TRON','Проверьте адрес получателя TRON','Check external TRON recipient','בדיקת כתובת נמען חיצונית ברשת TRON'),
  invoiceFile:s('Немає рахунку','Нет счёта','Missing invoice','חסרה חשבונית'),
  receiptFile:s('Немає підтвердження отримання','Нет подтверждения получения','Missing receipt','חסר אישור קבלה'),
  sharedInvoice:s('Такий файл уже в іншому запиті','Такой файл уже в другом запросе','Same invoice file on another request','אותו מסמך בבקשה אחרת')
})
export const events=():Record<Event,string>=>({
  submit:s('Документи подано','Документы поданы','Submitted documents','המסמכים הוגשו'),
  clarify:s('Потрібне уточнення','Нужно уточнение','Requested clarification','התבקשה הבהרה'),
  accept:s('Рахунок перевірено','Счёт проверен','Verified invoice','החשבונית נבדקה'),
  attach:s('Оплату передано на звірку','Платёж передан на сверку','Submitted payment evidence','הוגשה אסמכתה לתשלום'),
  confirm:s('Оплату звірено','Оплата сверена','Reconciled payment','התשלום הותאם'),
  return:s('Оплату повернуто на перевірку','Оплата возвращена на проверку','Returned payment for review','התשלום הוחזר לבדיקה'),
  reverse:s('Звірку сторновано','Сверка сторнирована','Reversed payment entry','בוטל רישום התשלום'),
  cancel:s('Зобов’язання сторновано','Обязательство сторнировано','Reversed payable','בוטלה התחייבות')
})
export const accounts=():Record<Account,string>=>({
  payable:s('До сплати','К уплате','Payable','התחייבות'),
  bank:s('Банк','Банк','Bank','בנק'),
  wallet:s('Гаманець','Кошелёк','Wallet','ארנק'),
  media:s('Реклама','Реклама','Advertising','פרסום'),
  expense:s('Витрати','Расходы','Expenses','הוצאות')
})
export const states=():Record<Monthly['state'],string>=>({
  open:s('Відкрито','Открыт','Open','פתוח'),
  checking:s('Перевірка закриття','Проверка закрытия','Checking close','בדיקת סגירה'),
  closed:s('Закрито','Закрыт','Closed','סגור'),
  reopening:s('Перевірка відкриття','Проверка открытия','Checking reopening','בדיקת פתיחה')
})
export const moves=()=>({
  lock:s('Подати на закриття','Подать на закрытие','Request close','בקשת סגירה'),
  endorse:s('Підтвердити зміну','Подтвердить изменение','Confirm change','אישור שינוי'),
  reopen:s('Запросити відкриття','Запросить открытие','Request reopening','בקשת פתיחה מחדש'),
  decline:s('Відхилити зміну','Отклонить изменение','Decline change','דחיית שינוי')
})
export const documentId=(id:string)=>'#'+id.slice(0,8).toUpperCase()
export const exact=(v:string,currency:string)=>{
  const n=currency==='USDT'?6:2,s=v.replace(/^-/u,'').padStart(n+1,'0')
  return (v.startsWith('-')?'-':'')+s.slice(0,-n)+'.'+s.slice(-n)
}
