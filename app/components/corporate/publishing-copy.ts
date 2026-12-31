import {ukCopy} from '../i18n/uk.ts'
import type {Locale} from '../i18n/core';

const en={
  cover:'Cover image',noneCover:'Text only',garageCover:'Group A exterior',aduCover:'Backyard guesthouse',domainHelp:'Additional domains appear after an administrator connects and verifies them in hosting.',
  pages:'Project pages',newPage:'New page',edit:'Edit page',save:'Save draft',cancel:'Cancel',project:'Project',source:'Lead source',
  noForm:'No lead form',sourceHint:'Selecting a source adds a form and attributes each submission to that source.',
  title:'Page title',body:'Page content',locale:'Page language',slug:'Page address',slugHint:'Use lowercase letters, numbers and hyphens. This address is permanent.',
  draft:'Draft',live:'Published',changed:'Unpublished changes',publish:'Publish',update:'Publish changes',unpublish:'Unpublish',
  confirmOff:'Take this page offline?',leaving:'Discard the changes in this editor?',copy:'Copy link',copied:'Link copied',open:'Open page',
  originRequired:'Set the public domain to enable publishing.',pageUrl:'Public URL',leads:'Leads',noPages:'No pages yet.',noProjects:'No projects available.',refresh:'Refresh',
  loading:'Loading…',retry:'Try again',failed:'Could not load the data. Try again.',saveError:'Could not complete the action. Try again.',
  invalid:'Check the fields and try again.',conflict:'The page changed or its address is already in use. Refresh to see the latest version.',
  forbidden:'You do not have access to this area.',saved:'Draft saved',published:'Page published',offline:'Page taken offline',
  previous:'Previous',next:'Next',page:'Page',writePost:'Share a project update',post:'Post update',noPosts:'No project updates yet.',
  more:'Load more',like:'Like',comments:'Comments',reply:'Add a comment',sendReply:'Post comment',noReplies:'No comments yet.',
  feed:'Project feed',postSent:'Update posted',replySent:'Comment posted',manual:'Select and copy the page address.',busy:'Working…',person:'Team member',owner:'Owner'
};
export type PublishingCopy=typeof en;
const ru:PublishingCopy={
  cover:'Обложка',noneCover:'Только текст',garageCover:'Гаражные ворота',aduCover:'Гостевой дом',domainHelp:'Дополнительные домены появятся после подключения и проверки администратором в хостинге.',
  pages:'Страницы проектов',newPage:'Новая страница',edit:'Редактировать',save:'Сохранить черновик',cancel:'Отмена',project:'Проект',source:'Источник лидов',
  noForm:'Без формы заявки',sourceHint:'Выберите источник, чтобы добавить форму. Заявки со страницы будут привязаны к этому источнику.',
  title:'Название страницы',body:'Содержание страницы',locale:'Язык страницы',slug:'Адрес страницы',slugHint:'Строчные латинские буквы, цифры и дефисы. Адрес закрепляется при создании.',
  draft:'Черновик',live:'Опубликовано',changed:'Есть неопубликованные изменения',publish:'Опубликовать',update:'Опубликовать изменения',unpublish:'Снять с публикации',
  confirmOff:'Снять страницу с публикации?',leaving:'Выйти без сохранения изменений?',copy:'Скопировать ссылку',copied:'Ссылка скопирована',open:'Открыть страницу',
  originRequired:'Для публикации требуется настройка публичного домена.',pageUrl:'Публичный адрес',leads:'Лиды',noPages:'Страниц пока нет.',noProjects:'Нет доступных проектов.',refresh:'Обновить',
  loading:'Загрузка…',retry:'Повторить',failed:'Не удалось загрузить данные. Повторите попытку.',saveError:'Не удалось выполнить действие. Повторите попытку.',
  invalid:'Проверьте поля и повторите попытку.',conflict:'Страница изменилась или адрес уже занят. Обновите данные.',
  forbidden:'У вас нет доступа к этому разделу.',saved:'Черновик сохранён',published:'Страница опубликована',offline:'Страница снята с публикации',
  previous:'Назад',next:'Далее',page:'Страница',writePost:'Новости проекта',post:'Опубликовать запись',noPosts:'В проекте пока нет записей.',
  more:'Показать ещё',like:'Нравится',comments:'Комментарии',reply:'Оставить комментарий',sendReply:'Отправить комментарий',noReplies:'Комментариев пока нет.',
  feed:'Лента проекта',postSent:'Запись опубликована',replySent:'Комментарий добавлен',manual:'Выделите и скопируйте адрес страницы.',busy:'Сохранение…',person:'Участник команды',owner:'Владелец'
};
const he:PublishingCopy={
  cover:'תמונת שער',noneCover:'טקסט בלבד',garageCover:'דלת מוסך',aduCover:'יחידת דיור בחצר',domainHelp:'דומיינים נוספים יופיעו לאחר חיבור ואימות שלהם במערכת האחסון.',
  pages:'דפי הפרויקטים',newPage:'דף חדש',edit:'עריכת דף',save:'שמירת טיוטה',cancel:'ביטול',project:'פרויקט',source:'מקור לידים',
  noForm:'ללא טופס פנייה',sourceHint:'בחירת מקור מוסיפה טופס ומשייכת אליו את הפניות מהדף.',
  title:'כותרת הדף',body:'תוכן הדף',locale:'שפת הדף',slug:'כתובת הדף',slugHint:'אותיות אנגליות קטנות, ספרות ומקפים. הכתובת קבועה לאחר היצירה.',
  draft:'טיוטה',live:'פורסם',changed:'שינויים שטרם פורסמו',publish:'פרסום',update:'פרסום השינויים',unpublish:'הסרה מפרסום',
  confirmOff:'להסיר את הדף מהאתר?',leaving:'לצאת בלי לשמור את השינויים?',copy:'העתקת קישור',copied:'הקישור הועתק',open:'פתיחת הדף',
  originRequired:'פרסום דורש הגדרה של הדומיין הציבורי.',pageUrl:'כתובת ציבורית',leads:'לידים',noPages:'עדיין אין דפים.',noProjects:'אין פרויקטים זמינים.',refresh:'רענון',
  loading:'בטעינה…',retry:'ניסיון נוסף',failed:'טעינת הנתונים נכשלה. אפשר לנסות שוב.',saveError:'הפעולה נכשלה. אפשר לנסות שוב.',
  invalid:'יש לבדוק את השדות ולנסות שוב.',conflict:'הדף השתנה או שהכתובת כבר בשימוש. יש לרענן לקבלת הגרסה העדכנית.',
  forbidden:'אין הרשאת גישה לאזור זה.',saved:'הטיוטה נשמרה',published:'הדף פורסם',offline:'הדף הוסר מפרסום',
  previous:'הקודם',next:'הבא',page:'עמוד',writePost:'עדכון לצוות הפרויקט',post:'פרסום עדכון',noPosts:'עדיין אין עדכונים בפרויקט.',
  more:'טעינת עוד',like:'אהבתי',comments:'תגובות',reply:'הוספת תגובה',sendReply:'פרסום תגובה',noReplies:'עדיין אין תגובות.',
  feed:'עדכוני הפרויקט',postSent:'העדכון פורסם',replySent:'התגובה פורסמה',manual:'יש לבחור את הכתובת ולהעתיק אותה.',busy:'בתהליך…',person:'חבר צוות',owner:'בעלים'
};
export const publishingCopy:Record<Locale,PublishingCopy>={uk:ukCopy(ru), en,ru,he};
