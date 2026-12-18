// Only an explicit prefix opens the private owner queue. A matching phrase
// inside a message for another person must never redirect that conversation.
const delegate=/^(?:\/(?:delegate|доручити|поручить|האצל)|(?:доручи|передай доручення|делегуй)\s+(?:асистенту|помічнику|Astra|CORE|у чергу)|(?:поручи|делегируй)\s+(?:ассистенту|помощнику|Astra|CORE|в очередь)|(?:delegate to (?:the )?(?:assistant|Astra|CORE)|add to (?:my |the )?assistant queue)|(?:העבר|העבירי|שלח|שלחי)\s+(?:לעוזר|לתור העוזר|ל־?Astra|ל־?CORE))(?=$|[\s,:–—-])[\s,:–—-]*/iu
export function ownerRequestText(input:string):string|undefined{
  const text=input.trim(),match=delegate.exec(text)
  if(match)return text.slice(match[0].length)
}
export const requestsHref='/owner?tab=dot&focus=queue'
export const requestLabels={
  queued:'Очікує виконання',claimed:'У роботі асистента',completed:'Завершено',
  failed:'Не вдалося виконати',cancelled:'Відкликано',
} as const
export type OwnerInstruction={
  id:string;title:string;status:keyof typeof requestLabels;prompt?:string;automatic:boolean;
  createdAt:string;updatedAt:string;result:string|null;failureReason:string|null
}
export type OwnerSettings={
  configured:boolean;enabled:boolean;name:string;instructions:string;language:'uk'|'ru'|'en'|'he';revision:number
}
export const manualQueueHint='Це приватна черга власника. Для виконання потрібно окремо запустити обробку через підключений сервіс.'
export const pausedQueue='Черга на паузі. Увімкніть її в налаштуваннях асистента.'
