import {useCallback,useEffect,useState} from 'react'
import {ChartLine,ChevronsRight,Pause,Play,RotateCcw} from 'lucide-react'
import {useTerms,usePolling,Loading,Notice,errorMessage} from './common'
import type {CareState,Scores,Terms} from './care-model'

type Run={line:[number,number,number][];events:{index:number;reason:string;price:number;units:number;fee:number;cash:number}[];terms:Terms;scores:Scores}
export default function Lab(p:CareState){
  const {w,c,date}=useTerms(),{send,screen,loading,perform,usd,symbol,select,show}=p
  const exercise=screen.pending.filter(r=>r.kind==='exercise'&&r.state==='started')
  const [focus,set]=useState<string>(),[period,scale]=useState('1h'),[rule,choose]=useState('cross'),[fee,cost]=useState(10),[stop,bound]=useState(300)
  const [comment,edit]=useState(''),[i,step]=useState(82),[playing,play]=useState(false)
  const current=exercise.find(r=>r.id===focus)??exercise.find(r=>r.body.symbol===symbol)??exercise[0]
  const id=current?.id,ticker=current?.body.symbol||symbol||'AAPL'
  const read=useCallback((signal:AbortSignal)=>send<Run>('care',{op:'replay',symbol:ticker,id,period,fee,rule,stop},signal),[send,ticker,id,period,fee,rule,stop])
  const {data:r,error,refresh}=usePolling(read,0)
  useEffect(()=>{play(false);step(82)},[read])
  useEffect(()=>{edit('')},[id])
  useEffect(()=>{
    if(!playing)return
    if(i>=82){play(false);return}
    const t=window.setTimeout(()=>step(k=>Math.min(k+1,82)),140)
    return ()=>clearTimeout(t)
  },[i,playing])
  const names:Record<string,string>={enter:w('Вхід','Вход','Entry','כניסה'),exit:w('Вихід','Выход','Exit','יציאה'),stop:w('Обмеження','Ограничение','Stop','עצירה'),end:w('Кінець','Конец','End','סיום')}
  const eq=r?.line.map(b=>b[2])??[0],lo=Math.min(...eq),hi=Math.max(...eq)
  const points=r?.line.map((b,k)=>[(k/82)*500,Math.floor(103-(b[2]-lo)/Math.max(hi-lo,1)*90)])??[]
  return <section className="bs-block bc-lab" data-bs="lab">
    <div className="bs-between"><b className="bs-row"><ChartLine size={15}/>{ticker} · {c.paper}</b>
      <button type="button" className="bs-text" onClick={()=>{select(ticker);show('terminal')}}>bOS Trading <ChevronsRight size={14}/></button></div>
    {current?<div className="bs-compact">
      {exercise.length>1&&<select value={current.id} onChange={e=>set(e.target.value)} aria-label={c.choose}>{exercise.map(a=><option value={a.id} key={a.id}>{a.body.title}</option>)}</select>}
      <strong dir="auto">{current.body.title}</strong><p dir="auto">{current.body.text}</p>
    </div>:<select aria-label={c.choose} data-bs="lab-symbol" dir="ltr" value={ticker} onChange={e=>select(e.target.value)}>
      {[...new Set(['AAPL','MSFT','NVDA','TSLA','EURUSD','BTCUSD',ticker])].map(v=><option key={v}>{v}</option>)}
    </select>}
    <div className="bs-pair">
      <label>{w('Правило','Правило','Rule','כלל')}
        <select data-bs="lab-rule" value={rule} onChange={e=>choose(e.target.value)}>
          <option value="cross">SMA 4 / 12</option><option value="hold">{w('Утримання','Удержание','Hold','החזקה')}</option>
        </select></label>
      <label>{w('Період свічки','Период свечи','Candle interval','משך נר')}<select data-bs="lab-period" value={period} onChange={e=>scale(e.target.value)}>
        {['1m','15m','1h','1d'].map(v=><option key={v}>{v}</option>)}</select></label>
      <label>{w('Комісія','Комиссия','Fee','עמלה')} · {fee/100}%<input type="range" min="0" max="200" step="5" value={fee} onChange={e=>cost(+e.target.value)}/></label>
      <label>{w('Стоп','Стоп','Stop','עצירה')} · {stop?stop/100+'%':'—'}<input type="range" min="0" max="2500" step="50" value={stop} onChange={e=>bound(+e.target.value)}/></label>
    </div>
    <small>{w('83 синтетичні свічки. Вхід на наступній свічці, 50% вільних коштів. Після стопу повторного входу немає. Рахунки не змінюються.',
      '83 синтетические свечи. Вход на следующей свече, 50% свободных средств. Стоп завершает торговлю. Счета не меняются.',
      '83 simulated bars. Entries use half the cash at the next open. A stop ends trading. Account balances stay unchanged.',
      '83 נרות מדומים. כניסה במחצית היתרה בנר הבא. אחרי עצירה אין כניסה חוזרת. היתרות לא משתנות.')}</small>
    {error?<Notice message={errorMessage(w,error)} retry={refresh}/>:!r?<Loading/>:<>
      <div className="bs-inset bs-compact">
        <div className="bs-between"><strong data-bs="lab-equity">{usd(r.line[i][2])}</strong><small>{date(r.line[i][0])} · {i+1} / 83</small></div>
        <svg viewBox="-6 0 512 117" role="img" aria-label={ticker+' · '+usd(r.line[i][2])} direction="ltr">
          {[15,59,103].map(y=><path key={y} d={'M0 '+y+' H500'} stroke="var(--bs-line)" strokeDasharray="5 5"/>)}
          <polyline points={points.slice(0,i+1).map(p=>p.join(',')).join(' ')} fill="none" stroke="var(--bs-accent)" strokeWidth="2.4"/>
          {r.events.filter(e=>e.index<=i).map((e,j)=><circle key={j} cx={points[e.index][0]} cy={points[e.index][1]} r={4} fill={e.reason==='enter'?'var(--bs-good)':'var(--bs-warn)'}/>)}
        </svg>
        <div className="bs-row"><button type="button" data-bs="lab-play" aria-label={playing?w('Пауза','Пауза','Pause','השהיה'):w('Запуск','Запуск','Play','הפעלה')} onClick={()=>{if(i===82)step(0);play(!playing)}}>{playing?<Pause size={15}/>:<Play size={15}/>}</button>
          <input type="range" min="0" max="82" step="1" value={i} aria-label={w('Крок','Шаг','Bar','נר')} onChange={e=>{play(false);step(+e.target.value)}}/>
          <button type="button" aria-label={c.back} onClick={()=>{play(false);step(0)}}><RotateCcw size={15}/></button></div>
        {i===82&&<div className="bs-between">
          <bdi data-bs="lab-result">P/L · {usd(r.scores.net)}</bdi>
          <small>{w('Просадка','Просадка','Drawdown','ירידה')} {r.scores.worst/100}% · {w('Комісії','Комиссии','Fees','עמלות')} {usd(r.scores.fees)}</small></div>}
      </div>
      <details><summary>{w('Журнал вправи','Журнал упражнения','Run log','יומן תרגול')}</summary>
        {r.events.filter(e=>e.index<=i).map((e,j)=><div key={j} className="bs-between"><span>{e.index+1} · {names[e.reason]}</span>
          <small>{e.price/1e6} × {e.units/1e6} · {usd(e.fee)}</small></div>)}
      </details>
      {id&&i===82&&<form className="bs-compact" onSubmit={async e=>{
        e.preventDefault()
        if(await perform('finish',{id,revision:current.revision,comment:comment.trim(),...r.terms,paper:true,confirm:true}))show('care')
      }}>
        <label>{w('Висновок для фахівця','Вывод для специалиста','Conclusion for adviser','מסקנה ליועץ')}
          <textarea data-bs="lab-comment" value={comment} maxLength={420} onChange={e=>edit(e.target.value)}/></label>
        <small>{w('Буде надіслано параметри, підсумок і коментар.','Будут отправлены настройки, итог и комментарий.','Sends the settings, results and your comment.','יישלחו ההגדרות, התוצאות וההערה שלך.')}</small>
        <button className="bs-primary" type="submit" data-bs="lab-submit" disabled={loading}>{c.send} · {p.d.case.manager||p.d.brand.company}</button>
      </form>}
    </>}
  </section>
}
