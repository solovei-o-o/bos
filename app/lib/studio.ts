import {garageVariants,type GarageVariant} from './garage-campaigns.ts'
import {projectFor,sourceTitle,collections} from './funnel-templates.ts'
import {words,type Language} from './journey.ts'

export type Market='adu'|'garage'
export const formats=['form','quiz','chat','guide'] as const
export const looks=['ivory','midnight','copper','lagoon'] as const
export const fields=['need','property','zip','window','name','phone','email','details'] as const
export type Field=typeof fields[number]
export type Format=typeof formats[number]
export type Look=typeof looks[number]
export const photos=['repair','service','opener-service','replacement','backyard','interior','model-still'] as const
export type Photo=typeof photos[number]
export const specKeys=['brand','headline','intro','cta','thanks','format','look','image','fields'] as const
export type Design={
  brand:string;headline:string;intro:string;cta:string;thanks:string
  format:Format;look:Look;image:Photo;fields:Field[]
}
export const studioVersion='6.4-bOS/2'
export const photosFor=(p:Market)=>photos.filter(x=>(p==='adu')===['backyard','interior','model-still'].includes(x))
export function photoSize(name:Photo){
  if(name==='model-still')return {width:998,height:529}
  if(name==='backyard'||name==='opener-service')return {width:1536,height:1024}
  return {width:1440,height:960}
}
export const asset=(name:Photo)=>(photosFor('adu').includes(name)?'/adu-story-assets/':'/ym-studio/')+name+'.webp'
export const isVariant=(x:unknown):x is GarageVariant=>typeof x==='string'&&Object.hasOwn(garageVariants,x)
export function studioLink(variant:GarageVariant){
  return '/crm?view=studio&project='+projectFor(variant)+'&template='+variant
}
export function changeSet(a:Design,b:Design){
  return specKeys.filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]))
}
const wordsFor:Record<GarageVariant,[Format,Look,Photo,string,string,string,Field[]]>={
  repair:['form','midnight','repair','Get your garage door moving again','Tell us what happened and when you’re available. A local coordinator will confirm the next step by phone.','Request a service visit',['need','zip','window','name','phone']],
  replacement:['form','ivory','replacement','A simpler way to book garage door service','Leave your ZIP code and contact details so we can check coverage and call you about a visit.','Request a call',['name','phone','zip']],
  service:['quiz','lagoon','service','What does your garage door need?','A few quick questions help the coordinator route your service request to the right team.','Check my options',['need','zip','details','name','phone']],
  consultation:['guide','ivory','opener-service','Ask about garage door movement or noise','Tell us what you notice and request a phone consultation. An on-site visit is a separate step.','Request a consultation',['need','details','zip','name','phone']],
  chat:['chat','midnight','repair','Let’s plan your garage visit','Share your service needs here. A coordinator will call to confirm availability.','Request a call',['need','zip','name','phone']],
  'adu-short':['form','lagoon','backyard','Could an ADU fit in your backyard?','Tell us about your lot and the space you have in mind. Start with a short planning call.','Start planning',['property','zip','name','phone']],
  adu:['quiz','copper','model-still','Find the right layout for your lot','Compare a detached home, an addition and a garage conversion. Tell us about your property to discuss the next step.','Review my options',['property','need','zip','window','name','phone']],
  'adu-long':['guide','ivory','interior','Make room for another chapter','Explore the possibilities for an extra home on your property. Share your goals before a planning consultation.','Discuss my project',['need','property','details','zip','name','phone','email']],
}
export function template(variant:GarageVariant):Design{
  const [format,look,image,headline,intro,cta,items]=wordsFor[variant]
  return {brand:variant==='consultation'?'Doorway Notes':projectFor(variant)==='garage'?'Garage Door Service':'ADU Construction',
    format,look,image,headline,intro,cta,fields:[...items],thanks:'Thank you. We’ll call to discuss your request and confirm availability.'}
}
export function suggestedTemplate(project:Market,text:string,allowed?:GarageVariant[]):GarageVariant{
  const choices=collections.find(set=>set.offer===project)!.funnels.map(entry=>entry.variant).filter(k=>!allowed||allowed.includes(k))
  const pick=(rules:[GarageVariant,RegExp][])=>rules.find(([variant,rx])=>choices.includes(variant)&&rx.test(text))?.[0]
  const exact=choices.find(variant=>text.toLowerCase().includes(sourceTitle(variant).toLowerCase()))
  if(exact)return exact
  const found=project==='garage'?pick([
    ['chat',/чат|chat|діалог|שיחה/iu],['service',/квіз|квиз|quiz|питань|опитув|שאלון/iu],
    ['replacement',/simple|short|коротк|прост[аоуію]|кратк|мінімал|קצר/iu],['consultation',/consultation|консультац|doorway/iu],
    ['repair',/full|повн|полн|запис|repair|ремонт|מלא/iu],
  ]):pick([['adu-long',/long|довг|полн|довідн|гайд|длинн|guide|ארוך/iu],
    ['adu-short',/short|quick|коротк|прост|קצר/iu],['adu',/medium|середн|средн|lot|בינוני/iu]])
  const standard=project==='garage'?'repair':'adu-short'
  return found??(choices.includes(standard)?standard:choices[0]??standard)
}
export function describeField(k:Field,p:Market){
  const adu=p==='adu'
  return ({
    need:adu?'What would you like to build?':'What service do you need?',property:'Which property are you planning for?',
    name:'Your name',phone:'Phone number',email:'Email address',zip:'Property ZIP code',
    details:'Anything else we should know?',window:'Preferred time for a call',
  })[k]
}
export const optional=(k:Field)=>k==='email'||k==='details'
export function choicesFor(k:Field,p:Market){
  if(k==='need')return p==='adu'?['Detached home','Attached addition','Garage conversion','I’m exploring']:['Repair','Door replacement','Opener service','Maintenance','Not sure yet']
  if(k==='property')return ['My home','Investment property','Planning a purchase']
  if(k==='window')return ['Morning','Afternoon','Evening','Any time']
  return []
}
export const exampleFor=(field:Field,market:Market)=>choicesFor(field,market)[0]??({
  name:'Demo User',phone:'(202) 555-0100',zip:'90024',email:'demo@example.test',details:'Local form test only',
} as Partial<Record<Field,string>>)[field]??''
export function validAnswer(k:Field,val:string,market:Market){
  const value=val.trim()
  const options=choicesFor(k,market)
  if(!value)return optional(k)
  if(options.length)return options.includes(value)
  if(k==='zip')return /^\d{5}$/.test(value)
  if(k==='phone')return /^1?[2-9]\d{2}[2-9]\d{6}$/.test(value.replace(/[ +().-]/g,''))
  if(k==='email')return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)&&value.length<=160
  return value.length>1&&value.length<=(k==='details'?400:80)
}
export const fixedFields:Field[]=['zip','name','phone']
export function validDesign(spec:Design,market:Market){
  return !!spec&&fixedFields.every(k=>spec.fields.includes(k))&&new Set(spec.fields).size===spec.fields.length&&
    (market==='adu'||!spec.fields.includes('property'))&&photosFor(market).includes(spec.image)
}
export const isSample=(cid:string)=>/^ym-preview-[a-z0-9]{12}$/u.test(cid)
export const demoId=(hash:string)=>'ym-preview-'+hash.slice(0,12)
export type SimulatedRequest={fields:Partial<Record<Field,string>>;consent:boolean;cid:string}
export function testForm(design:Design,p:Market,value:SimulatedRequest){
  if(!isSample(value.cid)||!value.consent||!validDesign(design,p))return false
  if(Object.keys(value.fields).some(k=>!design.fields.includes(k as Field)))return false
  return design.fields.every(k=>validAnswer(k,value.fields[k]??'',p))
}
export function sampleForm(design:Design,p:Market,cid:string):SimulatedRequest{
  return {fields:Object.fromEntries(design.fields.map(k=>[k,exampleFor(k,p)])),consent:true,cid}
}
// A locally reproducible transformation. Only an allowlisted structure gets
// rendered. No HTML, URL, ad account, script or CRM endpoint comes from text.
export function compose(source:GarageVariant,brief:string,previous?:Design):Design{
  const seed=previous??template(source),p=projectFor(source)
  const q=brief.trim()
  const style=(rules:[Look,RegExp][])=>rules.find(([,r])=>r.test(q))?.[0]
  const look=style([['midnight',/темн|тёмн|midnight|\bdark\b|כהה/iu],['ivory',/світл|светл|ivory|light|білий|בהיר/iu],
    ['copper',/теракот|помаранч|рудий|оранж|copper|orange|כתום/iu],['lagoon',/зел[её]н|бірюз|бирюз|teal|green|ירוק/iu]])??seed.look
  let format=seed.format
  if(/(?:^|[^\p{L}])(?:чат(?:ом|у)?|chat|שיחה)(?![\p{L}])/iu.test(q))format='chat'
  else if(/кв[іи]з|опитув|опросник|покроков|поетапн|пошагов|\bquiz|step.by.step|שאלון/iu.test(q))format='quiz'
  else if(/(?:гайд|історі|статт|стать[яю]|guide|editorial|מדריך)/iu.test(q))format='guide'
  else if(/прост[аоуію].*форм|на одному|од[и]н екран|на одном|single[- ]page|single[- ]form|one[- ]page|טופס אחד/iu.test(q))format='form'
  const cut=/коротк|спрости|менше полів|мінімал|сократи|лише (?:три|3)|кратк|упрости|меньше полей|только (?:три|3)|simpl(?:e|ify)|fewer fields|short(?:er|en)?|only (?:three|3)|קצר|שלושה שדות/iu.test(q)
  const items=new Set<Field>(cut?['name','phone','zip']:seed.fields)
  const options:[Field,RegExp][]=[
    ['email',/e-?mail|емейл|пошт|почт|מייל/iu],['window',/час(?:у|ом|ове|овий)?(?: |$)|час дзвінка|время|времени|дат[ауиіы]|time|window|callback|זמן/iu],
    ['details',/примітк|комент|заметк|коммент|опис|нотатк|notes?|details|message|הערות/iu],
    ['need',/послуг|проблем|тип (?:роб|раб)|услуг|service type|issue|need|סוג שירות/iu],
    ['property',/майн[оа]|нерухом|власност|недвижим|lot type|property|נכס/iu],
  ]
  for(const part of q.split(/[,;\n.]| та | але | и | but | and | אבל /iu)){
    const remove=/без|прибери|видали|забери|убери|удали|remove|drop|without|no |הסר|ללא/iu.test(part)
    for(const [field,rx] of options){
      if(!rx.test(part)||field==='property'&&p!=='adu')continue
      if(remove)items.delete(field)
      else items.add(field)
    }
  }
  const capture=(key:string,max:number)=>{
    const m=new RegExp('(?:'+key+')\\s*(?:на |to |is |[=:]\\s*)?[«“‘"„״\']([^»”’״"\'\\n]{1,'+max+'})[»”’"\'״]','iu').exec(q)
    const value=m?.[1]?.trim()
    if(value&&!/[<>\p{Cc}]/u.test(value))return value
  }
  const brand=capture('назва|бренд|брэн[дт]|название|brand|מותג',45)??seed.brand
  const cta=capture('кнопк(?:ою|ой|[ауиіе])|заклик|button|cta|כפתור',50)??seed.cta
  const headline=capture('(?<![\\p{L}])(?:заголов[а-яії]*|заглав[а-я]*|headline|title|כותרת)',95)??seed.headline
  const intro=capture('опис|підзаголовок|описание|intro|description|subtitle|תיאור',320)??seed.intro
  const thanks=capture('подяк[аиу]|спасибо|thank you|thanks|תודה',150)??seed.thanks
  let image=seed.image
  if(/фото|зобр|картин|изображ|photo|image|תמונה/iu.test(q)){
    if(p==='garage')image=/мотор|прив[оі]д|opener/iu.test(q)?'opener-service':/заміна|замен|нов[ііы]|replacement/iu.test(q)?'replacement':/servic|майст|мастер/iu.test(q)?'service':'repair'
    else image=/кімнат|интерьер|interior|інтер’єр/iu.test(q)?'interior':/план|модел|model|layout/iu.test(q)?'model-still':'backyard'
  }
  return {brand,headline,intro,cta,thanks,image,look,format,fields:[...items]}
}
export function studioLabels(lang:Language){
  const tr=words(lang)
  return {
    brand:tr('Назва сайту','Название сайта','Site name','שם האתר'),headline:tr('Заголовок','Заголовок','Headline','כותרת'),
    intro:tr('Вступ','Введение','Introduction','מבוא'),cta:tr('Кнопка','Кнопка','Call to action','כפתור'),
    thanks:tr('Після заявки','После заявки','After submission','אחרי שליחה'),format:tr('Формат','Формат','Format','מבנה'),
    look:tr('Кольори','Цвета','Colors','צבעים'),image:tr('Фото','Фото','Photo','תמונה'),
    fields:tr('Поля форми','Поля формы','Form fields','שדות הטופס'),
    form:tr('Форма','Форма','Form','טופס'),quiz:tr('Покроково','По шагам','Quiz','שאלון'),
    chat:tr('Діалог','Диалог','Conversation','שיחה'),guide:tr('Путівник','Путеводитель','Guide','מדריך'),
    need:tr('Тип робіт','Тип работ','Service type','סוג שירות'),property:tr('Тип ділянки','Тип участка','Property type','סוג נכס'),
    zip:tr('Поштовий індекс','Индекс','ZIP code','מיקוד'),window:tr('Час дзвінка','Время звонка','Call window','זמן שיחה'),
    name:tr('Ім’я','Имя','Name','שם'),phone:tr('Телефон','Телефон','Phone','טלפון'),email:tr('Електронна пошта','Электронная почта','Email','דוא״ל'),
    details:tr('Коментар','Комментарий','Notes','הערות'),
    draft:tr('Чернетка','Черновик','Draft','טיוטה'),tested:tr('Форму перевірено','Форма проверена','Form tested','הטופס נבדק'),
    review:tr('На розгляді','На проверке','In review','בבדיקה'),checked:tr('Звірено','Сверено','Reviewed','נבדק'),
    returned:tr('Потрібні зміни','Нужны изменения','Changes requested','נדרשים שינויים'),
  }
}
