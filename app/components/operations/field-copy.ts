import {useI18n} from '../i18n'

const visitText:Record<string,{en:string;he:string}>={
 'Удалить черновик отчёта?':{en:'Discard the draft report?',he:'למחוק את טיוטת הדוח?'},
 'Отменить ввод':{en:'Discard draft',he:'מחיקת טיוטה'},
 'Кабинет партнёра':{en:'Partner workspace',he:'סביבת עבודה לשותף'},
 'Мои заявки':{en:'My requests',he:'הפניות שלי'},
 'Завершённые':{en:'Completed',he:'הושלמו'},
 'Заявка':{en:'Request',he:'פנייה'},
 'К списку заявок':{en:'Back to requests',he:'חזרה לפניות'},
 'К списку выездов':{en:'Back to field jobs',he:'חזרה לרשימת משימות השטח'},
 'Список заявок':{en:'Request list',he:'רשימת הפניות'},
 'Поиск по заявкам':{en:'Search requests',he:'חיפוש פניות'},
 'Имя клиента или адрес':{en:'Customer name or address',he:'שם הלקוח או כתובת'},
 'Новая заявка':{en:'New request',he:'פנייה חדשה'},
 'Взять в работу':{en:'Start work',he:'התחלת עבודה'},
 'Квалификация и заметки':{en:'Qualification and notes',he:'פרטי הכשרה והערות'},
 'Повторить загрузку заявки':{en:'Reload request',he:'טעינת הפנייה מחדש'},
 'Заявка недоступна':{en:'Request unavailable',he:'הפנייה אינה זמינה'},
 'Заявки не найдены':{en:'No matching requests',he:'לא נמצאו פניות מתאימות'},
 'Завершённых заявок пока нет':{en:'No completed requests yet',he:'אין עדיין פניות שהושלמו'},
 'Открытых заявок пока нет':{en:'No open requests yet',he:'אין עדיין פניות פתוחות'},
 'Здесь появятся заявки, которые вам отправит менеджер.':{en:'Requests sent by your manager will appear here.',he:'כאן יופיעו פניות שהמנהל ישלח אליכם.'},
 'Время выезда':{en:'Appointment window',he:'מועד הביקור'},
 'Адрес объекта':{en:'Site address',he:'כתובת האתר'},
 'Клиент':{en:'Customer',he:'לקוח'},
 'Заметки для исполнителя':{en:'Notes for the field worker',he:'הערות לעובד השטח'},
 'Менеджер уточняет заявку. Контакт откроется после подтверждения.':{en:'Contact details are unavailable. Check the order with your manager.',he:'פרטי הקשר אינם זמינים. יש לברר את פרטי ההזמנה עם מנהל המכירות.'},
 'Завершить и сохранить отчёт':{en:'Complete and save report',he:'סיום ושמירת הדוח'},
}
export function useFieldText(){
 const {locale,t}=useI18n()
 return (source:string,...values:Array<string|number>)=>locale!=='ru'&&locale!=='uk'&&visitText[source]?visitText[source][locale]:t(source,...values)
}
