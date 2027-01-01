import type {Query} from '../../../../lib/discovery.ts'

// These are first-person totals, never the activity log or somebody else's
// results. Unsupported periods and mixed requests stay editable in the thread.
const completed=new Set(('done completed finished closed completions '+
  'виконав виконала виконано виконані виконаних завершив завершила завершено завершені завершених закрив закрила закритих закриті '+
  'выполнил выполнила выполнено выполненные выполненных завершил завершила завершено завершенные завершенных закрыл закрыла закрытых закрытые сделал сделала '+
  'השלמתי שסיימתי שהשלמתי סיימתי').split(' '))
const credit=new Set(('earned earn усього всього нараховано балів бали очок зароблено заробив заробила отримав отримала набрав набрала '+
  'всего баллов баллы очков заработано заработал заработала начислено набрал набрала הרווחתי צברתי נקודות').split(' '))
const context=new Set(('wins self i task dashboard context much total all across over overall ever altogether today yesterday week day last 7 '+
  'сім семь seven тижня тиждень дні дней день сьогодні вчора за עכשיו כמה תוצאות התוצאות האחרון בשבעת בימים ב ה ימים הימים').split(' '))
export function winWindow(q:Query,follow=false):number|undefined{
  const term=' '+q.input+' '
  const xp=/(?:^| )(?:xp|хр|досвід|опыт|балів|бали|очок|баллы|баллов|очков|נקודות)(?: |$)/u.test(term)
  const mine=q.has('self','i','השלמתי','שהשלמתי','סיימתי','הרווחתי','צברתי')
  const personal=q.has('wins')||mine&&/ (?:results?|результат[иы]?|תוצאות|התוצאות) /u.test(term)
  const did=/ did i (?:finish|complete|close) /u.test(term)
  const closed=did||q.terms.some(t=>completed.has(t))&&(mine||q.has('task')||/ (?:скільки|сколько) /u.test(term))
  const work=mine&&/ (?:зробив|зробила|сделал|сделала|did i do) /u.test(term)&&
    (q.has('task')||/ (?:весь час|увесь час) /u.test(term)||/ (?:скільки|сколько|how many) /u.test(term))
  const all=/ (?:весь час|увесь час|все время|all time|כל הזמן) /u.test(term)
  const sevenDays=q.has('7','сім','семь','seven')&&q.has('day','дней','ימים','הימים')
  const seven=sevenDays||/ (?:past week|בשבוע האחרון|за тиждень|за неделю) /u.test(term)
  if(q.has('7','day','week','last','дней')&&!seven)return
  const window=[q.has('today'),q.has('yesterday'),seven,all]
  if(window.filter(Boolean).length>1)return
  if(!personal&&!closed&&!xp&&!work&&!(follow&&window.includes(true)))return
  for(const t of q.terms){
    if(context.has(t)||completed.has(t)||credit.has(t))continue
    if(t==='progress'&&xp||t==='activity'&&work||t==='past'&&seven)continue
    if(did&&['finish','complete','close'].includes(t))continue
    if(all&&['hour','весь','увесь','время','time','הזמן'].includes(t))continue
    return
  }
  return window.includes(true)?window.indexOf(true):3
}
