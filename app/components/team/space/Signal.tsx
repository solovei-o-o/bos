import {deskFetch} from '../../../lib/desk-fetch'
import {useEffect,useRef,useState} from 'react'
import {showSidecar} from '../../../lib/server-seat'
import {Activity,Link2,Unlink,ClipboardList} from 'lucide-react'
import {watchReads} from '../../../lib/refresh-loop'
import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'
import type {WorkState} from '../../../lib/spatial'

type Thread={name:string;getFile():Promise<File>}
type Picker=(options:object)=>Promise<Thread[]>
export type Phase='ready'|'thinking'|'acting'|'checking'|'waiting'|'finished'|'stopped'|'stale'|'error'|'connecting'|'offline'|'idle'
const phases=['thinking','acting','checking','waiting','finished','stopped'] as const
export async function readPhase(handle:Thread):Promise<Phase>{
  if(!/^thread-[a-f0-9]{12}\.bos$/.test(handle.name))return 'error'
  const f=await handle.getFile()
  if(f.size>100)return 'error'
  return parsePhase(await f.text())
}
function parsePhase(text:string,bridge=false):Phase{
  if(text.length>100)return 'error'
  const data=JSON.parse(text)
  if(!data||Object.keys(data).length!==2||!(phases.includes(data.phase)||bridge&&data.phase==='ready')||!Number.isSafeInteger(data.at))return 'error'
  const age=Date.now()-data.at
  return age< -5000||age>120000?'stale':data.phase==='ready'?'idle':data.phase
}
export type Frame={phase:Phase;at:number}
async function threadPhase(channel:string,after:number,signal:AbortSignal,trail:boolean){
  const r=await deskFetch('/api/bos/codex',{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json','X-bOS':'7'},body:JSON.stringify({channel,after,...(trail?{trail:1}:{})}),
    signal:AbortSignal.any([signal,AbortSignal.timeout(13000)])
  })
  if(r.status===204)return null
  if(!r.ok||!r.headers.get('Content-Type')?.startsWith('application/json'))throw Error()
  const text=await r.text()
  if(text.length>2400)throw Error()
  const frame=(raw:unknown):Frame=>{
    const phase=parsePhase(JSON.stringify(raw),true)
    if(phase==='error')throw Error()
    return {phase,at:(raw as Frame).at}
  }
  const data=JSON.parse(text)
  // Old panels and a rolling release still use the one-sample protocol.
  if(!trail||!data?.current){
    const single=frame(data)
    return {...single,frames:[single]}
  }
  const current=frame(data.current)
  if(!Array.isArray(data.frames)||data.frames.length>32||Object.keys(data).length!==2)throw Error()
  const frames:Frame[]=data.frames.map(frame)
  if(frames.some((f,i)=>f.at<=(frames[i-1]?.at??after)||f.at>current.at))throw Error()
  return {...current,frames}
}
// A handle is granted by a file picker, stays in this mounted pane and
// cannot drive navigation. A change to a file is never a workspace command.
export function useSignal(enabled:boolean,live?:string,active=enabled){
  const [handle,bind]=useState<Thread>(),[phase,update]=useState<Phase>('ready')
  const [sample,sync]=useState<{key:string;phase:Phase;frames?:Frame[]}>()
  const linked=!!live||!!handle
  const [dot,reflect]=useState<'ready'|'queued'|'answered'>('ready')
  const [action,report]=useState(false)
  useEffect(()=>{
    if(!enabled||linked){reflect('ready');return}
    let pending=false
    const loop=watchReads(async signal=>{
      try{
        const r=await deskFetch('/api/signal',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
          headers:{'X-bOS':'7','Content-Type':'application/json'},body:'{}',signal:AbortSignal.any([signal,AbortSignal.timeout(8500)])})
        const state=r.ok?(await r.json() as {phase?:unknown}).phase:'ready'
        if(signal.aborted)return
        pending=state==='queued'
        reflect(pending?'queued':state==='answered'?'answered':'ready')
      }catch{if(!signal.aborted)reflect('ready')}
    },()=>pending?5500:16000,{focus:true,refreshEvent:'bos:signal'})
    return ()=>loop.stop()
  },[enabled,linked])
  const generation=useRef(0)
  const pick=(window as Window&{showOpenFilePicker?:Picker}).showOpenFilePicker
  useEffect(()=>{
    if(!live||!enabled){sync(undefined);return}
    bind(undefined)
    let interval=240,after=0,misses=0
    const loop=watchReads(async signal=>{
      try{
        const state=await threadPhase(live,after,signal,!active)
        if(signal.aborted)return
        interval=240
        if(!state){
          if(++misses<2)return
          after=0
          sync({key:live,phase:'offline'})
          return
        }
        misses=0
        after=state.at
        sync(old=>{
          const previous=old?.key===live?old:undefined
          if(active||state.phase==='stale')return previous?.phase===state.phase?previous:{key:live,phase:state.phase}
          const frames=(previous?.frames??[]).filter(f=>f.at>Date.now()-120000)
          for(const f of state.frames){
            if(f.phase==='idle'||f.phase==='stale'||f.at<=(frames.at(-1)?.at??0))continue
            // Repeated tool packets in one phase keep just the latest time.
            if(frames.at(-1)?.phase===f.phase)frames.pop()
            frames.push(f)
          }
          if(previous?.phase===state.phase&&frames.length===previous.frames?.length&&frames.at(-1)?.at===previous.frames?.at(-1)?.at)return previous
          return {key:live,phase:state.phase,frames:frames.slice(-12)}
        })
      }catch{
        if(signal.aborted)return
        interval=Math.min(Math.max(1000,interval*2),12000)
        sync({key:live,phase:'offline'})
      }
    },()=>interval,{focus:true,online:true,paused:()=>{after=0;sync(undefined)}})
    return ()=>loop.stop()
  },[live,enabled,active])
  useEffect(()=>{
    if(!enabled||live){bind(undefined);update('ready');return}
    if(!handle)return
    const loop=watchReads(async signal=>{
      const next=await readPhase(handle).catch(()=>'error' as const)
      if(!signal.aborted)update(next)
    },850,{focus:true})
    return ()=>loop.stop()
  },[handle,enabled,live])
  useEffect(()=>{
    if(!active)return
    let timer:number
    const marker=()=>{
      report(true)
      clearTimeout(timer)
      timer=window.setTimeout(()=>report(false),1600)
    }
    const click=(e:MouseEvent)=>{
      if(e.isTrusted&&e.target instanceof Element&&e.target.closest('.ym-inner button,.ym-inner a,[data-nav],[data-work-jump],[data-seat]'))marker()
    }
    document.addEventListener('click',click,true)
    window.addEventListener('bos-refresh',marker)
    return ()=>{clearTimeout(timer);generation.current++;report(false);document.removeEventListener('click',click,true);window.removeEventListener('bos-refresh',marker)}
  },[active])
  async function connect(){
    if(live){
      const url=new URL(location.href)
      url.hash=''
      history.replaceState(history.state,'',url)
      window.dispatchEvent(new Event('ym:section'))
      sync(undefined)
      return
    }
    if(handle){bind(undefined);update('ready');return}
    const id=++generation.current
    try{
      const [next]=await pick!.call(window,{multiple:false,types:[{description:'bOS · Codex',accept:{'application/octet-stream':['.bos']}}]})
      if(id===generation.current&&next){bind(next);update('ready')}
    }catch(error){if(id===generation.current&&(error as Error).name!=='AbortError')update('error')}
  }
  const current:Phase=live?(!enabled?'offline':sample?.key===live?sample.phase:'connecting'):phase
  const frames=live&&enabled&&sample?.key===live?sample.frames:undefined
  return {phase:current,frames,dot:linked?'ready' as const:dot,action,linked,live:!!live,pick:pick||live?connect:undefined}
}
export function phaseNames(w:ReturnType<typeof words>){
  return {
    connecting:w('Підключення','Подключение','Connecting','מתחבר'),
    offline:w('Немає зв’язку з Mac','Нет связи с Mac','Mac offline','אין חיבור ל-Mac'),
    idle:w('На зв’язку','На связи','Connected','מחובר'),
    queued:w('Чекаю відповіді','Жду ответа','Awaiting reply','ממתין לתשובה'),answered:w('Є відповідь','Есть ответ','Reply ready','התשובה מוכנה'),
    ready:w('Завдання','Задачи','Tasks','משימות'),thinking:w('Обробляє запит','Обрабатывает запрос','Thinking','עיבוד הבקשה'),
    acting:w('Виконує дію','Выполняет действие','Using a tool','הפעלת כלי'),checking:w('Інструмент відповів','Инструмент ответил','Tool returned','התקבלה תשובה מהכלי'),
    finished:w('Відповідь готова','Ответ готов','Turn finished','התשובה מוכנה'),waiting:w('Потрібен дозвіл','Нужно разрешение','Permission needed','נדרש אישור'),
    stopped:w('Зупинено','Остановлено','Stopped','נעצר'),stale:w('Немає свіжих подій','Нет новых событий','No recent signals','אין עדכונים'),
    error:w('Перевір файл','Проверь файл','Check file','בדיקת הקובץ'),
    planned:w('За планом','По плану','Planned','מתוכנן'),active:w('У роботі','В работе','In progress','בביצוע'),
    blocked:w('Потрібна допомога','Нужна помощь','Blocked','חסום'),done:w('Виконано','Выполнено','Done','הושלם')
  }
}
type Source=ReturnType<typeof useSignal>
export function Signal({source,task,area,showTasks,busy}:{source:Source;task?:WorkState;area:string;showTasks:()=>void;busy:boolean}){
  const w=words(useI18n().locale)
  const {phase,dot,linked,action,pick}=source
  const states=phaseNames(w)
  const link=linked?w('Від’єднати тред','Отключить тред','Disconnect thread','ניתוק השרשור'):
    w('Підключити тред · Documents/bOS/Live','Подключить тред · Documents/bOS/Live','Connect thread · Documents/bOS/Live','חיבור שרשור · Documents/bOS/Live')
  const text=linked||phase==='error'?states[phase]:busy?'bOS · '+states.thinking:action?'bOS · '+area:states[task??'ready']
  return <div className="bos-signal" data-signal={phase} data-local={source.live||undefined}>
    <button type="button" onClick={showTasks} aria-label={states.ready} title={states.ready} data-signal-tasks><ClipboardList/><span>{states.ready}</span></button>
    <div role="status" title={linked?'Codex · '+text:undefined}>{!linked&&dot!=='ready'?<button type="button" onClick={()=>showSidecar()} data-signal-dot={dot}><Activity/><bdi>Dot · {states[dot]}</bdi></button>:<><Activity/><bdi>{text===states.ready?area:text}</bdi></>}</div>
    {pick&&<button type="button" aria-label={link} title={link} onClick={pick} data-signal-link>{linked?<Unlink/>:<Link2/>}<span>Codex</span></button>}
  </div>
}
