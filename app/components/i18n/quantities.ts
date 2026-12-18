import {currentLocale,localeFormat,type Locale} from './core.ts'

const rules=new Map<Locale,Intl.PluralRules>()

/** Phrases paired with an integer count. Ratio captions refer to the
 * denominator. Ukrainian and Russian use a different case after "of". */
export function workQuantity(count:number,locale=currentLocale()){
  if(!rules.has(locale))rules.set(locale,new Intl.PluralRules(localeFormat(locale)))
  const form=rules.get(locale)!.select(count)
  const one=form==='one',few=form==='few'
  const n=count.toLocaleString(localeFormat(locale))
  switch(locale){
    case 'uk':{
      const task=one||few?'завдання':'завдань'
      return {
        week:task+' за тиждень',planned:task+' у плані',total:one?'завдання':'завдань',
        messages:(one||few?'повідомлення':'повідомлень')+' у чаті',
        next:`До наступного рівня ще ${n} ${task}`,
        completed:`У цьому напрямі вже виконано ${n} ${task}`,
      }
    }
    case 'ru':{
      const task=one?'задача':few?'задачи':'задач'
      return {
        week:task+' за неделю',planned:task+' в плане',total:one?'задачи':'задач',
        messages:(one?'сообщение':few?'сообщения':'сообщений')+' в чате',
        next:`До следующего уровня ещё ${n} ${task}`,
        completed:`В этом направлении уже ${one?'выполнена':'выполнено'} ${n} ${task}`,
      }
    }
    case 'en':{
      const task=one?'task':'tasks'
      return {
        week:task+' this week',planned:'planned '+task,total:task,
        messages:one?'chat message':'chat messages',
        next:`${n} ${task} to the next level`,
        completed:`${n} ${task} completed in this area`,
      }
    }
    case 'he':{
      const task=one?'משימה':'משימות'
      return {
        week:task+' השבוע',planned:task+' בתוכנית',total:task,
        messages:one?'הודעה בצ׳אט':'הודעות בצ׳אט',
        next:one?'עוד משימה אחת לרמה הבאה':`עוד ${n} משימות לרמה הבאה`,
        completed:one?'הושלמה משימה אחת בתחום הזה':`הושלמו ${n} משימות בתחום הזה`,
      }
    }
  }
}
