import {useMemo,useState,type CSSProperties} from 'react'
import {Activity,MessagesSquare,RefreshCw,TextQuote} from 'lucide-react'
import {useI18n} from '../../../i18n'
import {words} from '../../../../lib/journey'
import {visibleChannels,type Channel} from '../cloud'
import {Angles} from './Hologram'
import {Columns} from './Columns'
import type {Lens} from './projector'
import type {Observatory} from './AppBench'
import {boardPrompt,channels,tones,useBoard,type Board,type ProjectionChoice,type Discuss} from './board-data'
import './board-lens.css'

// A projection stays inside the application shell. Its command uses the
// existing navigation guard, so abandoning an edited form still needs consent.
export function BoardLens({scope,choice,fail,discuss,inline}:{
  scope:Observatory;choice:[Board,string];fail:()=>void;discuss:Discuss
  inline?:{angle?:Lens;setAngle:(v:Lens)=>void;metric?:number;channel?:Channel;change:(next:ProjectionChoice)=>void}
}){
  const [board,title]=choice
  const {snapshot,stage,sound,log,busy}=scope
  const {locale}=useI18n(),w=words(locale)
  const frame=useMemo(()=>({current:stage}),[stage])
  const [ownLens,angle]=useState<Lens>('orbit')
  const lens=inline?.angle??ownLens
  const [ownMetric,focus]=useState(0)
  const pointer=inline?inline.metric??(board==='activity'?-1:0):ownMetric
  const [ownChannel,filter]=useState<Channel>('meta')
  const prefer=inline?.channel??ownChannel
  const allowed=visibleChannels(snapshot)
  const channel=allowed.includes(prefer)?prefer:allowed[0]??'meta'
  const model=useBoard(snapshot,board,channel,pointer,log,locale)
  const {rows,hasData,problem,subtitle,note,format,retry,remote}=model
  const choose=(i:number)=>{if(inline)inline.change({board,metric:i,channel});else focus(i);sound.cue('glass')}
  const ask=()=>{
    const choice={board,channel,metric:pointer}
    const draft=boardPrompt(locale,choice,title,model,log,!!inline)
    if(draft&&!busy)discuss(choice,draft)
  }
  const refresh=w('Оновити','Обновить','Refresh','רענון')
  const group=w('Показник','Метрика','Metric','מדד')
  const canAccess=board!=='expenses'&&board!=='finance'&&hasData&&!busy&&!problem
  const label=inline?w('Додати цифри до чернетки','Добавить цифры в черновик','Add figures to draft','צירוף נתונים לטיוטה'):
    w('Обговорити в треді','Обсудить в треде','Discuss in a thread','דיון בשרשור')
  return <>
    <div className="ob-figure" data-instrument={board} data-angle={lens} data-network={board==='traffic'?channel:undefined}>
      {hasData?<><Columns stage={frame} model={model} pointer={pointer} lens={lens} choose={choose} progress={snapshot.plan.progress} label={label} ask={canAccess?ask:undefined} dock={fail}/>
        <Angles lens={lens} onChange={v=>{if(inline)inline.setAngle(v);else angle(v);sound.cue('snap')}}/></>:
        <div className="ob-unavailable" role="status">{problem||rows.length?
          <button type="button" onClick={retry}><RefreshCw/>{w('Повторити','Повторить','Try again','ניסיון חוזר')}</button>:
          <><Activity/>{w('Оновлюю дані…','Обновляю данные…','Reading data…','טוען נתונים…')}</>}
        </div>}
    </div>
    <div className="ob-data ob-projection">
      <div className="ob-dimensions">
        {board==='traffic'&&<select aria-label={w('Канал','Канал','Channel','ערוץ')} value={channel}
          onChange={e=>{const key=allowed.find(a=>a===e.currentTarget.value);if(key){if(inline)inline.change({board,metric:pointer,channel:key});else filter(key);sound.cue('snap')}}}>
          {allowed.map(a=><option key={a} value={a}>{channels[a]}</option>)}
        </select>}
        {board==='activity'&&<button type="button" className="ob-all" aria-pressed={pointer===-1} onClick={()=>choose(-1)}>
          {w('Усі події','Все события','All events','כל הפעולות')}</button>}
        <bdi>{subtitle}</bdi>
        {board==='activity'&&<bdi>{log.selected?.label??(log.filter==='@owner'?w('Мої дії','Мои действия','My activity','הפעילות שלי'):log.filter==='agent'?'Dot':model.label)} · {log.period<60?log.period+' min':log.period/60+' h'}</bdi>}
        {remote&&<button type="button" aria-label={refresh} title={refresh} onClick={retry}><RefreshCw/></button>}
      </div>
      <div className="ob-metrics" style={{'--bars':rows.length||1} as CSSProperties} role="group" aria-label={group}>
        {hasData&&rows.map(({name,amount},i)=><button type="button" key={i} style={{'--tone':tones[i]} as CSSProperties}
          aria-pressed={i===pointer} data-value={i} onClick={()=>choose(i)}>
          <span/><bdi>{name}</bdi><bdi>{format(amount)}</bdi>
        </button>)}
        {hasData&&note&&<p aria-live="polite"><bdi>{note}</bdi></p>}
      </div>
      {board!=='expenses'&&board!=='finance'&&<button type="button" className="ob-thread" disabled={!hasData||busy||problem} data-discuss-metric onClick={ask}>
        {inline?<TextQuote/>:<MessagesSquare/>}{label}
      </button>}
    </div>
  </>
}
