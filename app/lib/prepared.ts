import {kyivDay,dayOffset,units,type Currency} from './team.ts'
import {words,type Language} from './journey.ts'

// Parse only an explicit create command. A request to build a lead form, for
// example, belongs in the funnel studio, not in the CRM's lead editor.
const action=/^(?:створи|заплануй|признач|додай|відкрий форму|підготуй|напиши|создай|добавь|запланируй|назначь|подготовь|напиши|create|add|schedule|draft|write|зроби|צור|כתוב|הוסף|קבע|תזמן)\s+(?:(?:мені|мне|нов[уаыеийю]+|a|an|new|the|please|לי)\s+)*/iu
const forms={
  plan:/^(?:завдання|задач[ауіы]|task|משימה)/iu,
  calendar:/^(?:зустріч|встреч[ау]|міт(?:инг)?|созвон|meet(?:ing)?|פגישה)/iu,
  finance:/^(?:запит(?: на витрати)?|витрат[иу]|запрос(?: на расходы)?|расход[ы]?|expense(?: request)?|payment request|הוצאה|בקשה)/iu,
  mail:/^(?:листа?|письмо|(?:e-?)?mail|מייל)/iu,
  campaigns:/^(?:кампан[іи][юя]|campaign|קמפיין)/iu,
  leads:/^(?:заявк[ау]|lead(?!\s+form)|л[иі]д[а]?|ליד)/iu,
}
export type FormId=keyof typeof forms
function request(text:string){
  const message=text.trim()
  if(message.length>900||!action.test(message))return
  const phrase=message.replace(action,'')
  for(const [id,matcher] of Object.entries(forms)){
    const name=phrase.match(matcher)?.[0]
    if(name&&!/^[\p{L}\d]/u.test(phrase.slice(name.length)))return {id:id as FormId,rest:clean(phrase.slice(name.length))}
  }
}
export const createRequest=(text:string)=>request(text)?.id
// Only a translated command name crosses the assistant gateway. Customer
// contact details, invoice amounts and copy stay in this device's editor.
export function commandName(id:FormId,lang:Language){
  const w=words(lang)
  return ({
    plan:w('Створи завдання','Создай задачу','Create a task','צור משימה'),
    calendar:w('Заплануй зустріч','Запланируй встречу','Schedule a meeting','קבע פגישה'),
    finance:w('Підготуй запит на витрати','Подготовь запрос на расходы','Draft an expense request','צור הוצאה'),
    mail:w('Напиши листа','Напиши письмо','Draft an email','כתוב מייל'),
    campaigns:w('Створи кампанію','Создай кампанию','Create a campaign','צור קמפיין'),
    leads:w('Додай заявку','Добавь заявку','Add a lead','הוסף ליד')
  })[id]
}
export type Handoff={
  id:FormId;title?:string;body?:string;day?:string;time?:string;minutes?:number
  amount?:string;currency?:Currency
  firstName?:string;lastName?:string;email?:string;zip?:string;phone?:string
}
const clean=(s:string)=>s.replace(/^[\s:·—,–]+|[\s,·—–:]+$/gu,'').replace(/^(?:«(.+)»|"(.+)"|“(.+)”)$/u,(_,a,b,c)=>a||b||c)
function dateOf(s:string,today:string){
  const found=[...s.matchAll(/(?:^|\s)(?:(?:на|до|by|on|for|ל)\s*)?(післязавтра|послезавтра|day after tomorrow|מחרתיים|завтра|tomorrow|מחר|сьогодні|сегодня|today|היום|\d{4}-\d{2}-\d{2})(?=$|[\s,.:])/giu)]
  if(found.length!==1)return
  const [phrase,d]=found[0]
  const day=/^\d/.test(d)?d:dayOffset(today,/після|после|after|מחרתיים/iu.test(d)?2:/завтра|tomorrow|מחר/iu.test(d)?1:0)
  if(!Number.isFinite(Date.parse(day))||dayOffset(day,0)!==day)return
  return {phrase,day}
}
const email=/[^\s,@;:<>]+@[^\s,@;<>]+\.[a-z]{2,}/iu
function contact(rest:string):Handoff{
  const result:Handoff={id:'leads'}
  result.phone=rest.match(/(?:^|[^\d])((?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]?\d{3}[-. ]?\d{4})(?!\d)/u)?.[1]
  result.email=rest.match(email)?.[0]
  const remaining=rest.replace(result.phone||'',' ').replace(result.email||'',' ')
  result.zip=remaining.match(/(?:^|[^\d])(\d{5})(?!\d)/u)?.[1]
  const name=clean(remaining.replace(/(?:\bzip(?: code)?|індекс|индекс)\s*[:=]?\s*\d{5}/iu,'').replace(result.zip||'',' ').replace(/[,;]+/g,' '))
  if(/^[\p{L}’'-]{1,70}(?:\s+[\p{L}’'-]{1,70})?$/u.test(name)&&!/(?:гараж|garage|adu|телефон|phone|example|тестов|ліда|лида)/iu.test(name)){
    const [first,last]=name.split(/\s+/u)
    result.firstName=first;result.lastName=last
  }
  return result
}
function cost(s:string){
  const formats:Record<string,Currency>={'$':'USD','€':'EUR','₴':'UAH','ГРН':'UAH',USDT:'USDT',USD:'USD',UAH:'UAH',EUR:'EUR'}
  const amounts=[...s.matchAll(/(?:^|\s)(?:(USDT|USD|EUR|UAH|[$€₴]|грн)\s*(\d{1,12}(?:[.,]\d{1,6})?)|(\d{1,12}(?:[.,]\d{1,6})?)\s*(USDT|USD|EUR|UAH|[$€₴]|грн))(?=$|[\s,])/giu)]
  if(amounts.length!==1)return
  const [part,mark,a,b,end]=amounts[0]
  const amount=a||b,currency=formats[(mark||end).toUpperCase()]
  if(!currency||!units(amount,currency)||/,\d{3}$/.test(amount)||/\d[\s,]+\d{3}(?:\D|$)/u.test(s))return
  return {amount,currency,part}
}
export function prepare(text:string,today=kyivDay()):Handoff|undefined{
  const match=request(text)
  if(!match)return
  const {id,rest}=match
  if(id==='leads')return contact(rest)
  if(id==='mail'||id==='campaigns'){
    const [headline,...body]=clean(rest.replace(email,'')).split(/\n| — /)
    return {id,title:headline.slice(0,id==='mail'?180:120),body:body.join('\n')}
  }
  const when=dateOf(rest,today)
  let title=clean(when?rest.replace(when.phrase,' '):rest)
  if(id==='finance'){
    const value=cost(title)
    if(value)title=clean(title.replace(value.part,' ').trim().replace(/^(?:на|за|for)\s+/iu,''))
    return {id,day:when?.day,amount:value?.amount,currency:value?.currency,title:title.slice(0,800)}
  }
  if(id==='calendar'){
    const at=title.match(/(?:^|\s)(?:(?:о|об|в|на|at|ב-?)\s*)?([01]?\d|2[0-3]):([0-5]\d)(?!\d|\s*(?:pm|am))/iu)
    const duration=title.match(/(?:^|\s)(?:(?:на|for)\s+)?(\d{1,4})\s*(?:хв(?:илин[иу]?)?|мин(?:ут[ыау]?)?|min(?:ute)?s?|דקות)(?=$|[ ,])/iu)
    const minutes=Number(duration?.[1])
    if(at)title=title.replace(at[0],' ')
    if(duration&&minutes>=5&&minutes<=1440)title=title.replace(duration[0],' ')
    return {id,day:when?.day,time:at&&at[1].padStart(2,'0')+':'+at[2]||undefined,minutes:minutes>=5&&minutes<=1440?minutes:undefined,
      title:clean(title.replace(/\s+/gu,' ')).slice(0,180)}
  }
  const [head,...details]=title.split(/\n| — /)
  return {id,day:when?.day,title:clean(head).slice(0,160),body:head.length>160?title:details.join('\n')}
}
