import {words,type Language,type Proposal} from '../../lib/journey.ts'
import {line} from './access.ts'

const ordinals=[
  'перш\\p{L}*|перв\\p{L}*|first|1st|ראשו(?:ן|נה)',
  'друг\\p{L}*|втор\\p{L}*|second|2nd|שנ[יה]',
  'трет\\p{L}*|third|3rd|שלישי[ת]?',
  'четверт\\p{L}*|четв[её]рт\\p{L}*|fourth|4th|רביעי[ת]?',
  'п[’ʼ\']?ят\\p{L}*|fifth|5th|חמישי[ת]?',
  'шост\\p{L}*|шест\\p{L}*|sixth|6th|שישי[ת]?',
]
const entry='(?:кро[кц]|етап|пункт|шаг|этап|завдан|задач)\\p{L}*|step|task|item'
const number='(?:^|[^\\p{L}\\d])(?:'+entry+'|ב?ה?(?:שלב|משימה|צעד))\\s*(?:№|#)?\\s*(\\d{1,3})(?![\\p{L}\\d])'
const named=ordinals.map((s,i)=>new RegExp('(?:^|[^\\p{L}\\d])(?:(?:'+s+'|'+(i+1)+'-(?:ий|ій|й|я|е|ому|ом))\\s+(?:'+entry+')|ב?ה?(?:שלב|משימה|צעד)\\s+ה?(?:'+s+'))(?!\\p{L})','iu'))
const request=/^(?:(?:будь ласка|пожалуйста|please)[, ]+)?(?:зміни|заміни|онови|перероби|перепиши|поправ|відредагуй|додай|врахуй|уточни|измени|замени|обнови|переделай|исправь|перепиши|уточни|добавь|учти|(?:у|в|до|во|к)|change|update|replace|revise|rewrite|add|edit|in|for|שנה|שני|ערוך|עדכן|החלף|הוסף|הוסיפי|בשלב|במשימה|בצעד)\s/iu

// A targeted edit is a patch. The worker, never the model, chooses the slot.
// "Three tasks" is a quantity, "task 3" and "third task" refer to one slot.
export function targetedEdit(text:string,explicit:boolean){
  const quoted=text.match(/^([^:«“"\n]{0,90}?)\s*(?:[:：]\s+|[—–]\s+|[«“"])(.+?)\s*[»”"]?$/u)
  const source=quoted?quoted[1]:text
  if(!explicit&&(/[?？]\s*$/u.test(text)||!request.test(text)&&!quoted))return
  const slots=new Set<number>()
  for(const match of source.matchAll(new RegExp(number,'giu')))slots.add(Number(match[1])-1)
  named.forEach((p,i)=>{if(p.test(source))slots.add(i)})
  if(slots.size!==1)return
  const [index]=slots
  const verbatim=quoted&&/^(?:(?:заміни|зміни|онови|перепиши|замени|измени|обнови|перепиши|replace|change|rewrite|edit|update|שנה|עדכן|החלף) |(?:крок|пункт|шаг|step|task|item|שלב|משימה)\s)/iu.test(text)
  return {index,literal:verbatim?quoted[2]:undefined}
}

export function patchDraft(lang:Language,source:Proposal,index:number,suggestion?:string){
  const t=words(lang)
  const parsed=line(150).safeParse(suggestion)
  if(!source.items[index]||!parsed.success||source.items.some(s=>s.toLowerCase()===parsed.data.toLowerCase())){
    return {reply:t('Чернетку збережено без змін. Перевір номер кроку й напиши новий текст, наприклад «Крок 2 — Звірити дані».',
      'Черновик сохранён без изменений. Проверь номер шага и напиши новый текст, например «Шаг 2 — Сверить данные».',
      'I left the draft unchanged. Check the step number and give me the new wording, for example “Step 2 — Verify the data”.',
      'הטיוטה נשמרה ללא שינוי. יש לבדוק את מספר השלב ולכתוב נוסח חדש, לדוגמה ״שלב 2 — לאמת את הנתונים״.')}
  }
  const items=[...source.items]
  items[index]=parsed.data
  return {draft:{...source,items},reply:t('Оновив лише крок '+(index+1)+'. Перевір формулювання в чернетці.',
    'Обновил только шаг '+(index+1)+'. Проверь формулировку в черновике.',
    'I updated only step '+(index+1)+'. Review the wording in your draft.',
    'עדכנתי רק את שלב '+(index+1)+'. אפשר לבדוק את הנוסח בטיוטה.')}
}
