import {ukCopy} from '../i18n/uk.ts'
const en = {
 title:'Sales result',meeting:'Meeting',unknown:'Unknown',scheduled:'Scheduled',held:'Held',no_show:'No-show',cancelled:'Cancelled',
 feedback:'Customer feedback and meeting outcome',quote:'Quoted price, USD',estimateCost:'Estimated direct cost, USD',
 projected:'Estimated gross margin',collected:'Payment collected, USD',collectedHint:'Leave blank if unknown. Enter 0 if no money was collected.',
 actual:'Final amounts',finalPrice:'Final job price, USD',actualCost:'Actual direct cost, USD',finalMargin:'Final gross margin',
 incomplete:'Enter price and cost',save:'Save',saved:'Saved',reload:'Reload saved values',discard:'Replace your draft with the latest saved values?',
 conflict:'The record changed. Reload and review the latest values.',invalid:'Enter a positive amount or zero with up to two decimal places.',
 unavailable:'Could not load or save. Try again.',denied:'This record is no longer available.',updated:'Last updated',
 routing:'Assign incoming Zapier leads',routingHint:'Choose the sales manager who owns each project’s new leads.',
 unassigned:'Project queue',pending:'Awaiting first sign-in',disabled:'Previous manager is no longer eligible',empty:'No active projects.',
 noneEligible:'Give a sales manager access to this project only, then refresh.',refresh:'Refresh',
};
const ru:typeof en = {
 title:'Результат продажи',meeting:'Встреча',unknown:'Неизвестно',scheduled:'Назначена',held:'Состоялась',no_show:'Клиент не пришёл',cancelled:'Отменена',
 feedback:'Отзыв клиента и итог встречи',quote:'Предложенная цена, USD',estimateCost:'Прямые затраты по смете, USD',
 projected:'Ожидаемая валовая маржа',collected:'Получено от клиента, USD',collectedHint:'Оставьте пустым, если сумма неизвестна. Введите 0, если оплаты не было.',
 actual:'Итоговые суммы',finalPrice:'Итоговая цена работ, USD',actualCost:'Фактические прямые затраты, USD',finalMargin:'Итоговая валовая маржа',
 incomplete:'Укажите цену и затраты',save:'Сохранить',saved:'Сохранено',reload:'Загрузить сохранённые данные',discard:'Заменить ваш черновик последними сохранёнными данными?',
 conflict:'Карточка изменилась. Загрузите сохранённые данные и проверьте их.',invalid:'Введите сумму от нуля с точностью до двух знаков после запятой.',
 unavailable:'Не удалось получить или сохранить данные. Повторите попытку.',denied:'Эта запись больше недоступна.',updated:'Обновлено',
 routing:'Распределение лидов из Zapier',routingHint:'Выберите менеджера, который будет получать новые лиды каждого проекта.',
 unassigned:'Очередь проекта',pending:'Ожидает первого входа',disabled:'Предыдущий менеджер больше не подходит',empty:'Нет активных проектов.',
 noneEligible:'Дайте менеджеру по продажам доступ только к этому проекту, затем обновите список.',refresh:'Обновить',
};
const he:typeof en = {
 title:'תוצאת המכירה',meeting:'פגישה',unknown:'לא ידוע',scheduled:'נקבעה',held:'התקיימה',no_show:'הלקוח לא הגיע',cancelled:'בוטלה',
 feedback:'משוב הלקוח ותוצאת הפגישה',quote:'מחיר בהצעה, USD',estimateCost:'עלות ישירה משוערת, USD',projected:'מרווח גולמי צפוי',
 collected:'סכום שהתקבל, USD',collectedHint:'אם הסכום לא ידוע השאירו ריק. אם לא התקבל תשלום, הזינו 0.',
 actual:'סכומים סופיים',finalPrice:'מחיר עבודה סופי, USD',actualCost:'עלות ישירה בפועל, USD',finalMargin:'מרווח גולמי סופי',
 incomplete:'הזינו מחיר ועלות',save:'שמירה',saved:'נשמר',reload:'טעינת הנתונים השמורים',discard:'להחליף את הטיוטה בנתונים האחרונים שנשמרו?',
 conflict:'הרשומה השתנתה. טענו ובדקו את הנתונים האחרונים.',invalid:'יש להזין סכום לא שלילי עם עד שתי ספרות אחרי הנקודה.',
 unavailable:'הטעינה או השמירה נכשלה. נסו שוב.',denied:'הרשומה אינה זמינה עוד.',updated:'עודכן לאחרונה',
 routing:'שיוך לידים מ־Zapier',routingHint:'בחרו מי יקבל את הלידים החדשים בכל פרויקט.',unassigned:'תור הפרויקט',
 pending:'ממתין לכניסה ראשונה',disabled:'מנהל המכירות הקודם אינו זמין',empty:'אין פרויקטים פעילים.',
 noneEligible:'תנו למנהל מכירות גישה לפרויקט זה בלבד ורעננו את הרשימה.',refresh:'רענון',
};
export const salesText={uk:ukCopy(ru), en,he,ru};
