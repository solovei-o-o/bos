import {useMemo} from 'react'
import {ArrowRight,CheckCircle2} from 'lucide-react'
import {LanguageContext,transport,useTerms} from './common'
import Room,{type Scene} from './Room'
import type {Language} from './types'
import './guest.css'
import './tour.css'

const args=new URL(location.href).searchParams
const lang=(['en','he','ru'].includes(args.get('lang')??'')?args.get('lang'):'uk') as Language
const guest=args.get('role')==='guest'
function Guide({d,open,propose,route}:Scene){
  const {w,title}=useTerms()
  const pending=d.decisions.find(x=>['proposed','chosen','changes','review'].includes(x.state))
  const accepted=d.decisions.find(x=>x.state==='accepted')
  const state=pending?.state??(accepted?'accepted':'start')
  const position=({start:1,proposed:2,chosen:3,changes:3,review:4,accepted:5,declined:1,withdrawn:1})[state]
  const select=state==='proposed'&&pending?.initiator!==d.self.side
  const deliver=!guest&&(state==='chosen'||state==='changes')
  const review=guest&&state==='review'
  const first=!guest&&state==='start'
  const done=state==='accepted'
  const hint=done?
    w('Домовилися. У чаті є підсумок. У «Файлах» можна узгодити документ.','Договорились. Проверь итог в чате или подготовь документ.','Agreed. Review the result in chat or prepare a document.','סיכמנו. אפשר לעיין בסיכום בשיחה או להכין מסמך.'):
    first?w('Марта питає про зустріч. Я підготував два варіанти часу.','Марта спрашивает о встрече. Я подготовил два варианта времени.','Marta wants a meeting. I drafted two time options.','מרתה רוצה להיפגש. הכנתי שתי אפשרויות לבחירה.'):
    select?w('Обери зручний час і підтвердь вибір.','Выбери удобное время и подтверди выбор.','Choose a time and confirm it.','בחרו שעה מתאימה ואשרו אותה.'):
    deliver?(state==='changes'?w('Уточни план за відгуком.','Уточни план по отзыву.','Revise the plan based on the feedback.','עדכנו את התוכנית לפי המשוב.'):
    w('Встав чернетку плану, перевір і передай Марті.','Проверь черновик плана и передай Марте.','Review the draft plan and send it to Marta.','בדקו את טיוטת התוכנית והעבירו למרתה.')):
    review?w('Оціни план або попроси змін.','Оцени план или попроси изменений.','Rate the plan or ask for changes.','דרגו את התוכנית או בקשו שינויים.'):
    state==='start'?w('Олег отримав запит. Тут з’являться варіанти на вибір.','Олег получил запрос. Здесь появятся варианты для выбора.','Oleh received your request. His time options will appear here.','אולג קיבל את הבקשה. השעות לבחירה יופיעו כאן.'):
    w('Тепер черга іншої сторони.','Теперь очередь другой стороны.','It’s the other person’s turn.','עכשיו התור של הצד השני.')
  const active=select||deliver||review||first
  const handoff=()=>{
    if(first)propose(w('Коли зустрінемося в п’ятницю?','Когда встретимся в пятницу?','When can we meet on Friday?','מתי ניפגש ביום שישי?'),['14:00','16:30'])
    else open(done?'messages':'decisions')
  }
  return <section className="btour-guide" data-step={state} data-active={active}>
    <span className="btour-bot" aria-hidden="true">{done?<CheckCircle2/>:<i/>}</span>
    <div><small>{guest?w('Клієнтка · Марта','Клиентка · Марта','Customer · Marta','לקוחה · מרתה'):
      w('Менеджер · Олег','Менеджер · Олег','Manager · Oleh','מנהל · אולג')}　{position} / 5</small>
      <span aria-live="polite">{hint}</span></div>
    {((active&&route!=='decisions')||(done&&route!=='messages'))&&
    <button type="button" data-bs="tour-action" onClick={handoff}>{first?w('Чернетка','Черновик','Draft','טיוטה'):done?title.messages:title.decisions}<ArrowRight size={14}/></button>}
    <span className="btour-progress" style={{width:position*20+'%'}}/>
  </section>
}
export default function Tour(){
  const member=useMemo(()=>transport(guest?'client':'clients',args.get('room')??''),[])
  document.documentElement.lang=lang
  document.documentElement.dir=lang==='he'?'rtl':'ltr'
  document.body.classList.add('bs-client')
  return <LanguageContext.Provider value={lang}><main className="bs bs-guest btour" data-tone={guest?'mint':undefined}>
    <Room send={member} guest={guest} expired={()=>{}} guide={p=><Guide {...p}/>}/>
  </main></LanguageContext.Provider>
}
