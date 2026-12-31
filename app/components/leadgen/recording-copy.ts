import {registerLanguages} from '../i18n/uk.ts'
import {ukCopy} from '../i18n/uk.ts'
import type { Locale } from '../i18n/core'

export type ProviderCall = {
  id: string
  startedAt: string
  projectId: string
  projectName: string
  extension: string
  operatorName: string | null
  phone: string
  leadId: string | null
  leadName: string | null
  disposition: string
  durationSeconds: number
  talkSeconds: number
  audioUrl: string | null
  canDownload?: boolean
}

export type RecordingPage = { calls: ProviderCall[]; page: number; hasMore: boolean; available?: boolean; partial?: boolean }

const en = {
  notLinked:'No recording source is linked to a usable phone number for this lead.',
  nothingReady:'No playable recording is listed for this lead yet.',
  nextAudio:'There is no audio on this page. Check the next page.',
  moreAudio:'No audio on this page. Try the previous page.',
  checkAccess:'Check buyer access', buyer:'Buyer', selectBuyer:'Select a buyer',
  noBuyers:'No active buyers are available to check.',
  checkFailed:'Could not check current access. Refresh the list.',
  accessHint:'This checks access to the lead. Use Listen to verify a recording.',
  access:{
    test:'Test leads are excluded from buyer reports.',desk:'This desk is outside the buyer’s access.',
    source:'The buyer has no matching source or channel for this lead.',
    personal:'Lead visible in the personal cabinet.',meta:'Lead visible in Meta Ads.',
    google:'Lead visible in Google Ads.',chatgpt:'Lead visible in ChatGPT Ads.',tiktok:'Lead visible in TikTok Ads.'
  },
  partial: 'VoiceMOM recordings are temporarily unavailable.',
  open: 'Listen to calls', heading: 'Call recordings', listen: 'Listen', download: 'Download', close: 'Close', loading: 'Loading…', retry: 'Retry',
  denied: 'Access to this recording has changed.', missing: 'Recording unavailable.', failed: 'Could not play this recording.',
  expired: 'Refresh the list to play this recording.', refresh: 'Refresh', listFailed: 'Could not load call history.',
  empty: 'No calls found for this lead.', line: 'Line', previous: 'Previous', next: 'Next', pages: 'Call history pages',
  answered: 'Answered', missed: 'No answer', busy: 'Busy', failedCall: 'Failed', cancelled: 'Cancelled', other: 'Unknown',
}
const ru: typeof en = {
  notLinked:'Для этого лида нет доступной связки номера и источника записей.',
  nothingReady:'По этому лиду пока нет записей, доступных для прослушивания.',
  nextAudio:'На этой странице нет аудио. Проверьте следующую страницу.',
  moreAudio:'Здесь нет аудио. Проверьте предыдущую страницу.',
  checkAccess:'Проверить доступ баера', buyer:'Баер', selectBuyer:'Выбрать баера',
  noBuyers:'Нет активных баеров для проверки.',checkFailed:'Не удалось сверить доступ. Обновите список.',
  accessHint:'Проверка показывает, видит ли баер лид. Для проверки аудио нажмите «Прослушать».',
  access:{
    test:'Тестовые заявки исключены из отчётов баера.',desk:'У баера нет доступа к этому деску.',
    source:'Для этой заявки у баера нет подходящего источника или канала.',
    personal:'Лид виден в личном кабинете.',meta:'Лид виден в Meta Ads.',
    google:'Лид виден в Google Ads.',chatgpt:'Лид виден в ChatGPT Ads.',tiktok:'Лид виден в TikTok Ads.'
  },
  partial: 'Записи VoiceMOM временно недоступны.',
  open: 'Прослушать звонки', heading: 'Записи звонков', listen: 'Прослушать', download: 'Скачать', close: 'Закрыть', loading: 'Загрузка…', retry: 'Повторить',
  denied: 'Доступ к записи изменился.', missing: 'Запись недоступна.', failed: 'Не удалось воспроизвести запись.',
  expired: 'Обновите список для прослушивания записи.', refresh: 'Обновить', listFailed: 'Не удалось загрузить историю звонков.',
  empty: 'По этому лиду звонков пока нет.', line: 'Линия', previous: 'Назад', next: 'Далее', pages: 'Страницы истории звонков',
  answered: 'Ответили', missed: 'Нет ответа', busy: 'Занято', failedCall: 'Сбой', cancelled: 'Отменён', other: 'Неизвестно',
}
const he: typeof en = {
  notLinked:'לליד הזה אין חיבור זמין בין מספר טלפון תקין למקור הקלטות.',
  nothingReady:'עדיין אין הקלטות זמינות להאזנה עבור הליד.',
  nextAudio:'אין שמע בעמוד זה. בדקו את העמוד הבא.',
  moreAudio:'אין שמע בעמוד זה. חזרו לעמוד הקודם.',
  checkAccess:'בדיקת גישה לקניין', buyer:'קניין', selectBuyer:'בחירת קניין',
  noBuyers:'אין קניינים פעילים לבדיקה.',checkFailed:'לא ניתן לבדוק גישה. רעננו את הרשימה.',
  accessHint:'הבדיקה מציגה גישה לליד. לבדיקת ההקלטה לחצו על האזנה.',
  access:{
    test:'לידים לבדיקה לא מופיעים בדוחות קניינים.',desk:'לקניין אין גישה לדסק הזה.',
    source:'אין לקניין מקור או ערוץ תואם לליד הזה.',
    personal:'הליד מופיע באזור האישי.',meta:'הליד מופיע ב־Meta Ads.',
    google:'הליד מופיע ב־Google Ads.',chatgpt:'הליד מופיע ב־ChatGPT Ads.',tiktok:'הליד מופיע ב־TikTok Ads.'
  },
  partial: 'הקלטות VoiceMOM אינן זמינות זמנית.',
  open: 'האזנה לשיחות', heading: 'הקלטות שיחות', listen: 'האזנה', download: 'הורדה', close: 'סגירה', loading: 'בטעינה…', retry: 'ניסיון נוסף',
  denied: 'הגישה להקלטה השתנתה.', missing: 'ההקלטה אינה זמינה.', failed: 'לא ניתן להשמיע את ההקלטה.',
  expired: 'יש לרענן את הרשימה כדי להשמיע את ההקלטה.', refresh: 'רענון', listFailed: 'טעינת היסטוריית השיחות נכשלה.',
  empty: 'לא נמצאו שיחות לליד הזה.', line: 'שלוחה', previous: 'הקודם', next: 'הבא', pages: 'דפי היסטוריית שיחות',
  answered: 'נענתה', missed: 'אין מענה', busy: 'תפוס', failedCall: 'נכשלה', cancelled: 'בוטלה', other: 'לא ידוע',
}
export const recordingCopy = {uk:ukCopy(ru),  en, ru, he }

export function callDisposition(value: string, locale: Locale) {
  const labels = recordingCopy[locale]
  switch (value.trim().toUpperCase().replaceAll('_', ' ')) {
    case 'ANSWERED': return labels.answered
    case 'NO ANSWER': return labels.missed
    case 'BUSY': return labels.busy
    case 'FAILED': return labels.failedCall
    case 'CANCEL':
    case 'CANCELLED': return labels.cancelled
    default: return value || labels.other
  }
}
export function talkDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}

export const callWords = registerLanguages({
  en: { calls:'Calls', desk:'Desk', allDesks:'All desks', line:'Phone line', allLines:'All lines', from:'From (UTC)', to:'Through (UTC)', apply:'Apply filters', started:'Started', contact:'Contact', outcome:'Outcome', talk:'Talk time', recording:'Recording', unavailable:'Unavailable', empty:'No calls match these filters.', emptyPage:'No matching calls on this page.', failed:'Call history could not be loaded. Try again.', pages:'Call pages' },
  ru: { calls:'Звонки', desk:'Деск', allDesks:'Все дески', line:'Линия', allLines:'Все линии', from:'С (UTC)', to:'По (UTC)', apply:'Применить фильтры', started:'Начало', contact:'Контакт', outcome:'Результат', talk:'Время разговора', recording:'Запись', unavailable:'Недоступна', empty:'По этим фильтрам звонков нет.', emptyPage:'На этой странице подходящих звонков нет.', failed:'Не удалось загрузить историю звонков. Повторите попытку.', pages:'Страницы звонков' },
  he: { calls:'שיחות', desk:'דסק', allDesks:'כל הדסקים', line:'קו טלפון', allLines:'כל הקווים', from:'מתאריך (UTC)', to:'עד תאריך (UTC)', apply:'החלת מסננים', started:'התחלה', contact:'איש קשר', outcome:'תוצאה', talk:'זמן שיחה', recording:'הקלטה', unavailable:'לא זמינה', empty:'אין שיחות התואמות למסננים.', emptyPage:'בעמוד הזה אין שיחות התואמות למסננים.', failed:'לא ניתן לטעון את היסטוריית השיחות. אפשר לנסות שוב.', pages:'עמודי שיחות' },
})

export function initialCallFilters() {
  const end = new Date()
  const start = new Date(end)
  start.setUTCDate(start.getUTCDate() - 29)
  return { projectId:'', extension:'', from:start.toISOString().slice(0,10), to:end.toISOString().slice(0,10) }
}
