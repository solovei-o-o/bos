import {type Language,words} from '../../../lib/journey'
import type {LandingForm} from '../../service/Guest'

export type Copy=LandingForm
export type Layout=Copy['layout']
export type Terms=ReturnType<typeof words>
export type Page={
  id:string;name:string;sourceId:string;channel:string;medium:string;author:string;ownerDraft:boolean;buyerId?:string
  live:number|null;url:string|null;version:number;revision:number;pending:boolean;paused:boolean
  note:string;form:Copy;versions:{version:number;saved:string;published:string|null}[]
  results:{version:number;visits:number;leads:number}[];previous?:{version:number;form:Copy}
}
export type Shelf={owner:boolean;receiving:boolean;pages:Page[];sources:{id:string;name:string;project:string}[]
  receipt?:{id:string};shared:{name:string;version:number;form:Copy;sourceId:string}[]}
export const layouts:Layout[]=['note','choice','steps']
export const media=['paid_social','cpc','referral','organic','email']
export const colours={violet:'#b9adff',sky:'#8ad6ff',mint:'#88eccb',rose:'#f3b4c0',amber:'#ffcf8f'}
export const channels:Record<string,string>={meta:'Meta Ads',google:'Google Ads',chatgpt:'ChatGPT Ads',tiktok:'TikTok Ads'}
export const label=(w:Terms,l:Layout)=>({
  note:w('Запитання','Вопрос','Question','שאלה'),choice:w('Вибір','Выбор','Options','בחירה'),
  steps:w('Кроки','Шаги','Steps','שלבים')})[l]
export const sample=(lang:Language,layout:Layout):Copy=>{
  const w=words(lang)
  const cta=w('Перевірити мій запит','Проверить запрос','Review my request','בדיקת הפנייה')
  if(layout==='note')return {lang,layout,tone:'violet',title:w('Чим можемо допомогти?','Чем можем помочь?','How can we help?','איך נוכל לעזור?'),
    intro:w('Опишіть, що хочете змінити. Відповімо в особистому чаті та погодимо наступний крок.',
      'Расскажите, что хотите изменить. В личном чате обсудим следующий шаг.',
      'Tell us what you want to change. We’ll agree on the next step in a private conversation.',
      'כתבו לנו מה תרצו לשנות. נסכם יחד את הצעד הבא בשיחה פרטית.'),
    prompt:w('Ваше запитання','Ваш вопрос','Your question','השאלה שלך'),answers:[],cta}
  if(layout==='choice')return {lang,layout,tone:'mint',title:w('Підберімо варіант разом','Подберём вариант вместе','Find the right option together','נבחר יחד את האפשרות המתאימה'),
    intro:w('Виберіть, із чого зручніше почати. Порівняємо варіанти з вами в чаті.',
      'Выберите, с чего начать. Обсудим варианты с вами в чате.','Choose where to start. We’ll compare options with you in chat.',
      'בחרו היכן להתחיל. נשווה את האפשרויות יחד בצ׳אט.'),
    prompt:w('Що важливо з’ясувати?','Что важно уточнить?','What do you need to know?','מה חשוב לברר?'),
    answers:[w('Вартість','Стоимость','Cost','עלות'),w('Терміни','Сроки','Timing','זמנים'),w('Обсяг робіт','Объём работ','Scope','היקף העבודה')],cta}
  return {lang,layout,tone:'sky',title:w('Сплануймо першу зустріч','Спланируем первую встречу','Plan the first meeting','מתכננים את הפגישה הראשונה'),
    intro:w('Визначимо мету, а в розмові ви оберете зручний час.',
      'Уточним цель, а в чате вы выберете удобное время.','Start with your goal, then pick a time together in chat.',
      'מתחילים במטרה ובוחרים יחד מועד מתאים בצ׳אט.'),
    prompt:w('Де ви зараз?','На каком вы этапе?','Where are you now?','באיזה שלב אתם?'),
    answers:[w('Вивчаю ідею','Изучаю идею','Exploring an idea','בחינת רעיון'),w('Порівнюю рішення','Сравниваю решения','Comparing options','השוואת חלופות'),
      w('Готовий почати','Хочу начать','Ready to start','אפשר להתחיל')],cta}
}

// Local, deterministic transformation. Never publish an entire conversation,
// private prompt or arbitrary URL as marketing copy.
export function compose(message:string,base:Copy,keep:boolean){
  const lang:Language=/англ|\benglish\b|אנגלית/i.test(message)?'en':/іврит|иврит|\bhebrew\b|עברית/i.test(message)?'he':
    /укра[їи]н|\bukrainian\b|אוקראינית/i.test(message)?'uk':/росій|русск|\brussian\b|רוסית/i.test(message)?'ru':base.lang
  const layout:Layout=/покрок|пошаг|квіз|квиз|крок|зустріч|встреч|quiz|step|meeting|שלב|פגיש/iu.test(message)?'steps':
    /обра[тн]|виб[оі]|выб[оа]|порівн|сравн|choice|options|compar|בחיר|השווא/iu.test(message)?'choice':
    /діалог|питан|вопрос|чат|корот|прост|chat|short|question|פשוט/iu.test(message)?'note':base.layout
  const seed=sample(lang,layout)
  const next=keep&&lang===base.lang?{...base,layout,...(layout!==base.layout?{prompt:seed.prompt,answers:seed.answers}:{})}:seed
  if(/м’ят|м'ят|мятн|зелен|mint|green|ירוק/iu.test(message))next.tone='mint'
  else if(/небес|блакит|голуб|син[яиі]|sky|blue|כחול/iu.test(message))next.tone='sky'
  else if(/рожев|розов|pink|rose|ורוד/iu.test(message))next.tone='rose'
  else if(/бурштин|ж[оёе]лт|жовт|amber|gold|צהוב/iu.test(message))next.tone='amber'
  else if(/фіолет|фиолет|violet|purple|סגול/iu.test(message))next.tone='violet'
  const fields:Record<string,keyof Pick<Copy,'title'|'intro'|'cta'|'prompt'>>={
    'назва':'title','название':'title','заголовок':'title',title:'title',headline:'title','כותרת':'title',
    'текст':'intro','опис':'intro','описание':'intro',copy:'intro',intro:'intro','תיאור':'intro',
    'кнопка':'cta',button:'cta',cta:'cta','כפתור':'cta','питання':'prompt','запитання':'prompt','вопрос':'prompt',question:'prompt','שאלה':'prompt'}
  for(const match of message.matchAll(/([\p{L}]+)\s*[:=—-]?\s*[«“"]([^»”"\n<>]{2,440})[»”"]/gu)){
    const k=fields[match[1].toLowerCase()],value=match[2].trim()
    if(k&&Object.hasOwn(fields,match[1].toLowerCase())&&value.length<=(k==='cta'?48:k==='intro'?440:92))next[k]=value
    else if(layout!=='note'&&/^(варіанти|варианты|options|answers|відповіді|ответы|תשובות)$/iu.test(match[1])){
      const answers=value.split('|').map(x=>x.trim())
      if(answers.length>=2&&answers.length<=4&&answers.every(x=>x&&x.length<=56))next.answers=answers
    }
  }
  return next
}
export const safe=(f:Copy)=>{
  const keys=[f.title,f.intro,f.prompt]
  return keys.every(x=>x.trim().length>=3)&&f.cta.trim().length>=2&&
    ![...keys,...f.answers,f.cta].some(s=>/[<>]/u.test(s))&&f.answers.every(x=>x.trim().length>0)&&
    new Set(f.answers.map(x=>x.trim().normalize('NFKC').toLowerCase())).size===f.answers.length
}
export const trim=(f:Copy)=>({...f,title:f.title.trim(),intro:f.intro.trim(),prompt:f.prompt.trim(),cta:f.cta.trim(),answers:f.answers.map(x=>x.trim())})
