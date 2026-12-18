type AttemptLanguage='en'|'ru'|'he'
type BudgetReason='voicemail'|'day'|'fortnight'
type BlockedBudget={
  reason:BudgetReason
  attemptsToday:number
  attempts14:number
  dayLimit:number
  fortnightLimit:number
}

export function attemptLanguage(header:string|null):AttemptLanguage {
  const chosen=header?.trim().split(/[;,_-]/,1)[0].toLowerCase()
  return chosen==='ru'||chosen==='he'?chosen:'en'
}

// Round up the inclusive boundary. No promise of a free line at this time.
export function reviewMessage(at:number|undefined,language:AttemptLanguage){
  if(!at||!Number.isFinite(at))return ''
  const date=Math.ceil(at/60000)*60000
  const show=(timeZone:string)=>new Intl.DateTimeFormat(language,{timeZone,month:'short',day:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date)
  const when=show('America/Los_Angeles')+' LA · '+show('Europe/Kyiv')+' Kyiv'
  return language==='ru'?'Повторная проверка с '+when+'.':language==='he'?'בדיקה חוזרת החל מ־'+when+'.':'Check again from '+when+'.'
}

// The remaining count on the dialer is for a line, while these limits follow a
// destination. Do not promise that a daily reset also releases a rolling hold.
export function budgetMessage(row:BlockedBudget,zone:string,language:AttemptLanguage,at?:number){
  const text=(en:string,ru:string,he:string)=>({en,ru,he})[language]
  const today=row.attemptsToday+'/'+row.dayLimit
  const fortnight=row.attempts14+'/'+row.fortnightLimit
  const local=zone==='America/Los_Angeles'?'LA':zone
  switch (row.reason) {
    case 'day':return text(
      `Daily limit for this customer reached (${today} attempts). The daily count resets at midnight (${local}). Other limits still apply.`,
      `Достигнут лимит попыток по этому клиенту за день (${today}). Счётчик дня обновится в полночь (${local}). Остальные ограничения сохраняются.`,
      `הגעתם למכסת הניסיונות היומית ללקוח הזה (${today}). המונה היומי מתאפס בחצות (${local}). המגבלות האחרות עדיין חלות.`,
    )
    case 'fortnight':return at?text(
      `This customer has reached the 14-day limit (${fortnight} attempts). `,
      `Достигнут лимит попыток по этому клиенту за 14 дней (${fortnight}). `,
      `הגעתם למכסת הניסיונות ללקוח הזה ל־14 ימים (${fortnight}). `
    )+reviewMessage(at,language):text(
      `This customer has reached the 14-day limit (${fortnight} attempts). Wait for an earlier attempt to leave the 14-day window.`,
      `Достигнут лимит попыток по этому клиенту за 14 дней (${fortnight}). Подождите, пока предыдущие попытки выйдут за пределы 14 дней.`,
      `הגעתם למכסת הניסיונות ללקוח הזה ל־14 ימים (${fortnight}). יש להמתין עד שניסיונות קודמים יצאו מחלון הזמן.`,
    )
    case 'voicemail':return text(
      'Calls to this customer are paused. Voicemail was marked on two different days in the past 14 days.',
      'Звонки этому клиенту приостановлены. За последние 14 дней автоответчик отмечен в два разных дня.',
      'השיחות ללקוח הזה הושהו. סומן תא קולי בשני ימים שונים ב־14 הימים האחרונים.',
    )
  }
}
