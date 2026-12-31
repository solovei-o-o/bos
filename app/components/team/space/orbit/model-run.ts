import type {Snapshot,LocalJob,Brief,ComputeState} from '../cloud'
import {permit,threadOf,type Subject} from './conversations'
import type {words} from '../../../../lib/journey'

export type Run={room:Subject;thread?:string;phase:LocalJob['phase']}
// In-flight counts are global to this seat. Draw only the relationships for
// which the private message is present and the room still belongs to it.
export function activeRuns(s?:Snapshot){
  const found:Run[]=[]
  if(!s?.host?.model)return found
  for(const job of s.host.jobs??[]){
    const q=s.briefs.find(row=>row.id===job.id&&row.delivery===job.phase&&row.status==='open')
    if(!q||!['queued','processing'].includes(job.phase))continue
    const {room,thread}=threadOf(q)
    if(permit(room,s.user.role))found.push({room,thread:thread||undefined,phase:job.phase})
  }
  return found
}
export function runFor(runs:Run[],room?:string,branch?:string){
  const same=runs.filter(query=>!room||room===query.room&&(branch===undefined||branch===(query.thread??'')))
  return same.find(row=>row.phase==='processing')??same[0]
}
export function runLabel(phase:Run['phase'],w:ReturnType<typeof words>){
  return phase==='processing'?w('В роботі','В работе','Running','בביצוע'):w('У черзі','В очереди','Queued','בתור')
}
export function processorName(p:Brief['processor'],w:ReturnType<typeof words>){
  if(p?.type==='exact')return w('Точний підрахунок · bOS','Точный расчёт · bOS','Calculated in bOS','חישוב מדויק ב־bOS')
  if(p){
    const machine=p.type==='vast'?'Vast.ai':w('Сервер офісу','Сервер офиса','Office server','שרת המשרד')
    return 'Qwen '+p.model.toUpperCase()+' · '+machine
  }
  return w('Локальна модель','Локальная модель','Local model','מודל מקומי')
}
export function computeState(state:ComputeState|undefined,w:ReturnType<typeof words>){
  if(typeof state==='number')return w('Завантажую модель','Загружаю модель','Downloading model','הורדת מודל')+' '+state+'%'
  if(state==='sleeping')return w('GPU на паузі','GPU на паузе','GPU paused','המעבד בהשהיה')
  if(state==='checking')return w('Перевіряю GPU','Проверяю GPU','Checking GPU','בדיקת המעבד')
  if(state==='waking')return w('Запускаю GPU','Запускаю GPU','Starting GPU','הפעלת המעבד')
  if(state==='reconnecting')return w('Відновлюю зв’язок','Восстанавливаю связь','Reconnecting','חיבור מחדש')
  if(state==='pausing')return w('Зупиняю GPU','Останавливаю GPU','Pausing GPU','השהיית המעבד')
  if(state==='gpuBusy')return w('GPU зайнята. Спробуй пізніше','GPU занята. Повтори позже','GPU busy. Retry later','המעבד תפוס. נסו מאוחר יותר')
  if(state==='gpuError')return w('GPU не відповіла. Повтори запит','GPU не ответила. Повтори запрос','GPU unavailable. Retry request','המעבד לא זמין. נסו שוב')
  if(state==='gpuKey')return w('Перевірте доступ до GPU у Vast.ai','Проверьте доступ к GPU в Vast.ai','Check GPU access in Vast.ai','בדקו גישה למעבד ב־Vast.ai')
  if(state==='stopFailed')return w('Паузу не підтверджено. Можливі витрати','Пауза не подтверждена. Возможны расходы','Pause unconfirmed. Charges may continue','השהיה לא אושרה. ייתכנו חיובים')
  if(state==='pairing')return w('Підключення GPU','Подключение GPU','Connecting GPU','חיבור המעבד הגרפי')
  if(state==='starting')return w('Запуск моделі','Запуск модели','Starting model','הפעלת המודל')
  if(state==='expired')return w('Час підключення минув','Время подключения истекло','Pairing expired','פג תוקף החיבור')
  if(state==='offline')return w('Модель офлайн','Модель офлайн','Model offline','המודל לא מחובר')
  return ''
}
export function runCounts(s:Snapshot,w:ReturnType<typeof words>){
  const jobs=s.host?.jobs??[]
  const n=jobs.filter(j=>j.phase==='processing').length
  const stage=computeState(s.host?.compute,w)
  const activity=jobs.length?[stage,runLabel('processing',w)+' '+n,runLabel('queued',w)+' '+(jobs.length-n)].filter(Boolean).join(' · '):stage
  if(s.host?.processor)return [processorName(s.host.processor,w),activity].filter(Boolean).join(' · ')
  return activity||(s.host?.model?processorName(undefined,w):w('Чернетки','Черновики','Drafts','טיוטות'))
}
