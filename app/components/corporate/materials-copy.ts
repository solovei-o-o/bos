import {ukCopy} from '../i18n/uk.ts'
import type { Locale } from '../i18n/core';

const en = {
  title:'Campaign materials', preset:'Start from US ad copy', blank:'Blank material', add:'Add material', edit:'Edit material', save:'Save material', close:'Close', refresh:'Refresh',
  filter:'Apply filters', source:'Source', allSources:'All sources', channel:'Channel', allChannels:'All channels', state:'Status',
  active:'Active', archived:'Archived', all:'All statuses', from:'Leads from (UTC)', to:'Through (UTC)', search:'Find by name or creative ID',
  name:'Material name', creative:'Creative ID', idHelp:'Map this exact value to the creative field in your lead integration. It stays linked to this source.',
  kind:'Format', image:'Image', video:'Video', copy:'Ad copy', landing:'Landing page', document:'Document',
  asset:'File or page URL (HTTPS)', adCopy:'Ad text', copyId:'Copy creative ID', copyText:'Copy ad text', copied:'Copied',
  copyManual:'Select and copy the text manually.', open:'Open asset', archive:'Archive', restore:'Restore', saved:'Saved', working:'Saving…',
  list:'Materials', loading:'Loading materials…', nothing:'No materials match these filters.', noSource:'No active source is available to add materials.',
  leads:'Leads', valid:'Valid', qualified:'Qualified', appointments:'Appointments', sales:'Sales', conversion:'Lead to sale',
  note:'Counts cover live leads received in the selected dates, matched by source and creative ID. Each lead counts once per stage through the end date.',
  conflict:'The source or record changed, or the creative ID is already used. Refresh before retrying.',
  invalid:'Check the dates and required fields. Text ads need copy. Other formats need an HTTPS link.',
  failed:'Could not complete the request. Try again.', denied:'Your account cannot access these materials.',
  previous:'Previous', next:'Next', page:'Page', details:'Material details', inactive:'Inactive', cancel:'Cancel', retry:'Retry',
};
const ru: typeof en = {
  title:'Материалы для заливов', preset:'Шаблон объявления для США', blank:'Пустой материал', add:'Добавить материал', edit:'Изменить материал', save:'Сохранить материал', close:'Закрыть', refresh:'Обновить',
  filter:'Применить фильтры', source:'Источник', allSources:'Все источники', channel:'Канал', allChannels:'Все каналы', state:'Статус',
  active:'Активные', archived:'В архиве', all:'Все статусы', from:'Лиды с (UTC)', to:'По (UTC)', search:'Название или ID креатива',
  name:'Название материала', creative:'ID креатива', idHelp:'Передавайте это значение в поле creative интеграции. ID закрепляется за выбранным источником.',
  kind:'Формат', image:'Изображение', video:'Видео', copy:'Текст объявления', landing:'Лендинг', document:'Документ',
  asset:'Ссылка на файл или страницу (HTTPS)', adCopy:'Текст объявления', copyId:'Скопировать ID креатива', copyText:'Скопировать текст', copied:'Скопировано',
  copyManual:'Выделите текст и скопируйте вручную.', open:'Открыть материал', archive:'В архив', restore:'Восстановить', saved:'Сохранено', working:'Сохранение…',
  list:'Материалы', loading:'Загрузка материалов…', nothing:'По этим фильтрам нет материалов.', noSource:'Для добавления материала нужен активный источник.',
  leads:'Лиды', valid:'Валидные', qualified:'Квалифицированы', appointments:'Встречи', sales:'Продажи', conversion:'Из лида в продажу',
  note:'Учтены реальные заявки за выбранный период с совпадающими источником и ID креатива. Лид считается один раз на каждом этапе до конца периода.',
  conflict:'Источник или материал изменился, либо ID креатива уже занят. Обновите список и повторите.',
  invalid:'Проверьте даты и обязательные поля. Для текстового объявления нужен текст, для остальных форматов — HTTPS-ссылка.',
  failed:'Не удалось выполнить запрос. Повторите попытку.', denied:'У вашего аккаунта нет доступа к этим материалам.',
  previous:'Назад', next:'Далее', page:'Страница', details:'Карточка материала', inactive:'Неактивен', cancel:'Отмена', retry:'Повторить',
};
const he: typeof en = {
  title:'חומרים לקמפיינים', preset:'התחלה מנוסח מודעה לשוק האמריקאי', blank:'חומר ריק', add:'הוספת חומר', edit:'עריכת חומר', save:'שמירת החומר', close:'סגירה', refresh:'רענון',
  filter:'החלת מסננים', source:'מקור', allSources:'כל המקורות', channel:'ערוץ', allChannels:'כל הערוצים', state:'סטטוס',
  active:'פעיל', archived:'בארכיון', all:'כל המצבים', from:'לידים מתאריך (UTC)', to:'עד תאריך (UTC)', search:'חיפוש לפי שם או מזהה קריאייטיב',
  name:'שם החומר', creative:'מזהה קריאייטיב', idHelp:'יש למפות ערך זה לשדה creative בחיבור הלידים. המזהה משויך למקור שנבחר.',
  kind:'פורמט', image:'תמונה', video:'סרטון', copy:'מודעת טקסט', landing:'דף נחיתה', document:'מסמך',
  asset:'קישור לקובץ או לעמוד (HTTPS)', adCopy:'טקסט המודעה', copyId:'העתקת מזהה', copyText:'העתקת הטקסט', copied:'הועתק',
  copyManual:'יש לסמן את הטקסט ולהעתיק אותו ידנית.', open:'פתיחת החומר', archive:'העברה לארכיון', restore:'שחזור', saved:'נשמר', working:'שומר…',
  list:'חומרים', loading:'טוען חומרים…', nothing:'אין חומרים התואמים למסננים.', noSource:'כדי להוסיף חומר נדרש מקור פעיל.',
  leads:'לידים', valid:'תקינים', qualified:'לידים שעברו אימות', appointments:'פגישות', sales:'מכירות', conversion:'המרה מליד למכירה',
  note:'הספירה כוללת לידים אמיתיים שהתקבלו בטווח התאריכים, לפי מקור ומזהה קריאייטיב. כל ליד נספר פעם אחת בכל שלב עד לתאריך הסיום.',
  conflict:'המקור או החומר השתנו, או שהמזהה כבר בשימוש. יש לרענן ולנסות שוב.',
  invalid:'יש לבדוק תאריכים ושדות חובה. למודעת טקסט נדרש תוכן, ולפורמטים אחרים נדרש קישור HTTPS.',
  failed:'הפעולה נכשלה. אפשר לנסות שוב.', denied:'לחשבון שלך אין גישה לחומרים אלה.',
  previous:'הקודם', next:'הבא', page:'עמוד', details:'פרטי החומר', inactive:'לא פעיל', cancel:'ביטול', retry:'ניסיון חוזר',
};
export const materialsCopy: Record<Locale, typeof en> = {uk:ukCopy(ru), en,ru,he};
